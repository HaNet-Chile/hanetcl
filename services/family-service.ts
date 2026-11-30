import AsyncStorage from '@react-native-async-storage/async-storage';
import { httpsCallable } from 'firebase/functions';

import { functions } from '@/services/firebase';
import type { GradeBookSubject } from '@/services/classhall-service';
import type { SchoolYearDates } from '@/services/grade-book';

// HaNet Familias (functions/family.js): the student invites a guardian with a
// one-use code, a student of 14 or more confirms, and the guardian sees the
// course's Calendar, the day's blocks and the grades already uncovered.

export type Relation = 'madre' | 'padre' | 'apoderado' | 'tutor';
export const RELATIONS: Relation[] = ['madre', 'padre', 'apoderado', 'tutor'];

export type LinkStatus = 'pending' | 'active';

// ─── The student ─────────────────────────────────────────────────────────────

export type FamilyGuardian = {
  uid: string;
  name: string;
  email: string | null;
  relation: Relation;
  status: LinkStatus;
  requestedAt: number | null;
  since: number | null;
};

export type FamilyInvite = { id: string; createdAt: number | null; expiresAt: number };

export type MyFamily = { guardians: FamilyGuardian[]; invites: FamilyInvite[]; canRemove: boolean; max: number };

export async function getMyFamily() {
  return (await httpsCallable<void, MyFamily>(functions, 'getMyFamily')()).data;
}

export async function createFamilyInvite() {
  const invite = (await httpsCallable<void, { id: string; code: string; expiresAt: number }>(functions, 'createFamilyInvite')()).data;
  await rememberCode(invite.id, invite.code);
  return invite;
}

export async function revokeFamilyInvite(id: string) {
  await httpsCallable<{ id: string }, { ok: boolean }>(functions, 'revokeFamilyInvite')({ id });
}

export async function answerGuardianRequest(guardianUid: string, accept: boolean) {
  return (await httpsCallable<{ guardianUid: string; accept: boolean }, { status: 'active' | 'removed' }>(functions, 'answerGuardianRequest')({ guardianUid, accept })).data;
}

export async function removeGuardian(guardianUid: string) {
  await httpsCallable<{ guardianUid: string }, { ok: boolean }>(functions, 'removeGuardian')({ guardianUid });
}

// The backend keeps only a code's hash, so the phone that made it remembers
// the code itself, to show it again while it is open.
const CODES_KEY = 'hanet.familyCodes';

async function readCodes(): Promise<Record<string, string>> {
  try {
    return JSON.parse((await AsyncStorage.getItem(CODES_KEY)) || '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

async function rememberCode(id: string, code: string) {
  const codes = await readCodes();
  codes[id] = code;
  await AsyncStorage.setItem(CODES_KEY, JSON.stringify(codes)).catch(() => undefined);
}

/** The codes this phone made that are still open. */
export async function rememberedCodes(openIds: string[]) {
  const codes = await readCodes();
  const kept = Object.fromEntries(Object.entries(codes).filter(([id]) => openIds.includes(id)));
  if (Object.keys(kept).length !== Object.keys(codes).length) {
    await AsyncStorage.setItem(CODES_KEY, JSON.stringify(kept)).catch(() => undefined);
  }
  return kept;
}

// ─── The guardian ────────────────────────────────────────────────────────────

export type InvitePreview = {
  student: { name: string; courseId: string | null };
  institutionName: string;
  /** First student: the adult and terms boxes still have to be ticked. */
  needsDeclaration: boolean;
};

/** Letters and digits only, in capitals, as the code is shown (no O, 0, I or 1). */
export function cleanFamilyCode(text: string) {
  return text.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/[OI01]/g, '').slice(0, 9);
}

export function formatFamilyCode(code: string) {
  return [code.slice(0, 3), code.slice(3, 6), code.slice(6, 9)].filter(Boolean).join('-');
}

export async function previewFamilyInvite(code: string) {
  return (await httpsCallable<{ code: string }, InvitePreview>(functions, 'previewFamilyInvite')({ code })).data;
}

export async function redeemFamilyInvite(input: { code: string; relation: Relation; adult: boolean; terms: boolean }) {
  return (await httpsCallable<typeof input, { status: LinkStatus; studentName: string }>(functions, 'redeemFamilyInvite')(input)).data;
}

export type Ward = {
  uid: string;
  name: string;
  courseId: string | null;
  relation: Relation;
  status: LinkStatus;
  requestedAt: number | null;
};

export async function getMyWards() {
  return (await httpsCallable<void, { institutionName: string | null; wards: Ward[] }>(functions, 'getMyWards')()).data;
}

export type WardEvent = { id: string; title: string; type: string; subject: string; startDate: number | null; endDate: number | null };
export type WardBlock = { start: string; end: string; subject: string; room: string };

export type WardOverview = {
  student: { uid: string; name: string; courseId: string | null };
  institutionName: string | null;
  calendar: WardEvent[];
  today: WardBlock[];
  grades: {
    on: boolean;
    /** Only the grades the guardian may see, all marked as seen. */
    subjects: GradeBookSubject[];
    /** Published, but neither uncovered nor 24 h old yet. */
    waiting: number;
    nextAt: number | null;
    schoolYear: SchoolYearDates | null;
  };
};

export async function getWardOverview(studentUid: string) {
  return (await httpsCallable<{ studentUid: string }, WardOverview>(functions, 'getWardOverview')({ studentUid })).data;
}

export async function leaveWard(studentUid: string) {
  await httpsCallable<{ studentUid: string }, { ok: boolean }>(functions, 'leaveWard')({ studentUid });
}

/** The first name, for "Notas de Matías". */
export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || name;
}
