// One-time migration (2026-11-28): course Calendars keyed by institution.
//
// Before, each course's Calendar was `HNC-LCH.{courseId}` in hn-calendar, with
// no institution, so two institutions with a course of the same name shared
// one. Now it is `HNC-{institutionId}.{courseId}` (course-calendar.js). This
// copies every event of the old collections into the new ones:
//   - an event a Hall wrote (`hallId`) goes to that Hall's institution;
//   - otherwise, if only one institution has people in that course, there;
//   - otherwise, to the institution of whoever wrote it (`authorUid`);
//   - anything else is left where it was and counted as "sin dueño".
// It never overwrites: an event already in the new collection (written after
// the deploy) stays as it is, so running it again is safe. The old collections
// are kept as a backup; the rules no longer let anyone read them.
// It also writes `config/legacyCalendars` (course → institution) so the
// calendar links made before (icalFeed with only ?courseId=) keep working.
//
// Runs from the Deploy Firebase workflow (tag part "calendars") with the
// service account; locally: `node functions/migrations/course-calendars.js`
// (dry run) or with `--write`. The repository is public and so are the
// workflow logs: it prints only counts, never titles, names or ids of people.

const { initializeApp, applicationDefault } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { courseCalendarName, LEGACY_PREFIX } = require("../course-calendar");

const WRITE = process.argv.includes("--write");
const BATCH = 400;

async function main() {
  const app = initializeApp({ credential: applicationDefault(), projectId: "hanet-edu" });
  const calendar = getFirestore(app, "hn-calendar");
  const identity = getFirestore(app, "hn-enrollmentdata");
  const classhall = getFirestore(app, "hn-classhall");

  const legacy = (await calendar.listCollections()).filter(ref => ref.id.startsWith(LEGACY_PREFIX));
  console.log(`${WRITE ? "Migrando" : "Prueba (sin escribir)"}: ${legacy.length} Calendars con el nombre antiguo.`);
  if (!legacy.length) return;

  // Who is in each course, and the institution of each person.
  const users = await identity.collection("users").select("institutionId", "courseId").get();
  const institutionOf = new Map();
  const courseOwners = new Map();
  for (const doc of users.docs) {
    const { institutionId, courseId } = doc.data();
    if (typeof institutionId !== "string" || !institutionId) continue;
    institutionOf.set(doc.id, institutionId);
    if (typeof courseId !== "string" || !courseId) continue;
    if (!courseOwners.has(courseId)) courseOwners.set(courseId, new Set());
    courseOwners.get(courseId).add(institutionId);
  }

  const hallInstitution = new Map();
  const hallOwner = async (hallId) => {
    if (!hallInstitution.has(hallId)) {
      hallInstitution.set(hallId, (await classhall.collection("halls").doc(hallId).get()).data()?.institutionId || null);
    }
    return hallInstitution.get(hallId);
  };

  const totals = { events: 0, copied: 0, alreadyThere: 0, same: 0, unowned: 0 };
  const legacyCourses = {};

  for (const [index, ref] of legacy.entries()) {
    const courseId = ref.id.slice(LEGACY_PREFIX.length);
    const owners = [...(courseOwners.get(courseId) || [])];
    const snapshot = await ref.get();
    const byInstitution = new Map();
    let unowned = 0;

    for (const doc of snapshot.docs) {
      const data = doc.data();
      let institutionId = null;
      if (typeof data.hallId === "string" && data.hallId) institutionId = await hallOwner(data.hallId);
      if (!institutionId && owners.length === 1) institutionId = owners[0];
      if (!institutionId && typeof data.authorUid === "string") institutionId = institutionOf.get(data.authorUid) || null;
      let target = null;
      try {
        if (institutionId) target = courseCalendarName(institutionId, courseId);
      } catch {
        target = null;
      }
      if (!target) {
        unowned += 1;
        continue;
      }
      if (!byInstitution.has(institutionId)) byInstitution.set(institutionId, []);
      byInstitution.get(institutionId).push({ doc, target });
    }

    let copied = 0;
    let alreadyThere = 0;
    let same = 0;
    for (const [institutionId, items] of byInstitution) {
      const pending = items.filter(item => item.target !== ref.id);
      same += items.length - pending.length;
      for (let start = 0; start < pending.length; start += BATCH) {
        const chunk = pending.slice(start, start + BATCH);
        const existing = await calendar.getAll(...chunk.map(item => calendar.collection(item.target).doc(item.doc.id)));
        const batch = calendar.batch();
        let writes = 0;
        chunk.forEach((item, i) => {
          if (existing[i].exists) {
            alreadyThere += 1;
            return;
          }
          batch.create(calendar.collection(item.target).doc(item.doc.id), item.doc.data());
          writes += 1;
        });
        if (WRITE && writes) await batch.commit();
        copied += writes;
      }
      // The old link of this course goes to the institution with most of its events.
      const best = legacyCourses[courseId];
      if (!best || items.length > best.count) legacyCourses[courseId] = { institutionId, count: items.length };
    }

    console.log(`Calendar ${index + 1}: ${snapshot.size} eventos, ${byInstitution.size} institución(es), ${copied} copiados, ${alreadyThere} ya estaban, ${unowned} sin dueño.`);
    totals.events += snapshot.size;
    totals.copied += copied;
    totals.alreadyThere += alreadyThere;
    totals.same += same;
    totals.unowned += unowned;
  }

  const courses = Object.fromEntries(Object.entries(legacyCourses).map(([courseId, { institutionId }]) => [courseId, institutionId]));
  if (WRITE) {
    await calendar.collection("config").doc("legacyCalendars").set({ courses, updatedAt: new Date() }, { merge: true });
  }
  console.log(`Total: ${totals.events} eventos, ${totals.copied} copiados, ${totals.alreadyThere} ya estaban, ${totals.same} ya tenían el nombre nuevo, ${totals.unowned} sin dueño. Links antiguos: ${Object.keys(courses).length} cursos.`);
  if (!WRITE) console.log("Nada se escribió. Para migrar: --write");
}

main().catch((error) => {
  console.error("La migración falló:", error.message);
  process.exit(1);
});
