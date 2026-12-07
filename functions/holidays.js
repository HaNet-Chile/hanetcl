const { getFirestore, FieldValue } = require("firebase-admin/firestore");

// Chile's national holidays (feriados), from the devsChile API
// (https://github.com/devschile/feriados-cl, MIT): feriados.devschile.cl
// answers one year at a time, 2026 to 2033, with no key. Regional holidays
// and the ones a special law sets (elections) are not there.
//
// They show as days without classes for every course of every institution, on
// top of the weekly timetable, like a suspension (day-changes.js) with kind
// "holiday": the Calendar, the Horario, the widgets and the 7:00 summary (which
// does not go out on a holiday) apply them, and an evaluation that a suspension
// moves skips them. Nobody sets or takes them back.
//
// Each year is kept in hn-calendar `holidays/{year}` ({ days: [{ date
// "YYYY-MM-DD", name, kind "civil" | "religioso", irrenunciable }], fetchedAt })
// and asked again once a week (laws add holidays now and then). If the API
// does not answer, the copy kept is used; with none, there are no holidays.

const ENDPOINT = "https://feriados.devschile.cl/holidays";
const USER_AGENT = "HaNet/1.0 (+https://hanet.muxp.art)";
const COLLECTION = "holidays";
const FIRST_YEAR = 2026;
const LAST_YEAR = 2033;
const TIMEOUT_MS = 4000;
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
// What an instance keeps in memory before reading Firestore again.
const MEMORY_MS = 6 * 60 * 60 * 1000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const memory = new Map();

function calendarDb(getAdminApp) {
  return getFirestore(getAdminApp(), "hn-calendar");
}

function pad(value) {
  return String(value).padStart(2, "0");
}

/** The API's answer as a list of days, or null if it does not look right. */
function parseYear(year, body) {
  if (!body || Number(body.year) !== year || typeof body.feriados !== "object") return null;
  const days = [];
  for (const month of Object.values(body.feriados)) {
    if (!Array.isArray(month)) continue;
    for (const item of month) {
      const date = `${year}-${pad(item?.mes)}-${pad(item?.dia)}`;
      const name = typeof item?.descripcion === "string" ? item.descripcion.trim().slice(0, 80) : "";
      if (!DATE.test(date) || !name || Number.isNaN(Date.parse(`${date}T12:00:00Z`))) continue;
      days.push({
        date,
        name,
        kind: item.tipo === "religioso" ? "religioso" : "civil",
        irrenunciable: item.irrenunciable === true,
      });
    }
  }
  days.sort((a, b) => a.date.localeCompare(b.date));
  return days.length ? days : null;
}

async function fetchYear(year) {
  const response = await fetch(`${ENDPOINT}/${year}`, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`feriados ${year}: ${response.status}`);
  const days = parseYear(year, await response.json());
  if (!days) throw new Error(`feriados ${year}: respuesta inesperada`);
  return days;
}

/** The holidays of a year, from memory, Firestore or the API. */
async function holidaysOf(getAdminApp, year, now = Date.now()) {
  if (year < FIRST_YEAR || year > LAST_YEAR) return [];
  const kept = memory.get(year);
  if (kept && now - kept.at < MEMORY_MS) return kept.days;

  const ref = calendarDb(getAdminApp).collection(COLLECTION).doc(String(year));
  let days = [];
  let fresh = false;
  try {
    const data = (await ref.get()).data();
    if (Array.isArray(data?.days)) {
      days = data.days;
      fresh = now - (data.fetchedAt?.toMillis?.() ?? 0) < REFRESH_MS;
    }
  } catch (error) {
    console.error("holidays read", year, error.message);
  }
  if (!fresh) {
    try {
      days = await fetchYear(year);
      await ref.set({ days, fetchedAt: FieldValue.serverTimestamp(), source: ENDPOINT });
    } catch (error) {
      // The copy kept (maybe none) stays; it is asked again next time.
      console.error("holidays fetch", year, error.message);
    }
  }
  memory.set(year, { days, at: now });
  return days;
}

/** A holiday as a day change (day-changes.js): no classes, for every course. */
function holidayChange(day) {
  return {
    id: `feriado-${day.date}`,
    kind: "holiday",
    from: day.date,
    to: day.date,
    endsAt: null,
    scope: "school",
    courses: [],
    reason: day.name,
    irrenunciable: !!day.irrenunciable,
    byName: "",
    at: null,
  };
}

/** The holidays from `fromDate` ("YYYY-MM-DD") on, this year and the next, as day changes. */
async function holidayChanges(getAdminApp, fromDate) {
  const year = Number(fromDate.slice(0, 4));
  const years = await Promise.all([year, year + 1].map(item => holidaysOf(getAdminApp, item).catch(() => [])));
  return years.flat().filter(day => day.date >= fromDate).map(holidayChange);
}

module.exports = { holidayChanges, holidaysOf, parseYear };
