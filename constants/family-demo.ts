import type { Ward, WardOverview } from '@/services/family-service';
import type { GradeBookSubject } from '@/services/classhall-service';

// Sample data for the HaNet Familias test view (Panel HNT → "Probar HaNet
// Familias", /family?demo=1). A fictional institution and students: nothing
// here is read from or written to the backend. Dates move with today.

const DAY = 24 * 60 * 60 * 1000;

export const DEMO_INSTITUTION = 'Liceo de ejemplo';

export const DEMO_WARDS: Ward[] = [
  { uid: 'demo-matias', name: 'Matías Rojas', courseId: 'Segundo Medio A', relation: 'madre', status: 'active', requestedAt: null },
  { uid: 'demo-sofia', name: 'Sofía Rojas', courseId: 'Séptimo Básico B', relation: 'madre', status: 'active', requestedAt: null },
];

function at(now: number, days: number, hour: number, minute = 0) {
  const date = new Date(now + days * DAY);
  date.setHours(hour, minute, 0, 0);
  return date.getTime();
}

function grade(id: string, title: string, value: number, now: number, daysAgo: number) {
  const date = at(now, -daysAgo, 10);
  return { evaluationId: id, title, date, weight: null, grade: value, seen: true, corrected: false, publishedAt: date };
}

function subject(hallId: string, name: string, teacher: string, grades: GradeBookSubject['grades']): GradeBookSubject {
  return { hallId, subject: name, plan: 'comun', teacherName: teacher, grades };
}

const WEEKDAY_BLOCKS = [
  { start: '08:00', end: '09:30' },
  { start: '09:45', end: '11:15' },
  { start: '11:30', end: '13:00' },
  { start: '14:00', end: '15:30' },
];

export function demoOverview(uid: string, now: number): WardOverview {
  const matias = uid === 'demo-matias';
  const ward = DEMO_WARDS.find(item => item.uid === uid) ?? DEMO_WARDS[0];
  const weekday = new Date(now).getDay();
  const subjects = matias
    ? ['Matemática', 'Lengua y Literatura', 'Biología', 'Historia, Geografía y Ciencias Sociales']
    : ['Lengua y Literatura', 'Matemática', 'Inglés', 'Artes Visuales'];
  const rooms = matias ? ['Sala 21', 'Sala 21', 'Laboratorio', 'Sala 21'] : ['Sala 7', 'Sala 7', 'Sala 9', 'Taller de artes'];
  const today = weekday === 0 || weekday === 6
    ? []
    : WEEKDAY_BLOCKS.map((block, index) => ({ ...block, subject: subjects[index], room: rooms[index] }));

  const calendar = matias
    ? [
      { id: 'd1', title: 'Prueba de funciones cuadráticas', type: 'Evaluación sumativa', subject: 'Matemática', startDate: at(now, 1, 8), endDate: at(now, 1, 9, 30) },
      { id: 'd2', title: 'Informe de laboratorio', type: 'Entrega', subject: 'Biología', startDate: at(now, 3, 23, 59), endDate: at(now, 3, 23, 59) + 60000 },
      { id: 'd3', title: 'Control de lectura', type: 'Evaluación formativa', subject: 'Lengua y Literatura', startDate: at(now, 6, 9, 45), endDate: at(now, 6, 11, 15) },
      { id: 'd4', title: 'Ensayo sobre la Independencia', type: 'Tarea', subject: 'Historia, Geografía y Ciencias Sociales', startDate: at(now, 9, 14), endDate: at(now, 9, 14) + 60000 },
      { id: 'd5', title: 'Feria científica', type: 'Actividad', subject: '', startDate: at(now, 14, 10), endDate: at(now, 14, 13) },
    ]
    : [
      { id: 'd6', title: 'Disertación de un libro', type: 'Evaluación sumativa', subject: 'Lengua y Literatura', startDate: at(now, 2, 8), endDate: at(now, 2, 9, 30) },
      { id: 'd7', title: 'Vocabulario unidad 3', type: 'Evaluación formativa', subject: 'Inglés', startDate: at(now, 5, 11, 30), endDate: at(now, 5, 13) },
      { id: 'd8', title: 'Maqueta de volumen', type: 'Entrega', subject: 'Artes Visuales', startDate: at(now, 8, 14), endDate: at(now, 8, 14) + 60000 },
    ];

  const book = matias
    ? [
      subject('h1', 'Matemática', 'Paula Méndez', [grade('g1', 'Prueba de ecuaciones', 6.2, now, 12), grade('g2', 'Control de potencias', 5.4, now, 30)]),
      subject('h2', 'Lengua y Literatura', 'Andrés Soto', [grade('g3', 'Ensayo argumentativo', 6.8, now, 8)]),
      subject('h3', 'Biología', 'Camila Pérez', [grade('g4', 'Prueba de célula', 4.9, now, 20), grade('g5', 'Laboratorio de mitosis', 6.0, now, 5)]),
    ]
    : [
      subject('h4', 'Lengua y Literatura', 'Rosa Fuentes', [grade('g6', 'Comprensión lectora', 6.5, now, 10)]),
      subject('h5', 'Matemática', 'Jorge Vidal', [grade('g7', 'Prueba de fracciones', 5.8, now, 15)]),
    ];

  return {
    student: { uid: ward.uid, name: ward.name, courseId: ward.courseId },
    institutionName: DEMO_INSTITUTION,
    calendar,
    today,
    grades: { on: true, subjects: book, waiting: matias ? 1 : 0, nextAt: matias ? now + 6 * 60 * 60 * 1000 : null, schoolYear: null },
  };
}
