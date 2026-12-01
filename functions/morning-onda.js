const { getFirestore } = require("firebase-admin/firestore");

// The summary of the day "con onda" (the default style; "ordenado" is the
// plain one in schedule.js): a title picked at random from muxp's phrases for
// the kind of day, and a body that always carries the facts.
//
// The phrases live in hn-enrollmentdata config/morningPhrases, one array of
// titles per kind (the keys below). Editing that document in the Firestore
// console changes them with no deploy; a kind missing there, or empty, uses
// the phrases written here. Placeholders: {dia} {materia} {hora} {pruebas}
// {n} {entrega} {primera} {entrada} {ciudad} {cielo} {min} {max}. A phrase
// that uses a weather placeholder is skipped when there is no forecast.

const KINDS = ["prueba", "pruebaLluvia", "pruebas", "entrega", "lluvia", "frio", "calor", "lunes", "viernes", "normal"];

const DEFAULT_PHRASES = {
  prueba: [
    "Hoy rindes {materia} a las {hora}, ¡suerte!",
    "¡Lunes con prueba de {materia}!",
    "¡Buen día! ¡Adivina de qué tienes prueba hoy!",
    "HOY PRUEBA 🍀🤞🏻",
    "Hoy {materia} viene por ti.",
  ],
  pruebaLluvia: [
    "Hacer prueba con sonidos de lluvia 🧘🏻",
    "Imagínate hacer una prueba con truenos.",
  ],
  pruebas: [
    "Día de {n} pruebas, fuerzas (y paz mental)",
    "Tal vez los días con 1 prueba no eran tan malos.",
    "Preferiría ser un gato que hacer {n} pruebas.",
    "Hola, {n} pruebas. Saludos.",
    "Las {n} pruebas de hoy: Hola 👀",
  ],
  entrega: [
    "Hoy se entrega {entrega}",
    "¡Sorpresa: entrega {entrega}!",
  ],
  lluvia: [
    "¡LLUVIAAAAAA!!!",
    "¿Hoy paraguas o parka?",
    "¡Hoy lluvia!",
    "Espero que te gusten los días de lluvia, a mí sí.",
    "¿A Dua Lipa le gustarán los días de lluvia?",
    "¡Que el viento no se lleve tu paraguas hoy!",
    "¿Tienes paraguas? Hoy deberías usarlo.",
  ],
  frio: [
    "Hoy hace frío de verdad",
    "Meu deus qué frío.",
    "Vale, tal vez no me gusta tanto el frío.",
    "SALGO Y ME CONGELO.",
    "Me he congelado, no hay buenos días hoy.",
    "Hoy necesito café hirviendo.",
    "¿Hay gente que le gusta estar a {max}°?",
  ],
  calor: [
    "Hoy calorcito.",
    "Recuerda llenar tu botellita",
    "QUÉ. CALOR.",
    "Meu deus qué calor.",
    "Mi agua va a llegar tibia.",
    "Te encantarán las clases a {max}°",
    "Manifestando aguantar el calor de hoy.",
    "Me falta una playlist para días de calor.",
  ],
  lunes: [
    "Ya dejé de contar los lunes.",
    "LUNES DE NUEVO.",
    "¿Cuántos lunes faltan para vacaciones?",
    "Voy a necesitar café para aguantar otro lunes.",
    "¡Buen inicio de semana!",
    "¿Te gustan los lunes?",
    "¿Y si eliminamos los lunes?",
    "El lunes: hola 👀",
  ],
  viernes: [
    "SÁBADO LLEGA LUEGO PORFA.",
    "Siempre es viernes en mi corazón.",
    "¡Ya es viernes!",
    "VIEEEERNEEEEEESSS!!!",
    "Qué lindos los viernes.",
    "Me encantan los viernes.",
  ],
  normal: [
    "Hmm no soy fan de los {dia}.",
    "¡Que sea un buen día!",
    "¡Buen {dia}!",
    "¿Qué tendrá preparado tu profe hoy?",
    "¿Has agregado música a tu playlist?",
    "¡Buena suerte hoy!",
    "Manifestando un buen día 🧘🏻",
    "¡Buen día! ¿Cómo dormiste?",
    "Buen día para superar a tu ex.",
  ],
};

const WEATHER_HOLES = /\{(ciudad|cielo|min|max)\}/;

/** The phrases to use, read once per run: the document's kinds over the defaults. */
async function loadPhrases(getAdminApp) {
  try {
    const stored = (await getFirestore(getAdminApp(), "hn-enrollmentdata").collection("config").doc("morningPhrases").get()).data() || {};
    const phrases = {};
    for (const kind of KINDS) {
      const list = Array.isArray(stored[kind]) ? stored[kind].filter(item => typeof item === "string" && item.trim()) : [];
      phrases[kind] = list.length ? list : DEFAULT_PHRASES[kind];
    }
    return phrases;
  } catch (error) {
    console.warn("morningPhrases", error.message);
    return DEFAULT_PHRASES;
  }
}

function fill(text, values) {
  return text.replace(/\{(\w+)\}/g, (match, key) => (values[key] ?? "")).replace(/\s+/g, " ").trim();
}

function pick(list, weather, weekday) {
  // A phrase that names a weekday only goes out that day.
  const usable = list.filter(item => (weather || !WEATHER_HOLES.test(item))
    && (weekday === 1 || !/\blunes\b/i.test(item)) && (weekday === 5 || !/\bviernes\b/i.test(item)));
  return usable.length ? usable[Math.floor(Math.random() * usable.length)] : null;
}

function joinNames(names) {
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

/**
 * The "con onda" message from the facts of the day (schedule.js works them
 * out), or null to fall back to the plain one.
 *   day: { weekday 0-6, dayName, evaluations [{ subject, time }], tasks [title], first { start, subject } | null, next {…} | null }
 */
function ondaMessage(day, weather, phrases) {
  const { evaluations, tasks, first, next } = day;
  const cold = weather && weather.max <= 10;
  const hot = weather && weather.max >= 28;
  const kinds = [];
  if (evaluations.length >= 2) kinds.push("pruebas");
  if (evaluations.length === 1) kinds.push(...(weather?.wet ? ["pruebaLluvia", "prueba"] : ["prueba"]));
  if (tasks.length) kinds.push("entrega");
  if (weather?.wet) kinds.push("lluvia");
  if (cold) kinds.push("frio");
  if (hot) kinds.push("calor");
  if (day.weekday === 1) kinds.push("lunes");
  if (day.weekday === 5) kinds.push("viernes");
  kinds.push("normal");

  const values = {
    dia: day.dayName,
    materia: evaluations[0]?.subject || "",
    hora: evaluations[0]?.time || "",
    pruebas: joinNames(evaluations.map(item => item.subject)),
    n: String(evaluations.length),
    entrega: tasks[0] || "",
    primera: first?.subject || next?.subject || "",
    entrada: first?.start || next?.start || "",
    ciudad: weather?.city || "",
    cielo: weather?.sky || "",
    min: weather ? String(weather.min) : "",
    max: weather ? String(weather.max) : "",
  };
  let title = null;
  for (const kind of kinds) {
    const phrase = pick(phrases[kind] || [], weather, day.weekday);
    if (phrase) { title = fill(phrase, values); break; }
  }
  if (!title) return null;

  // The body: the weather, then the facts, as muxp wrote them.
  const facts = [];
  if (evaluations.length === 1) facts.push(`Hoy tienes prueba de ${values.materia} a las ${values.hora}.`);
  if (evaluations.length >= 2) facts.push(`Hoy tienes ${evaluations.length} pruebas: ${values.pruebas}.`);
  if (tasks.length) facts.push(`Hoy entregas ${joinNames(tasks)}. Ojalá tengas todo listo.`);
  if (first) facts.push(`Inicias a las ${first.start} con ${first.subject}.`);
  else if (next) facts.push(`Tu próxima clase: ${next.subject} a las ${next.start}.`);
  if (!facts.length) return null;
  if (weather?.wet) facts.push("¡Lleva paraguas!");
  else if (cold) facts.push("¡Abrígate!");
  else if (hot) facts.push("¡Lleva agua!");
  else if (day.weekday === 1 && !evaluations.length) facts.push("¡Buena semana!");
  else if (day.weekday === 5 && !evaluations.length) facts.push("¡Viernes!");
  const sky = weather ? `${weather.emoji} ${weather.wet && weather.sky ? `${weather.sky}, ` : ""}${weather.max}°` : null;
  return { title, body: [sky, facts.join(" ")].filter(Boolean).join(" | ") };
}

module.exports = { KINDS, DEFAULT_PHRASES, loadPhrases, ondaMessage };
