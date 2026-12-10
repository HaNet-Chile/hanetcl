const crypto = require("node:crypto");
const { onCall, HttpsError } = require("./regions");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, FieldValue, Timestamp } = require("firebase-admin/firestore");
const { alertAccount } = require("./security");
const { courseCalendar } = require("./course-calendar");
const { gradeBookOf, gradesOn } = require("./grades");
const { schoolYearOf } = require("./institutions");
const { requireStaff } = require("./staff");

// HaNet Familias (decided by muxp 2026-11-29, first test version): a view
// for madres, padres and apoderados. Plan: https://claude.ai/artifact/4YG4ywYRTv1R3tJZaXUACN
//
// 1. The student makes a code in Configuraciones → Tu familia en HaNet
//    (createFamilyInvite): one use, 48 hours, up to 3 guardians.
// 2. The guardian creates a HaNet ID as usual and, instead of the
//    institution's code, writes the student's (previewFamilyInvite,
//    redeemFamilyInvite), saying they are an adult and that guardian.
// 3. A student of 14 or more confirms (answerGuardianRequest) before the
//    guardian sees anything; under 14, the code is enough.
// 4. The guardian sees the course's Calendar, the day's blocks and the
//    grades the student already uncovered, or published 24 h ago
//    (getWardOverview). Never the Hall's content, submissions, Electividad
//    or the student's activity.
// 5. The link ends when the guardian leaves it, the student of 14 or more
//    removes it (removeGuardian), or the institution does (from the panel,
//    later).
//
// A guardian has no users/{uid} profile on purpose: every other callable
// reads that profile to let someone into the institution's data, so a
// guardian is outside all of them and only reaches what this file gives.
// The token says role "Apoderado" (syncMyClaims, index.js) with the
// institution and no course, so the Calendar rules let nothing through.
//
// hn-enrollmentdata:
//   familyInvites/{id}      codeHash, studentUid, institutionId, createdAt,
//                           expiresAt, usedBy?, usedAt?, revokedAt?
//   guardianships/{uid}     institutionId, fullName, adultConfirmedAt,
//                           students.{studentUid}: { relation, status
//                           ("pending" | "active"), requestedAt, since? }
//   studentGuardians/{uid}  guardians.{guardianUid}: { name, email,
//                           relation, status, requestedAt, since? }
//   familyAttempts/{uid}    count, windowStart (wrong codes)
//   accounts/{uid}.family   { institutionId } on the guardian, so the app
//                           knows where to send them (getOnboardingStep)

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no O, 0, I or 1
const CODE_LENGTH = 9;
const INVITE_HOURS = 48;
const PENDING_DAYS = 7;
const MAX_GUARDIANS = 3;
const MAX_WARDS = 6;
const MAX_OPEN_INVITES = 3;
const MAX_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const RELEASE_MS = 24 * 60 * 60 * 1000;
const STUDENT_ROLES = ["Estudiante", "Directiva", "CEE"];
const RELATIONS = ["madre", "padre", "apoderado", "tutor"];
const RELATION_LABEL = { madre: "madre", padre: "padre", apoderado: "apoderado", tutor: "tutor" };
const CALENDAR_DAYS = 21;
const TIME_ZONE = "America/Santiago";

function identityDb(getAdminApp) {
  return getFirestore(getAdminApp(), "hn-enrollmentdata");
}

function millis(value) {
  return value && typeof value.toMillis === "function" ? value.toMillis() : null;
}

function cleanCode(value) {
  const code = typeof value === "string" ? value.toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
  return code.length === CODE_LENGTH && [...code].every(char => CODE_ALPHABET.includes(char)) ? code : null;
}

function formatCode(code) {
  return `${code.slice(0, 3)}-${code.slice(3, 6)}-${code.slice(6)}`;
}

function hashCode(code) {
  return crypto.createHash("sha256").update(`hanet-familias:${code}`).digest("hex");
}

function newCode() {
  return Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join("");
}

function uidOf(value) {
  return typeof value === "string" && /^[A-Za-z0-9]{1,128}$/.test(value) ? value : null;
}

function requireSignedIn(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Debes iniciar sesión.");
  return request.auth.uid;
}

// A pending request older than a week no longer counts.
function liveEntry(entry, now = Date.now()) {
  if (!entry) return false;
  if (entry.status === "active") return true;
  return entry.status === "pending" && (millis(entry.requestedAt) ?? 0) > now - PENDING_DAYS * 86400000;
}

/** The signed-in student, linked to an institution and with a course. */
async function requireStudent(getAdminApp, request) {
  const uid = requireSignedIn(request);
  const db = identityDb(getAdminApp);
  const [user, account] = await Promise.all([
    db.collection("users").doc(uid).get(),
    db.collection("accounts").doc(uid).get(),
  ]);
  const profile = user.data();
  if (!profile || !STUDENT_ROLES.includes(profile.role) || !profile.institutionId || !profile.courseId) {
    throw new HttpsError("permission-denied", "HaNet Familias es para estudiantes vinculados a su institución.");
  }
  // Accounts from before the age question count as 14 or more: they confirm.
  const under14 = account.data()?.ageGroup === "under14";
  return { uid, db, profile, under14 };
}

/** The signed-in account, as a guardian: verified, finished and not a member of an institution. */
async function requireGuardianAccount(getAdminApp, request) {
  const uid = requireSignedIn(request);
  if (!request.auth.token.email_verified) {
    throw new HttpsError("failed-precondition", "Primero verifica tu correo.");
  }
  const db = identityDb(getAdminApp);
  const [user, account, guardianship] = await Promise.all([
    db.collection("users").doc(uid).get(),
    db.collection("accounts").doc(uid).get(),
    db.collection("guardianships").doc(uid).get(),
  ]);
  if (user.exists) {
    const role = user.data().role;
    throw new HttpsError(
      "failed-precondition",
      STUDENT_ROLES.includes(role)
        ? "Esta cuenta ya es de estudiante. Para HaNet Familias usa otra cuenta, con tu correo personal."
        : "Esta cuenta ya es parte de una institución. Para HaNet Familias usa otra cuenta, con tu correo personal.",
    );
  }
  if (!account.data()?.username) {
    throw new HttpsError("failed-precondition", "Primero completa tu HaNet ID.");
  }
  return { uid, db, account: account.data(), guardianship: guardianship.data() || null };
}

async function setGuardianClaims(getAdminApp, uid, institutionId) {
  const auth = getAuth(getAdminApp());
  const current = (await auth.getUser(uid)).customClaims || {};
  const next = { ...current };
  delete next.courseId;
  if (institutionId) {
    next.role = "Apoderado";
    next.institutionId = institutionId;
  } else {
    delete next.role;
    delete next.institutionId;
  }
  await auth.setCustomUserClaims(uid, next);
}

// Takes one guardian–student link off both sides. When the guardian has no
// students left, the account goes back to having no institution.
async function unlink(getAdminApp, guardianUid, studentUid) {
  const db = identityDb(getAdminApp);
  const guardianRef = db.collection("guardianships").doc(guardianUid);
  const studentRef = db.collection("studentGuardians").doc(studentUid);
  const left = await db.runTransaction(async (tx) => {
    const guardian = (await tx.get(guardianRef)).data();
    tx.set(studentRef, { guardians: { [guardianUid]: FieldValue.delete() } }, { merge: true });
    if (!guardian) return 0;
    const others = Object.entries(guardian.students || {}).filter(([uid]) => uid !== studentUid);
    if (others.length) {
      tx.set(guardianRef, { students: { [studentUid]: FieldValue.delete() } }, { merge: true });
    } else {
      tx.delete(guardianRef);
      tx.set(db.collection("accounts").doc(guardianUid), { family: FieldValue.delete() }, { merge: true });
    }
    return others.length;
  });
  if (!left) await setGuardianClaims(getAdminApp, guardianUid, null);
}

function chileParts(ms) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(ms)).map(part => [part.type, part.value]));
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
  return { day, time: `${parts.hour}:${parts.minute}`, date: `${parts.year}-${parts.month}-${parts.day}` };
}

function build(getAdminApp) {
  // ─── The student ─────────────────────────────────────────────────────────

  // Tu familia en HaNet: who is linked, who waits for an answer and the open codes.
  const getMyFamily = onCall({ invoker: "public" }, async (request) => {
    const { uid, db, under14 } = await requireStudent(getAdminApp, request);
    const now = Date.now();
    const [links, invites] = await Promise.all([
      db.collection("studentGuardians").doc(uid).get(),
      db.collection("familyInvites").where("studentUid", "==", uid).get(),
    ]);
    const guardians = Object.entries(links.data()?.guardians || {})
      .filter(([, entry]) => liveEntry(entry, now))
      .map(([guardianUid, entry]) => ({
        uid: guardianUid,
        name: entry.name || "",
        email: entry.email || null,
        relation: entry.relation,
        status: entry.status,
        requestedAt: millis(entry.requestedAt),
        since: millis(entry.since),
      }))
      .sort((a, b) => (a.status === b.status ? (a.requestedAt ?? 0) - (b.requestedAt ?? 0) : a.status === "pending" ? -1 : 1));
    const open = invites.docs
      .map(doc => ({ id: doc.id, ...doc.data() }))
      .filter(invite => !invite.usedBy && !invite.revokedAt && millis(invite.expiresAt) > now)
      .map(invite => ({ id: invite.id, createdAt: millis(invite.createdAt), expiresAt: millis(invite.expiresAt) }))
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
    return { guardians, invites: open, canRemove: !under14, max: MAX_GUARDIANS };
  });

  const createFamilyInvite = onCall({ invoker: "public" }, async (request) => {
    const { uid, db, profile } = await requireStudent(getAdminApp, request);
    const now = Date.now();
    const [links, invites] = await Promise.all([
      db.collection("studentGuardians").doc(uid).get(),
      db.collection("familyInvites").where("studentUid", "==", uid).get(),
    ]);
    const linked = Object.values(links.data()?.guardians || {}).filter(entry => liveEntry(entry, now)).length;
    if (linked >= MAX_GUARDIANS) {
      throw new HttpsError("resource-exhausted", `Ya tienes ${MAX_GUARDIANS} personas vinculadas. Para invitar a alguien más, quita primero a una.`);
    }
    const open = invites.docs.filter(doc => !doc.get("usedBy") && !doc.get("revokedAt") && millis(doc.get("expiresAt")) > now);
    if (open.length >= MAX_OPEN_INVITES) {
      throw new HttpsError("resource-exhausted", "Ya tienes varios códigos sin usar. Anula uno para crear otro.");
    }
    const code = newCode();
    const expiresAt = now + INVITE_HOURS * 3600000;
    const ref = db.collection("familyInvites").doc();
    await ref.set({
      codeHash: hashCode(code),
      studentUid: uid,
      institutionId: profile.institutionId,
      createdAt: FieldValue.serverTimestamp(),
      expiresAt: Timestamp.fromMillis(expiresAt),
    });
    return { id: ref.id, code: formatCode(code), expiresAt };
  });

  const revokeFamilyInvite = onCall({ invoker: "public" }, async (request) => {
    const { uid, db } = await requireStudent(getAdminApp, request);
    const id = uidOf(request.data?.id);
    if (!id) throw new HttpsError("invalid-argument", "Falta el código.");
    const ref = db.collection("familyInvites").doc(id);
    const invite = (await ref.get()).data();
    if (!invite || invite.studentUid !== uid) throw new HttpsError("not-found", "Ese código ya no está.");
    if (!invite.usedBy && !invite.revokedAt) await ref.update({ revokedAt: FieldValue.serverTimestamp() });
    return { ok: true };
  });

  // The student of 14 or more says yes ("Sí, confirmar") or no ("No la conozco").
  const answerGuardianRequest = onCall({ invoker: "public" }, async (request) => {
    const { uid, db, profile } = await requireStudent(getAdminApp, request);
    const guardianUid = uidOf(request.data?.guardianUid);
    const accept = request.data?.accept === true;
    if (!guardianUid) throw new HttpsError("invalid-argument", "Falta la persona.");
    const studentName = String(profile.name || "Tu estudiante").split(" ")[0];

    if (!accept) {
      await unlink(getAdminApp, guardianUid, uid);
      await alertAccount(getAdminApp, guardianUid, {
        kind: "account",
        title: `${studentName} no confirmó el vínculo`,
        body: "No vas a ver su información en HaNet. Si fue un error, pídele un código nuevo.",
        url: "/family",
      });
      return { status: "removed" };
    }

    const guardianRef = db.collection("guardianships").doc(guardianUid);
    const studentRef = db.collection("studentGuardians").doc(uid);
    await db.runTransaction(async (tx) => {
      const [guardian, links] = await Promise.all([tx.get(guardianRef), tx.get(studentRef)]);
      const entry = links.data()?.guardians?.[guardianUid];
      const side = guardian.data()?.students?.[uid];
      if (!entry || !side || !liveEntry(entry)) {
        throw new HttpsError("not-found", "Ese pedido ya no está. Pídele a tu apoderado que use un código nuevo.");
      }
      if (entry.status === "active") return;
      tx.set(studentRef, { guardians: { [guardianUid]: { status: "active", since: FieldValue.serverTimestamp() } } }, { merge: true });
      tx.set(guardianRef, { students: { [uid]: { status: "active", since: FieldValue.serverTimestamp() } } }, { merge: true });
    });
    await alertAccount(getAdminApp, guardianUid, {
      kind: "account",
      title: `${studentName} confirmó`,
      body: "Ya puedes ver su Calendar, su horario y sus notas.",
      url: "/family",
    });
    return { status: "active" };
  });

  // Only a student of 14 or more takes a guardian off (muxp 2026-11-29).
  const removeGuardian = onCall({ invoker: "public" }, async (request) => {
    const { uid, profile, under14 } = await requireStudent(getAdminApp, request);
    if (under14) throw new HttpsError("permission-denied", "Para quitar a alguien, habla con tu institución.");
    const guardianUid = uidOf(request.data?.guardianUid);
    if (!guardianUid) throw new HttpsError("invalid-argument", "Falta la persona.");
    await unlink(getAdminApp, guardianUid, uid);
    await alertAccount(getAdminApp, guardianUid, {
      kind: "account",
      title: `${String(profile.name || "Tu estudiante").split(" ")[0]} quitó tu vínculo`,
      body: "Ya no ves su información en HaNet. Si fue un error, pídele un código nuevo.",
      url: "/family",
    });
    return { ok: true };
  });

  // ─── The guardian ────────────────────────────────────────────────────────

  // Finds the invite of a code, counting the wrong tries of this account.
  async function inviteFor(db, uid, rawCode) {
    const attemptsRef = db.collection("familyAttempts").doc(uid);
    const attempts = (await attemptsRef.get()).data();
    const now = Date.now();
    const windowStart = millis(attempts?.windowStart) ?? 0;
    const count = now - windowStart < ATTEMPT_WINDOW_MS ? attempts?.count || 0 : 0;
    if (count >= MAX_ATTEMPTS) {
      throw new HttpsError("resource-exhausted", "Hubo demasiados intentos. Espera unos minutos y vuelve a probar.");
    }
    const code = cleanCode(rawCode);
    const found = code
      ? await db.collection("familyInvites").where("codeHash", "==", hashCode(code)).limit(1).get()
      : { empty: true, docs: [] };
    const doc = found.empty ? null : found.docs[0];
    const invite = doc?.data();
    if (!invite) {
      await attemptsRef.set(count === 0
        ? { count: 1, windowStart: Timestamp.fromMillis(now) }
        : { count: FieldValue.increment(1) }, { merge: true });
      throw new HttpsError("not-found", "No encontramos ese código. Revisa que esté bien escrito o pídele a tu estudiante uno nuevo.");
    }
    if (invite.usedBy || invite.revokedAt || millis(invite.expiresAt) <= now) {
      throw new HttpsError("failed-precondition", "Este código ya no sirve: venció o alguien ya lo usó. Pídele a tu estudiante que genere otro.");
    }
    return { ref: doc.ref, invite };
  }

  // "¿Es tu estudiante?": only the name, course and institution.
  const previewFamilyInvite = onCall({ institutionGate: false, invoker: "public" }, async (request) => {
    const { uid, db, guardianship } = await requireGuardianAccount(getAdminApp, request);
    const { invite } = await inviteFor(db, uid, request.data?.code);
    const [student, institution] = await Promise.all([
      db.collection("users").doc(invite.studentUid).get(),
      db.collection("institutions").doc(invite.institutionId).get(),
    ]);
    if (!student.exists || !institution.exists || institution.get("deletion")) {
      throw new HttpsError("failed-precondition", "Este código ya no sirve. Pídele a tu estudiante que genere otro.");
    }
    if (guardianship?.students?.[invite.studentUid]) {
      throw new HttpsError("already-exists", "Ya estás vinculado con este estudiante.");
    }
    return {
      student: { name: student.get("name") || "", courseId: student.get("courseId") || null },
      institutionName: institution.get("name") || "",
      needsDeclaration: !guardianship?.adultConfirmedAt,
    };
  });

  const redeemFamilyInvite = onCall({ institutionGate: false, invoker: "public" }, async (request) => {
    const { uid, db, account, guardianship } = await requireGuardianAccount(getAdminApp, request);
    const relation = RELATIONS.includes(request.data?.relation) ? request.data.relation : null;
    if (!relation) throw new HttpsError("invalid-argument", "Elige qué eres de tu estudiante.");
    if (!guardianship?.adultConfirmedAt && (request.data?.adult !== true || request.data?.terms !== true)) {
      throw new HttpsError("failed-precondition", "Confirma que eres mayor de edad y que leíste los términos de HaNet Familias.");
    }
    const { ref: inviteRef } = await inviteFor(db, uid, request.data?.code);
    const authUser = await getAuth(getAdminApp()).getUser(uid);
    const guardianName = account.fullName || authUser.displayName || "";

    const guardianRef = db.collection("guardianships").doc(uid);
    const result = await db.runTransaction(async (tx) => {
      const invite = (await tx.get(inviteRef)).data();
      if (!invite || invite.usedBy || invite.revokedAt || millis(invite.expiresAt) <= Date.now()) {
        throw new HttpsError("failed-precondition", "Este código ya no sirve: venció o alguien ya lo usó. Pídele a tu estudiante que genere otro.");
      }
      const studentRef = db.collection("studentGuardians").doc(invite.studentUid);
      const [guardian, links, student, studentAccount] = await Promise.all([
        tx.get(guardianRef),
        tx.get(studentRef),
        tx.get(db.collection("users").doc(invite.studentUid)),
        tx.get(db.collection("accounts").doc(invite.studentUid)),
      ]);
      if (!student.exists) throw new HttpsError("failed-precondition", "Este código ya no sirve. Pídele a tu estudiante que genere otro.");
      const current = guardian.data();
      const wards = Object.entries(current?.students || {}).filter(([, entry]) => liveEntry(entry));
      if (current?.students?.[invite.studentUid]) throw new HttpsError("already-exists", "Ya estás vinculado con este estudiante.");
      if (wards.length && current.institutionId !== invite.institutionId) {
        throw new HttpsError("failed-precondition", "Por ahora, una cuenta de HaNet Familias sigue a estudiantes de una sola institución.");
      }
      if (wards.length >= MAX_WARDS) throw new HttpsError("resource-exhausted", `Puedes seguir hasta ${MAX_WARDS} estudiantes.`);
      const taken = Object.values(links.data()?.guardians || {}).filter(entry => liveEntry(entry)).length;
      if (taken >= MAX_GUARDIANS) throw new HttpsError("resource-exhausted", "Tu estudiante ya tiene el máximo de personas vinculadas.");

      // Under 14 the code is enough; from 14 the student confirms (muxp 2026-11-29).
      const status = studentAccount.data()?.ageGroup === "under14" ? "active" : "pending";
      const at = FieldValue.serverTimestamp();
      const since = status === "active" ? { since: at } : {};
      tx.update(inviteRef, { usedBy: uid, usedAt: at });
      tx.set(guardianRef, {
        institutionId: invite.institutionId,
        fullName: guardianName,
        ...(current?.adultConfirmedAt ? {} : { adultConfirmedAt: at, termsAcceptedAt: at }),
        students: { [invite.studentUid]: { relation, status, requestedAt: at, ...since } },
      }, { merge: true });
      tx.set(studentRef, {
        guardians: { [uid]: { name: guardianName, email: authUser.email || null, relation, status, requestedAt: at, ...since } },
      }, { merge: true });
      tx.set(db.collection("accounts").doc(uid), { family: { institutionId: invite.institutionId } }, { merge: true });
      return { status, studentUid: invite.studentUid, institutionId: invite.institutionId, studentName: String(student.get("name") || "") };
    });

    await setGuardianClaims(getAdminApp, uid, result.institutionId);
    const relationLabel = RELATION_LABEL[relation];
    await alertAccount(getAdminApp, result.studentUid, result.status === "pending"
      ? { kind: "account", title: "Confirma a tu apoderado", body: `${guardianName} quiere vincularse como tu ${relationLabel} en HaNet.`, url: "/family-settings" }
      : { kind: "account", title: "Tu familia en HaNet", body: `${guardianName} se vinculó como tu ${relationLabel} en HaNet.`, url: "/family-settings" });
    return { status: result.status, studentName: result.studentName };
  });

  // Inicio Familias: the students this guardian follows.
  const getMyWards = onCall({ institutionGate: false, invoker: "public" }, async (request) => {
    const uid = requireSignedIn(request);
    const db = identityDb(getAdminApp);
    const guardianship = (await db.collection("guardianships").doc(uid).get()).data();
    const entries = Object.entries(guardianship?.students || {}).filter(([, entry]) => liveEntry(entry));
    if (!guardianship || !entries.length) return { institutionName: null, wards: [] };
    const [institution, ...students] = await Promise.all([
      db.collection("institutions").doc(guardianship.institutionId).get(),
      ...entries.map(([studentUid]) => db.collection("users").doc(studentUid).get()),
    ]);
    const wards = entries.map(([studentUid, entry], index) => ({
      uid: studentUid,
      name: students[index].get("name") || "",
      courseId: students[index].get("courseId") || null,
      relation: entry.relation,
      status: entry.status,
      requestedAt: millis(entry.requestedAt),
    })).sort((a, b) => a.name.localeCompare(b.name, "es"));
    return { institutionName: institution.get("name") || null, wards };
  });

  // One student, for the guardian: Calendar, today's blocks and grades.
  const getWardOverview = onCall({ invoker: "public" }, async (request) => {
    const uid = requireSignedIn(request);
    const studentUid = uidOf(request.data?.studentUid);
    if (!studentUid) throw new HttpsError("invalid-argument", "Falta el estudiante.");
    const db = identityDb(getAdminApp);
    const guardianship = (await db.collection("guardianships").doc(uid).get()).data();
    const entry = guardianship?.students?.[studentUid];
    if (!entry || entry.status !== "active") throw new HttpsError("permission-denied", "Todavía no puedes ver a este estudiante.");
    const studentSnap = await db.collection("users").doc(studentUid).get();
    const student = studentSnap.data();
    if (!student?.institutionId || student.institutionId !== guardianship.institutionId) {
      throw new HttpsError("not-found", "Este estudiante ya no está en la institución.");
    }
    const profile = { uid: studentUid, ...student };
    const now = Date.now();
    const calendarDb = getFirestore(getAdminApp(), "hn-calendar");
    const classhallDb = getFirestore(getAdminApp(), "hn-classhall");

    const [institutionSnap, events, schedule, halls] = await Promise.all([
      db.collection("institutions").doc(student.institutionId).get(),
      student.courseId
        ? courseCalendar(calendarDb, student.institutionId, student.courseId)
          .where("startDate", ">=", Timestamp.fromMillis(now - 12 * 3600000))
          .where("startDate", "<=", Timestamp.fromMillis(now + CALENDAR_DAYS * 86400000))
          .orderBy("startDate")
          .limit(40)
          .get()
        : null,
      student.courseId ? calendarDb.collection("courseSchedules").doc(`${student.institutionId}__${student.courseId}`).get() : null,
      classhallDb.collection("halls").where("memberUids", "array-contains", studentUid).get(),
    ]);
    const institution = institutionSnap.data() || {};

    const calendar = (events?.docs || [])
      .map(doc => ({ id: doc.id, ...doc.data() }))
      .filter(event => !event.cancelled)
      .map(event => ({
        id: event.id,
        title: String(event.title || ""),
        type: String(event.type || ""),
        subject: String(event.subject || ""),
        startDate: millis(event.startDate),
        endDate: millis(event.endDate),
      }));

    // Today's blocks: the course's plan común and the student's electivos and dominios.
    const today = chileParts(now);
    const hallBlocks = halls.docs
      .filter(doc => ["electivo", "dominio"].includes(doc.get("plan")))
      .flatMap(doc => (doc.get("blocks") || []).map(block => ({ ...block, subject: block.subject || doc.get("subject") })));
    // Outside the school year (when the institution set one) there are no classes.
    const year = schoolYearOf(institution);
    const inYear = !year || (today.date >= year.start && today.date <= year.end);
    const blocks = [...(inYear ? schedule?.data()?.blocks || [] : []), ...(inYear ? hallBlocks : [])]
      .filter(block => block.day === today.day && block.kind !== "break")
      .map(block => ({ start: block.start, end: block.end, subject: String(block.subject || ""), room: block.room || "" }))
      .sort((a, b) => a.start.localeCompare(b.start));

    // A grade shows once the student uncovered it, or 24 h after it came out.
    let grades = { on: false, subjects: [], waiting: 0, nextAt: null, schoolYear: null };
    if (gradesOn(institution)) {
      const book = await gradeBookOf(getAdminApp, profile, institution);
      let waiting = 0;
      let nextAt = null;
      const subjects = book.subjects.map(subject => ({
        hallId: subject.hallId,
        subject: subject.subject,
        plan: subject.plan,
        teacherName: subject.teacherName,
        grades: subject.grades.filter((grade) => {
          const releaseAt = (grade.publishedAt ?? 0) + RELEASE_MS;
          if (grade.seen || releaseAt <= now) return true;
          waiting += 1;
          nextAt = nextAt === null ? releaseAt : Math.min(nextAt, releaseAt);
          return false;
        }).map(grade => ({ ...grade, seen: true })),
      }));
      grades = { on: true, subjects, waiting, nextAt, schoolYear: book.schoolYear };
    }

    return {
      student: { uid: studentUid, name: student.name || "", courseId: student.courseId || null },
      institutionName: institution.name || null,
      calendar,
      today: blocks,
      grades,
    };
  });

  // "Dejar de ver a…": the guardian leaves one student.
  const leaveWard = onCall({ institutionGate: false, invoker: "public" }, async (request) => {
    const uid = requireSignedIn(request);
    const studentUid = uidOf(request.data?.studentUid);
    if (!studentUid) throw new HttpsError("invalid-argument", "Falta el estudiante.");
    const db = identityDb(getAdminApp);
    const guardianship = (await db.collection("guardianships").doc(uid).get()).data();
    if (!guardianship?.students?.[studentUid]) throw new HttpsError("not-found", "Ya no estás vinculado con este estudiante.");
    await unlink(getAdminApp, uid, studentUid);
    await alertAccount(getAdminApp, studentUid, {
      kind: "account",
      title: "Tu familia en HaNet",
      body: `${guardianship.fullName || "Tu apoderado"} dejó de estar vinculado contigo en HaNet.`,
      url: "/family-settings",
    }, { push: false });
    return { ok: true };
  });

  // ─── The institution (web panel) ─────────────────────────────────────────

  // Who is the guardian of whom in an institution: HNT, or its Admin from the
  // panel. Names, relation and state only; never what the guardian saw.
  const adminListGuardians = onCall({ invoker: "public" }, async (request) => {
    const requested = typeof request.data?.institutionId === "string" ? request.data.institutionId : "";
    const staff = await requireStaff(getAdminApp, request, ["Admin"], requested || null);
    const institutionId = requested || staff.institutionId;
    if (!institutionId) throw new HttpsError("invalid-argument", "Falta la institución.");
    const db = identityDb(getAdminApp);
    const guardians = (await db.collection("guardianships").where("institutionId", "==", institutionId).limit(2000).get()).docs;
    const studentUids = [...new Set(guardians.flatMap(doc => Object.keys(doc.data().students || {})))];
    const students = new Map();
    for (let start = 0; start < studentUids.length; start += 300) {
      const refs = studentUids.slice(start, start + 300).map(uid => db.collection("users").doc(uid));
      (await db.getAll(...refs)).filter(doc => doc.exists).forEach(doc => students.set(doc.id, doc.data()));
    }
    const links = [];
    for (const doc of guardians) {
      const data = doc.data();
      let email = null;
      try { email = (await getAuth(getAdminApp()).getUser(doc.id)).email || null; } catch { email = null; }
      for (const [studentUid, link] of Object.entries(data.students || {})) {
        const student = students.get(studentUid);
        links.push({
          guardianUid: doc.id,
          guardianName: data.fullName || "Sin nombre",
          guardianEmail: email,
          relation: RELATIONS.includes(link?.relation) ? link.relation : "apoderado",
          status: link?.status === "active" ? "active" : "pending",
          requestedAt: millis(link?.requestedAt),
          since: millis(link?.since),
          studentUid,
          studentName: student?.name || "Estudiante sin perfil",
          studentCourse: student?.courseId || null,
        });
      }
    }
    links.sort((a, b) => a.studentName.localeCompare(b.studentName, "es") || a.guardianName.localeCompare(b.guardianName, "es"));
    return { links };
  });

  // The institution ends a guardian's link (a mistake, or the court said so).
  const adminRemoveGuardian = onCall({ invoker: "public" }, async (request) => {
    const requested = typeof request.data?.institutionId === "string" ? request.data.institutionId : "";
    const staff = await requireStaff(getAdminApp, request, ["Admin"], requested || null);
    const institutionId = requested || staff.institutionId;
    const guardianUid = uidOf(request.data?.guardianUid);
    const studentUid = uidOf(request.data?.studentUid);
    if (!guardianUid || !studentUid) throw new HttpsError("invalid-argument", "Falta la persona.");
    const guardianship = (await identityDb(getAdminApp).collection("guardianships").doc(guardianUid).get()).data();
    if (!guardianship || guardianship.institutionId !== institutionId || !guardianship.students?.[studentUid]) {
      throw new HttpsError("not-found", "Ese vínculo ya no existe.");
    }
    await unlink(getAdminApp, guardianUid, studentUid);
    await alertAccount(getAdminApp, guardianUid, {
      kind: "account",
      title: "Tu institución quitó un vínculo",
      body: "Ya no ves la información de ese estudiante en HaNet. Si es un error, habla con la institución.",
      url: "/family",
    });
    console.log("adminRemoveGuardian", { institutionId, by: staff.auth.uid });
    return { ok: true };
  });

  return {
    adminListGuardians,
    adminRemoveGuardian,
    getMyFamily,
    createFamilyInvite,
    revokeFamilyInvite,
    answerGuardianRequest,
    removeGuardian,
    previewFamilyInvite,
    redeemFamilyInvite,
    getMyWards,
    getWardOverview,
    leaveWard,
  };
}

module.exports = { build, unlinkFamily: unlink };
