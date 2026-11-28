const { onSchedule } = require("firebase-functions/v2/scheduler");
const { getFirestore, FieldValue, FieldPath, Timestamp } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");
const { getAuth } = require("firebase-admin/auth");
const { onCall, HttpsError, SCHEDULE_REGION } = require("./regions");
const { requirePanelSession } = require("./panel-auth");
const { alertAccount } = require("./security");
const { statusRef, resetAppStatusCache } = require("./app-status");
const { courseCalendar, LEGACY_PREFIX } = require("./course-calendar");

// "Eliminar una institución" (muxp, 2026-11-28): HNT only, only from the web
// panel (with its second step), typing the institution's short name.
//
// It goes to a trash first, for 30 days (muxp chose it over deleting at once):
//   - deleteInstitution     marks institutions/{id}.deletion { at, purgeAt, by,
//                           previousClosure } and closes HaNet for it, for
//                           everyone but HNT (not even its Admin or teachers:
//                           the copy in config/appStatus says `deleted`). The
//                           invitation phrase and the identity link stop
//                           working. Nothing else changes, so it can come back.
//   - restoreInstitution    takes it out of the trash as it was, with the
//                           closure it had before (if any).
//   - purgeInstitutionNow   erases it right away, from the trash.
//   - purgeDeletedInstitutions  every night, erases the ones whose 30 days ended.
//
// Erasing (purge) takes everything of the institution out of the 3 databases
// and Storage. HaNet IDs stay: they belong to each person, who is left
// unlinked (like adminUnlinkMember, with the same alert) and can join another
// institution. HNT accounts that had joined it keep their role and lose only
// the institution. Each course's Calendar (hn-calendar
// HNC-{institutionId}.{courseId}, course-calendar.js) is erased whole. The old
// shared collection of that course (HNC-LCH.{courseId}, the migration's
// backup) is erased whole only when no other institution has a course of that
// name; otherwise only what this institution's people and Halls wrote there goes.
//
// Erasing is resumable: every step deletes what is still there, and the
// institution's own document goes last, so a run cut by the timeout is
// finished by the next night's run (or by pressing "Eliminar ahora" again).

const BUCKET = "hanet-edu.firebasestorage.app";
const TRASH_DAYS = 30;
const TRASH_MS = TRASH_DAYS * 24 * 3600 * 1000;
const PARALLEL = 10;

const identityDb = getAdminApp => getFirestore(getAdminApp(), "hn-enrollmentdata");
const calendarDb = getAdminApp => getFirestore(getAdminApp(), "hn-calendar");
const classhallDb = getAdminApp => getFirestore(getAdminApp(), "hn-classhall");

function text(value, max) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
}

function millisOf(value) {
  return value && typeof value.toMillis === "function" ? value.toMillis() : null;
}

/** What the panel shows of a deletion: null when the institution isn't in the trash. */
function deletionOut(data) {
  const deletion = data?.deletion;
  if (!deletion) return null;
  return { at: millisOf(deletion.at), purgeAt: millisOf(deletion.purgeAt), purging: Boolean(deletion.purgingAt) };
}

async function requireHntPanel(getAdminApp, request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Debes iniciar sesión.");
  if (request.auth.token.role !== "HNT") throw new HttpsError("permission-denied", "Esta acción es solo para el equipo HaNet.");
  await requirePanelSession(getAdminApp, request);
  return request.auth;
}

// The short name, typed again: the same letters and spaces, without minding
// capitals or extra spaces.
function sameName(typed, name) {
  const clean = value => text(value, 80).toLocaleLowerCase("es");
  return clean(typed).length > 0 && clean(typed) === clean(name);
}

async function inParallel(items, work) {
  for (let start = 0; start < items.length; start += PARALLEL) {
    await Promise.all(items.slice(start, start + PARALLEL).map(work));
  }
}

async function deleteAll(db, docs) {
  await inParallel(docs, doc => db.recursiveDelete(doc.ref));
  return docs.length;
}

// Documents whose id starts with `${prefix}` (courseSchedules, noticeLimits).
async function byIdPrefix(collection, prefix) {
  return (await collection
    .where(FieldPath.documentId(), ">=", prefix)
    .where(FieldPath.documentId(), "<", `${prefix}`)
    .get()).docs;
}

async function deleteFiles(bucket, prefix) {
  try {
    await bucket.deleteFiles({ prefix, force: true });
  } catch (error) {
    console.error("purgeInstitution files", prefix, error.message);
  }
}

// Whether another institution has a course with this name (by its people or its roster).
async function courseShared(identity, institutionId, courseId) {
  const people = await identity.collection("users").where("courseId", "==", courseId).select("institutionId").get();
  if (people.docs.some(doc => doc.get("institutionId") && doc.get("institutionId") !== institutionId)) return true;
  const others = (await identity.collection("institutions").select().get()).docs.filter(doc => doc.id !== institutionId);
  for (const other of others) {
    if (!(await other.ref.collection("roster").where("curso", "==", courseId).limit(1).get()).empty) return true;
  }
  return false;
}

async function clearClaims(getAdminApp, uid, keys) {
  try {
    const auth = getAuth(getAdminApp());
    const current = (await auth.getUser(uid)).customClaims || {};
    const next = { ...current };
    keys.forEach(key => delete next[key]);
    await auth.setCustomUserClaims(uid, next);
  } catch (error) {
    // An account deleted in Auth has no claims to clear.
    if (error.code !== "auth/user-not-found") throw error;
  }
}

/** Erases the institution and everything of it. Returns what it counted. */
async function purgeInstitution(getAdminApp, institutionId, by) {
  const identity = identityDb(getAdminApp);
  const calendar = calendarDb(getAdminApp);
  const classhall = classhallDb(getAdminApp);
  const bucket = getStorage(getAdminApp()).bucket(BUCKET);
  const ref = identity.collection("institutions").doc(institutionId);
  const snapshot = await ref.get();
  if (!snapshot.exists) return null;
  if (!snapshot.get("deletion")) throw new HttpsError("failed-precondition", "Esa institución no está en la papelera.");
  const name = snapshot.get("name") || institutionId;
  await ref.update({ "deletion.purgingAt": FieldValue.serverTimestamp(), "deletion.purgedBy": by });
  const counts = {};

  // What has to be known before anything goes: its people, courses and Halls.
  const [members, roster, halls] = await Promise.all([
    identity.collection("users").where("institutionId", "==", institutionId).get(),
    ref.collection("roster").select("curso").get(),
    classhall.collection("halls").where("institutionId", "==", institutionId).get(),
  ]);
  const memberUids = new Set(members.docs.map(doc => doc.id));
  const hallIds = halls.docs.map(doc => doc.id);
  const courses = new Set([
    ...members.docs.map(doc => doc.get("courseId")),
    ...roster.docs.map(doc => doc.get("curso")),
    ...halls.docs.map(doc => doc.get("courseId")),
  ].filter(course => typeof course === "string" && course && !course.includes("/")));

  // Calendar of its courses (see the note at the top): each one is only
  // this institution's and goes whole. The old shared collection, kept as a
  // backup after the 2026-11-28 migration, loses what was this institution's
  // too: whole if no other institution has a course of that name.
  counts.courses = courses.size;
  counts.sharedCourses = 0;
  for (const courseId of courses) {
    await calendar.recursiveDelete(courseCalendar(calendar, institutionId, courseId));
    const legacy = calendar.collection(`${LEGACY_PREFIX}${courseId}`);
    if (!(await courseShared(identity, institutionId, courseId))) {
      await calendar.recursiveDelete(legacy);
      continue;
    }
    counts.sharedCourses += 1;
    const ours = (await legacy.get()).docs.filter(doc =>
      memberUids.has(doc.get("authorUid")) || hallIds.some(hallId => doc.id.startsWith(`hall-${hallId}-`)));
    await deleteAll(calendar, ours);
  }

  // ClassHall: each Hall with everything inside, its join code and its files.
  for (const hallId of hallIds) {
    const codes = await classhall.collection("hallCodes").where("hallId", "==", hallId).get();
    await deleteAll(classhall, codes.docs);
    await deleteFiles(bucket, `classhall/${hallId}/`);
  }
  counts.halls = await deleteAll(classhall, halls.docs);
  await inParallel([...memberUids], uid => classhall.collection("gradeUnseen").doc(uid).delete());

  // hn-calendar: schedules, Aniversario, day changes, its events (with sign-ups,
  // reactions, check-ins and photos), tickets and Feed.
  await deleteAll(calendar, await byIdPrefix(calendar.collection("courseSchedules"), `${institutionId}__`));
  await deleteAll(calendar, (await calendar.collection("anniversaries").where("institutionId", "==", institutionId).get()).docs);
  await calendar.collection("dayChanges").doc(institutionId).delete();
  const events = (await calendar.collection("hnEvents").where("institutionId", "==", institutionId).get()).docs;
  await inParallel(events, doc => deleteFiles(bucket, `events/${doc.id}/`));
  counts.events = await deleteAll(calendar, events);
  await deleteAll(calendar, (await calendar.collection("hnTickets").where("institutionId", "==", institutionId).get()).docs);
  const posts = (await calendar.collection("feedPosts").where("institutionId", "==", institutionId).get()).docs;
  await inParallel(posts, doc => deleteFiles(bucket, `feed/${doc.id}/`));
  counts.posts = await deleteAll(calendar, posts);
  await deleteAll(calendar, (await calendar.collection("feedReports").where("institutionId", "==", institutionId).get()).docs);

  // hn-enrollmentdata: Electividad, notices and their groups and limits.
  await deleteAll(identity, (await identity.collection("electividadResults").where("institutionId", "==", institutionId).get()).docs);
  await deleteAll(identity, (await identity.collection("notices").where("institutionId", "==", institutionId).get()).docs);
  await deleteAll(identity, (await identity.collection("noticeGroups").where("institutionId", "==", institutionId).get()).docs);
  await deleteAll(identity, await byIdPrefix(identity.collection("noticeLimits"), `${institutionId}__`));

  // Its people: unlinked, with their HaNet ID intact. HNT keeps its role.
  counts.members = memberUids.size;
  await inParallel(members.docs, async (doc) => {
    const uid = doc.id;
    if (doc.get("role") === "HNT") {
      await doc.ref.update({ institutionId: FieldValue.delete(), courseId: FieldValue.delete() });
      await clearClaims(getAdminApp, uid, ["courseId"]);
      return;
    }
    const link = identity.collection("identityLinks").doc(uid);
    const linked = await link.get();
    const batch = identity.batch();
    batch.delete(doc.ref);
    if (!linked.exists || !linked.get("institutionId") || linked.get("institutionId") === institutionId) batch.delete(link);
    await batch.commit();
    await clearClaims(getAdminApp, uid, ["role", "courseId"]);
    await alertAccount(getAdminApp, uid, {
      kind: "role",
      title: "Tu cuenta se desvinculó",
      body: `${name} dejó de usar HaNet, así que tu HaNet ID ya no está vinculado a esa institución. Tu cuenta sigue funcionando.`,
    });
  });
  // Who had only typed the invitation phrase, or was halfway through the link.
  const invited = (await identity.collection("accounts").where("institutionId", "==", institutionId).get()).docs;
  await inParallel(invited, doc => doc.ref.update({ institutionId: FieldValue.delete(), invitedAt: FieldValue.delete() }));
  counts.invited = invited.length;
  await deleteAll(identity, (await identity.collection("linkRequests").where("institutionId", "==", institutionId).get()).docs);

  // Last: shield and banner, the closure's copy and the institution with its roster.
  await deleteFiles(bucket, `institutions/${institutionId}/`);
  await statusRef().set({ institutions: { [institutionId]: FieldValue.delete() } }, { merge: true });
  resetAppStatusCache();
  counts.roster = roster.size;
  await identity.recursiveDelete(ref);

  // Counts only: names and people never go to the logs.
  console.log("purgeInstitution", { institutionId, by, ...counts });
  return counts;
}

function build(getAdminApp) {
  // Into the trash: closed for everyone but HNT, the phrase and the link stop.
  const deleteInstitution = onCall({ invoker: "public" }, async (request) => {
    const auth = await requireHntPanel(getAdminApp, request);
    const institutionId = text(request.data?.institutionId, 60);
    const db = identityDb(getAdminApp);
    const ref = db.collection("institutions").doc(institutionId);
    const snapshot = institutionId ? await ref.get() : null;
    if (!snapshot?.exists) throw new HttpsError("not-found", "No encontramos esa institución.");
    if (snapshot.get("deletion")) throw new HttpsError("failed-precondition", "Esa institución ya está en la papelera.");
    const name = snapshot.get("name") || institutionId;
    if (!sameName(request.data?.confirmName, name)) {
      throw new HttpsError("invalid-argument", `Escribe "${name}" para confirmar.`);
    }

    const purgeAt = Timestamp.fromMillis(Date.now() + TRASH_MS);
    const batch = db.batch();
    batch.update(ref, {
      deletion: {
        at: FieldValue.serverTimestamp(),
        purgeAt,
        by: auth.uid,
        previousClosure: snapshot.get("closure") || null,
      },
    });
    batch.set(statusRef(), {
      institutions: {
        [institutionId]: { closed: true, kind: "closed", message: null, from: null, until: null, teachers: false, deleted: true, name },
      },
    }, { merge: true });
    await batch.commit();
    resetAppStatusCache();
    console.log("deleteInstitution", { institutionId, by: auth.uid });
    return { deletion: deletionOut((await ref.get()).data()) };
  });

  // Out of the trash, as it was.
  const restoreInstitution = onCall({ invoker: "public" }, async (request) => {
    const auth = await requireHntPanel(getAdminApp, request);
    const institutionId = text(request.data?.institutionId, 60);
    const db = identityDb(getAdminApp);
    const ref = db.collection("institutions").doc(institutionId);
    const snapshot = institutionId ? await ref.get() : null;
    if (!snapshot?.exists) throw new HttpsError("not-found", "No encontramos esa institución. Puede que ya se haya borrado.");
    const deletion = snapshot.get("deletion");
    if (!deletion) throw new HttpsError("failed-precondition", "Esa institución no está en la papelera.");
    if (deletion.purgingAt) throw new HttpsError("failed-precondition", "Esa institución ya se está borrando y no se puede recuperar.");

    const previous = deletion.previousClosure && deletion.previousClosure.closed === true ? deletion.previousClosure : null;
    const batch = db.batch();
    batch.update(ref, { deletion: FieldValue.delete(), closure: previous || FieldValue.delete() });
    if (previous) {
      const { updatedAt, updatedBy, ...copy } = previous;
      batch.set(statusRef(), { institutions: { [institutionId]: FieldValue.delete() } }, { merge: true });
      batch.set(statusRef(), { institutions: { [institutionId]: { ...copy, name: snapshot.get("name") || null } } }, { merge: true });
    } else {
      batch.set(statusRef(), { institutions: { [institutionId]: FieldValue.delete() } }, { merge: true });
    }
    await batch.commit();
    resetAppStatusCache();
    console.log("restoreInstitution", { institutionId, by: auth.uid });
    return { restored: true };
  });

  // From the trash, right away. Typing the name again.
  const purgeInstitutionNow = onCall({ invoker: "public", timeoutSeconds: 540, memory: "1GiB" }, async (request) => {
    const auth = await requireHntPanel(getAdminApp, request);
    const institutionId = text(request.data?.institutionId, 60);
    const ref = identityDb(getAdminApp).collection("institutions").doc(institutionId);
    const snapshot = institutionId ? await ref.get() : null;
    if (!snapshot?.exists) return { purged: true, counts: null };
    if (!sameName(request.data?.confirmName, snapshot.get("name") || institutionId)) {
      throw new HttpsError("invalid-argument", `Escribe "${snapshot.get("name") || institutionId}" para confirmar.`);
    }
    const counts = await purgeInstitution(getAdminApp, institutionId, auth.uid);
    return { purged: true, counts };
  });

  // Every night: the ones whose 30 days in the trash ended.
  const purgeDeletedInstitutions = onSchedule({ region: SCHEDULE_REGION, schedule: "30 4 * * *", timeZone: "America/Santiago", memory: "1GiB", timeoutSeconds: 540 }, async () => {
    const due = await identityDb(getAdminApp).collection("institutions").where("deletion.purgeAt", "<=", Timestamp.now()).get();
    for (const doc of due.docs) {
      try {
        await purgeInstitution(getAdminApp, doc.id, "schedule");
      } catch (error) {
        console.error("purgeDeletedInstitutions", doc.id, error.message);
      }
    }
  });

  return { deleteInstitution, restoreInstitution, purgeInstitutionNow, purgeDeletedInstitutions };
}

module.exports = { build, deletionOut, TRASH_DAYS };
