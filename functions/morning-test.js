const { onCall, HttpsError } = require("./regions");
const { getFirestore } = require("firebase-admin/firestore");
const { sendPush } = require("./classhall-notify");
const { KINDS, loadPhrases, ondaMessage } = require("./morning-onda");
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
  return { adminSendTestMorning };
}

module.exports = { build };
