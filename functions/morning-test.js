const { onCall, HttpsError } = require("./regions");
const { getFirestore } = require("firebase-admin/firestore");
const { sendPush } = require("./classhall-notify");
const { KINDS, DEFAULT_PHRASES, loadPhrases, ondaMessage } = require("./morning-onda");
const { FieldValue } = require("firebase-admin/firestore");
const { morningMessage } = require("./schedule");

// Sistema HaNet UI: an HNT sends themself the summary of the day of one kind,
// with made-up facts, to see it on the phone. Not saved in Notificaciones.

const SUBJECTS = ["Matemática", "Historia"];
const WEATHER = {
  sun: { min: 12, max: 22, sky: "despejado", rank: 0, wet: false },
  rain: { min: 8, max: 13, sky: "con lluvia", rank: 7, wet: true },
  cold: { min: 2, max: 9, sky: "nublado", rank: 3, wet: false },
  hot: { min: 17, max: 31, sky: "despejado", rank: 0, wet: false },
};
const EMOJI = { sun: "☀️", rain: "🌧️", cold: "☁️", hot: "☀️" };

function sample(kind) {
  const weatherKey = { pruebaLluvia: "rain", lluvia: "rain", frio: "cold", calor: "hot" }[kind] || "sun";
  const weather = { ...WEATHER[weatherKey], city: "Temuco", emoji: EMOJI[weatherKey] };
  weather.line = `Temuco: ${weather.sky}, ${weather.min}° a ${weather.max}°`;
  const weekday = kind === "lunes" ? 1 : kind === "viernes" ? 5 : 3;
  const evaluations = kind === "pruebas" ? SUBJECTS.map((subject, i) => ({ subject, time: i ? "11:30" : "08:00" }))
    : ["prueba", "pruebaLluvia"].includes(kind) ? [{ subject: "Matemática", time: "08:00" }] : [];
  const tasks = kind === "entrega" ? ["Informe de Química"] : [];
  const dayName = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"][weekday];
  return { weather, day: { weekday, dayName, evaluations, tasks, first: { start: "08:00", subject: "Lenguaje" }, next: null } };
}

const MAX_PHRASES = 40;
const MAX_PHRASE = 120;

function requireHnt(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Debes iniciar sesión.");
  if (request.auth.token.role !== "HNT") throw new HttpsError("permission-denied", "Esta acción es solo para el equipo HaNet.");
  return request.auth;
}

function phrasesRef(getAdminApp) {
  return getFirestore(getAdminApp(), "hn-enrollmentdata").collection("config").doc("morningPhrases");
}

function cleanList(value) {
  return Array.isArray(value)
    ? value.filter(item => typeof item === "string").map(item => item.trim().replace(/\s+/g, " ")).filter(Boolean).slice(0, MAX_PHRASES)
    : [];
}

function build(getAdminApp) {
  const adminSendTestMorning = onCall({ invoker: "public" }, async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Debes iniciar sesión.");
    if (request.auth.token.role !== "HNT") throw new HttpsError("permission-denied", "Esta acción es solo para el equipo HaNet.");
    const kind = String(request.data?.kind || "");
    let message;
    if (KINDS.includes(kind)) {
      const all = await loadPhrases(getAdminApp);
      // Only that kind has phrases, so the summary is of that kind.
      const phrases = { [kind]: all[kind] };
      const { day, weather } = sample(kind);
      const onda = ondaMessage(day, weather, phrases);
      if (!onda) throw new HttpsError("failed-precondition", "Ese tipo no tiene frases que se puedan usar.");
      message = { ...onda, data: { url: "/schedule" }, channelId: "agenda" };
    } else if (kind === "plain" || kind === "suspended") {
      const now = Date.now();
      const { Timestamp } = require("firebase-admin/firestore");
      const events = [{ type: "Evaluación sumativa", subject: "Matemática", startDate: Timestamp.fromMillis(now + 60 * 60 * 1000) }];
      const change = kind === "suspended" ? { kind: "suspended", reason: "Clases suspendidas por lluvia." } : null;
      message = morningMessage([], events, now, change, sample("sun").weather, null);
    } else {
      throw new HttpsError("invalid-argument", "Ese tipo de resumen no existe.");
    }
    const snapshot = await getFirestore(getAdminApp(), "hn-enrollmentdata").collection("pushTokens").where("uid", "==", request.auth.uid).get();
    const devices = snapshot.docs.map(doc => ({ id: doc.id, token: doc.data().token, platform: doc.data().platform || "unknown" }));
    if (!devices.length) return { sent: 0, title: message.title, body: message.body };
    const tickets = await sendPush(getAdminApp, devices, message, { evenWhenClosed: true });
    return { sent: tickets.filter(ticket => ticket?.status === "ok").length, title: message.title, body: message.body };
  });

  // The phrases of the summary "con onda", from the web panel instead of the
  // Firestore console (config/morningPhrases). A kind saved empty goes back to
  // the phrases in morning-onda.js.
  const getMorningPhrases = onCall({ invoker: "public" }, async (request) => {
    requireHnt(request);
    const stored = (await phrasesRef(getAdminApp).get()).data() || {};
    return {
      kinds: KINDS.map(kind => ({
        kind,
        phrases: cleanList(stored[kind]),
        defaults: DEFAULT_PHRASES[kind],
      })),
    };
  });

  const setMorningPhrases = onCall({ invoker: "public" }, async (request) => {
    const auth = requireHnt(request);
    const kind = String(request.data?.kind || "");
    if (!KINDS.includes(kind)) throw new HttpsError("invalid-argument", "Ese tipo de día no existe.");
    const raw = Array.isArray(request.data?.phrases) ? request.data.phrases : [];
    if (raw.length > MAX_PHRASES) throw new HttpsError("invalid-argument", `Hasta ${MAX_PHRASES} frases por tipo de día.`);
    if (raw.some(item => typeof item === "string" && item.trim().length > MAX_PHRASE)) {
      throw new HttpsError("invalid-argument", `Cada frase puede tener hasta ${MAX_PHRASE} caracteres.`);
    }
    const phrases = cleanList(raw);
    await phrasesRef(getAdminApp).set({
      [kind]: phrases.length ? phrases : FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: auth.uid,
    }, { merge: true });
    return { kind, phrases, defaults: DEFAULT_PHRASES[kind] };
  });

  return { adminSendTestMorning, getMorningPhrases, setMorningPhrases };
}

module.exports = { build };
