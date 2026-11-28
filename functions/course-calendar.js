// Name of a course's Calendar collection in hn-calendar.
//
// Each course has its own top-level collection, keyed by institution and
// course: `HNC-{institutionId}.{courseId}` (for example
// `HNC-lch-temuco.Segundo Medio K`). Institution ids have no "." (new ones are
// slugs, see institutions.js), so the first "." always ends the institution.
// Before 2026-11-28 the name had no institution (`HNC-LCH.{courseId}`), so two
// institutions with a course of the same name shared one Calendar;
// scripts/migrate-course-calendars.js copied those into the new names.
// The app (services/course-calendar.ts), the panel and firestore.calendar.rules
// build the same name.

const LEGACY_PREFIX = "HNC-LCH.";

function courseCalendarName(institutionId, courseId) {
  if (typeof institutionId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(institutionId)) {
    throw new Error(`courseCalendarName: bad institutionId ${JSON.stringify(institutionId)}`);
  }
  if (typeof courseId !== "string" || !courseId || courseId.length > 64 || courseId.includes("/")) {
    throw new Error(`courseCalendarName: bad courseId ${JSON.stringify(courseId)}`);
  }
  return `HNC-${institutionId}.${courseId}`;
}

function courseCalendar(db, institutionId, courseId) {
  return db.collection(courseCalendarName(institutionId, courseId));
}

module.exports = { courseCalendarName, courseCalendar, LEGACY_PREFIX };
