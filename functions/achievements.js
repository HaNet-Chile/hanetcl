const { onCall, HttpsError } = require("./regions");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");

// Logros: each HaNet ID's record lives here too, so it survives reinstalling
// or changing phone (decided by muxp 2026-12-07). The phone still works out
// the logros from the catalog (constants/achievements.ts) and keeps its own
// copy, so they work without internet; syncMyAchievements merges what the
// phone sends with what is kept here and returns the result, which the
// phone then uses. Merging never loses anything: days and lists are joined,
// counters keep the highest value and each logro keeps its earliest date.
//
// It is personal (nothing is compared between people, no ranking), so what
// the phone says is trusted within sane limits.
//
// In hn-enrollmentdata, closed to the app (only this function):
//   achievements/{uid}   the record, same shape as AchievementState in
//                        services/achievements.ts, plus updatedAt

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const KEY = /^[A-Za-z0-9:_-]{1,60}$/;
const ITEM = /^[A-Za-z0-9:_/.-]{1,200}$/;
const KEEP_DAYS = 400;
const MAX_COUNT = 100000;
const MAX_KEYS = 120;
const MAX_COUNTED = 500;

function days(value) {
  return Array.isArray(value) ? value.filter(day => typeof day === "string" && DAY.test(day)) : [];
}

function joinDays(...lists) {
  return [...new Set(lists.flatMap(days))].sort().slice(-KEEP_DAYS);
}

function ids(value, pattern = KEY) {
  return Array.isArray(value) ? value.filter(id => typeof id === "string" && pattern.test(id)) : [];
}

function joinIds(a, b) {
  return [...new Set([...ids(a), ...ids(b)])].slice(0, MAX_KEYS);
}

function count(value) {
  return Number.isFinite(value) && value > 0 ? Math.min(Math.floor(value), MAX_COUNT) : 0;
}

function joinCounters(a = {}, b = {}) {
  const out = {};
  for (const source of [a, b]) {
    if (!source || typeof source !== "object") continue;
    for (const [key, value] of Object.entries(source)) {
      if (!KEY.test(key)) continue;
      const next = Math.max(out[key] ?? 0, count(value));
      if (next) out[key] = next;
    }
  }
  return Object.fromEntries(Object.entries(out).slice(0, MAX_KEYS));
}

function isoOrNull(value) {
  if (typeof value !== "string" || value.length > 40) return null;
  const time = Date.parse(value);
  // Not from the future (a phone with a wrong clock), with a minute of slack.
  return Number.isFinite(time) && time <= Date.now() + 60_000 ? new Date(time).toISOString() : null;
}

function joinEarned(a = {}, b = {}) {
  const out = {};
  for (const source of [a, b]) {
    if (!source || typeof source !== "object") continue;
    for (const [id, at] of Object.entries(source)) {
      const iso = isoOrNull(at);
      if (!KEY.test(id) || !iso) continue;
      if (!out[id] || iso < out[id]) out[id] = iso;
    }
  }
  return Object.fromEntries(Object.entries(out).slice(0, MAX_KEYS));
}

function joinCounted(a = {}, b = {}) {
  const out = {};
  for (const source of [a, b]) {
    if (!source || typeof source !== "object") continue;
    for (const [metric, list] of Object.entries(source)) {
      if (!KEY.test(metric)) continue;
      out[metric] = [...new Set([...(out[metric] ?? []), ...ids(list, ITEM)])].slice(-MAX_COUNTED);
    }
  }
  return Object.fromEntries(Object.entries(out).slice(0, 20));
}

function schoolYear(value) {
  if (!value || typeof value !== "object") return null;
  return DAY.test(value.start) && DAY.test(value.end) ? { start: value.start, end: value.end } : null;
}

/** The two records as one. `incoming` is the phone's, so its school year wins. */
function mergeAchievements(kept = {}, incoming = {}) {
  const counted = joinCounted(kept.counted, incoming.counted);
  const counters = joinCounters(kept.counters, incoming.counters);
  // Two phones counting different posts: the joined list knows better.
  for (const [metric, list] of Object.entries(counted)) {
    if (list.length > (counters[metric] ?? 0)) counters[metric] = list.length;
  }
  return {
    days: joinDays(kept.days, incoming.days),
    bestStreak: Math.min(Math.max(count(kept.bestStreak), count(incoming.bestStreak)), KEEP_DAYS * 2),
    counters,
    earned: joinEarned(kept.earned, incoming.earned),
    seen: joinIds(kept.seen, incoming.seen),
    announced: joinIds(kept.announced, incoming.announced),
    counted,
    restDays: joinDays(kept.restDays, incoming.restDays),
    schoolYear: schoolYear(incoming.schoolYear) ?? schoolYear(kept.schoolYear),
  };
}

function build(getAdminApp) {
  const db = () => getFirestore(getAdminApp(), "hn-enrollmentdata");

  const syncMyAchievements = onCall(async request => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Inicia sesión.");
    const incoming = request.data?.state ?? {};
    if (typeof incoming !== "object" || Array.isArray(incoming)) throw new HttpsError("invalid-argument", "Registro inválido.");
    if (JSON.stringify(incoming).length > 200_000) throw new HttpsError("invalid-argument", "Registro demasiado grande.");

    const ref = db().collection("achievements").doc(uid);
    const merged = await db().runTransaction(async tx => {
      const snap = await tx.get(ref);
      const { updatedAt: _updatedAt, ...kept } = snap.data() ?? {};
      const next = mergeAchievements(kept, incoming);
      if (JSON.stringify(next) !== JSON.stringify(mergeAchievements({}, kept))) {
        tx.set(ref, { ...next, updatedAt: FieldValue.serverTimestamp() });
      }
      return next;
    });
    return { state: merged };
  });

  return { syncMyAchievements };
}

module.exports = { build, mergeAchievements };
