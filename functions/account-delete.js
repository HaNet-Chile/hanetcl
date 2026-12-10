const { getFirestore } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");
const { getAuth } = require("firebase-admin/auth");
const { onCall, HttpsError } = require("./regions");
const { requirePanelSession } = require("./panel-auth");
const { unlinkUser } = require("./members");
const { unlinkFamily } = require("./family");

// Deleting a HaNet ID for good (someone asked HaNet to erase their data), from
// the web panel: HNT only, with the panel's second step and the account's
// email written again. There is no trash: it can't be undone.
//
// What goes: the Auth account, the profile and the link (the roster row stays,
// free, like after unlinking), the account's settings, security record and
// devices, push tokens, notifications, HN-QR key, codes and attempts,
// Electividad, the family links on either side, the grades and submissions in
// the Halls of their institution, their sign-ups and check-ins to its events,
// and their files in Storage. What a staff member published for others
// (Halls, posts, events) stays, as the institution's.

const BUCKET = "hanet-edu.firebasestorage.app";
const PARALLEL = 10;
const FILE_PREFIXES = ["profile-photos", "classhall-uploads", "classhall-submissions", "events-uploads", "feed-uploads"];
// One document per account, by uid, in hn-enrollmentdata.
const IDENTITY_DOCS = [
  "accounts", "security", "inbox", "idKeys", "panelAuth", "emailCodes", "linkRequests",
  "familyAttempts", "inviteAttempts", "electividadResults", "identityLinks",
];

const identityDb = getAdminApp => getFirestore(getAdminApp(), "hn-enrollmentdata");
const calendarDb = getAdminApp => getFirestore(getAdminApp(), "hn-calendar");
const classhallDb = getAdminApp => getFirestore(getAdminApp(), "hn-classhall");

function uidOf(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value) ? value : "";
}

async function requireHntPanel(getAdminApp, request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Debes iniciar sesión.");
  if (request.auth.token.role !== "HNT") throw new HttpsError("permission-denied", "Esta acción es solo para el equipo HaNet.");
  await requirePanelSession(getAdminApp, request);
  return request.auth;
}

async function inParallel(items, work) {
  for (let start = 0; start < items.length; start += PARALLEL) {
    await Promise.all(items.slice(start, start + PARALLEL).map(work));
  }
}

/** What the panel shows of an account before deleting it. */
async function describe(getAdminApp, user) {
  const db = identityDb(getAdminApp);
  const [profile, guardianship, account] = await Promise.all([
    db.collection("users").doc(user.uid).get(),
    db.collection("guardianships").doc(user.uid).get(),
    db.collection("accounts").doc(user.uid).get(),
  ]);
  const institutionId = profile.get("institutionId") || guardianship.get("institutionId") || null;
  const institution = institutionId ? await db.collection("institutions").doc(institutionId).get() : null;
  return {
    uid: user.uid,
    email: user.email || null,
    name: profile.get("name") || guardianship.get("fullName") || account.get("fullName") || user.displayName || null,
    username: account.get("username") || null,
    role: profile.get("role") || (guardianship.exists ? "Apoderado" : null),
    courseId: profile.get("courseId") || null,
    institutionName: institution?.get("name") || null,
    blocked: user.disabled === true,
    createdAt: user.metadata?.creationTime ? Date.parse(user.metadata.creationTime) : null,
    lastSignInAt: user.metadata?.lastSignInTime ? Date.parse(user.metadata.lastSignInTime) : null,
  };
}

function build(getAdminApp) {
  // Finds a HaNet ID by its email, linked or not, for the panel to show it.
  const adminFindAccount = onCall({ invoker: "public" }, async (request) => {
    await requireHntPanel(getAdminApp, request);
    const email = typeof request.data?.email === "string" ? request.data.email.trim().toLowerCase() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpsError("invalid-argument", "Escribe un correo válido.");
    try {
      return { account: await describe(getAdminApp, await getAuth(getAdminApp()).getUserByEmail(email)) };
    } catch (error) {
      if (error.code === "auth/user-not-found") return { account: null };
      throw error;
    }
  });

  const adminDeleteAccount = onCall({ invoker: "public", timeoutSeconds: 300 }, async (request) => {
    const auth = await requireHntPanel(getAdminApp, request);
    const uid = uidOf(request.data?.uid);
    if (!uid) throw new HttpsError("invalid-argument", "Falta la cuenta.");
    if (uid === auth.uid) throw new HttpsError("failed-precondition", "No puedes eliminar tu propia cuenta desde aquí.");
    let user;
    try {
      user = await getAuth(getAdminApp()).getUser(uid);
    } catch (error) {
      if (error.code === "auth/user-not-found") throw new HttpsError("not-found", "Esa cuenta ya no existe.");
      throw error;
    }
    const typed = typeof request.data?.confirmEmail === "string" ? request.data.confirmEmail.trim().toLowerCase() : "";
    if (!user.email || typed !== user.email.toLowerCase()) {
      throw new HttpsError("invalid-argument", "Escribe el correo de la cuenta para confirmar.");
    }

    const identity = identityDb(getAdminApp);
    const calendar = calendarDb(getAdminApp);
    const classhall = classhallDb(getAdminApp);
    const profile = (await identity.collection("users").doc(uid).get()).data() || null;
    if (profile?.role === "HNT") throw new HttpsError("failed-precondition", "Primero quítale el rol HNT.");
    const institutionId = profile?.institutionId || null;

    // The link to the institution: the roster row becomes free again.
    if (profile) await unlinkUser(getAdminApp, { hnt: true }, uid, { alert: false });

    // Family links on either side.
    const [guardianship, studentGuardians] = await Promise.all([
      identity.collection("guardianships").doc(uid).get(),
      identity.collection("studentGuardians").doc(uid).get(),
    ]);
    for (const studentUid of Object.keys(guardianship.data()?.students || {})) await unlinkFamily(getAdminApp, uid, studentUid);
    for (const guardianUid of Object.keys(studentGuardians.data()?.guardians || {})) await unlinkFamily(getAdminApp, guardianUid, uid);
    await identity.collection("guardianships").doc(uid).delete();
    await identity.collection("studentGuardians").doc(uid).delete();

    // What the account kept in its institution: grades, submissions, sign-ups.
    if (institutionId) {
      const halls = (await classhall.collection("halls").where("institutionId", "==", institutionId).select().get()).docs;
      await inParallel(halls, async (hall) => {
        const [evaluations, tasks] = await Promise.all([
          hall.ref.collection("evaluations").select().get(),
          hall.ref.collection("tasks").select().get(),
        ]);
        await Promise.all([
          ...evaluations.docs.map(doc => doc.ref.collection("grades").doc(uid).delete()),
          ...tasks.docs.map(doc => classhall.recursiveDelete(doc.ref.collection("submissions").doc(uid))),
        ]);
      });
      const events = (await calendar.collection("hnEvents").where("institutionId", "==", institutionId).select().get()).docs;
      await inParallel(events, doc => Promise.all([
        doc.ref.collection("signups").doc(uid).delete(),
        doc.ref.collection("checkins").doc(uid).delete(),
      ]));
    }
    await classhall.collection("gradeUnseen").doc(uid).delete();
    await classhall.collection("hallCodeAttempts").doc(uid).delete();

    // The account's own documents, its username, its devices and push tokens.
    const username = (await identity.collection("accounts").doc(uid).get()).get("username");
    if (typeof username === "string" && username) {
      const reserved = identity.collection("usernames").doc(username);
      if ((await reserved.get()).get("uid") === uid) await reserved.delete();
    }
    await inParallel(IDENTITY_DOCS, name => identity.recursiveDelete(identity.collection(name).doc(uid)));
    const tokens = await identity.collection("pushTokens").where("uid", "==", uid).get();
    await inParallel(tokens.docs, doc => doc.ref.delete());

    const bucket = getStorage(getAdminApp()).bucket(BUCKET);
    await inParallel(FILE_PREFIXES, async (prefix) => {
      try {
        await bucket.deleteFiles({ prefix: `${prefix}/${uid}/`, force: true });
      } catch (error) {
        console.error("adminDeleteAccount files", prefix, error.message);
      }
    });

    await getAuth(getAdminApp()).deleteUser(uid);
    // Who did it, never whose account: the uid alone is no longer anyone.
    console.log("adminDeleteAccount", { uid, by: auth.uid });
    return { deleted: true };
  });

  return { adminFindAccount, adminDeleteAccount };
}

module.exports = { build };
