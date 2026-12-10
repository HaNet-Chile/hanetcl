const { onCall, HttpsError } = require("./regions");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { alertAccount, noteSessionsCut } = require("./security");
const { requireStaff } = require("./staff");

// People of an institution, for the HNT panel and the web panel's
// Administración area: who is on the roster, who already linked their HaNet
// ID, with which role, and the actions on them.
//
// HNT: every institution, every role. Admin: only their own institution, and
// they name Profesor, Directiva, CEE or Estudiante (never Admin or HNT, and
// never change someone who already is one). CEE: only their institution's
// directivas de curso (Estudiante ⇄ Directiva), and they never see RUT or
// email. Admin and CEE only from the web panel (staff.js).

const ROLES = ["Estudiante", "Directiva", "CEE", "Profesor", "Admin", "HNT"];
// What each role besides HNT may give, and may take away.
const GRANTS = {
  Admin: ["Estudiante", "Directiva", "CEE", "Profesor"],
  CEE: ["Estudiante", "Directiva"],
};
const MAX_MEMBERS = 1000;
// Roles a course change never touches, and only HNT edits.
const PROTECTED = ["Admin", "HNT"];
// The roster's course for teachers and staff (never moves to another year).
const STAFF_COURSE = "Docente";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PARALLEL = 10;

function identityDb(getAdminApp) {
  return getFirestore(getAdminApp(), "hn-enrollmentdata");
}

function requireHnt(request) {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Debes iniciar sesión.");
  }
  if (request.auth.token.role !== "HNT") {
    throw new HttpsError("permission-denied", "Esta acción es solo para el equipo HaNet.");
  }
  return request.auth;
}

function text(value, max) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
}

function rutOf(value) {
  const rut = typeof value === "string" ? value.replace(/[^0-9kK]/g, "").toUpperCase() : "";
  return /^\d{6,8}[0-9K]$/.test(rut) ? rut : "";
}

function id(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value) ? value : "";
}

// Role and course travel in the token; keep the rest of the claims as they are.
async function writeClaims(adminApp, uid, changes) {
  const auth = getAuth(adminApp);
  const current = (await auth.getUser(uid)).customClaims || {};
  const next = { ...current };
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) delete next[key];
    else next[key] = value;
  }
  await auth.setCustomUserClaims(uid, next);
}


// Undoes someone's link (adminUnlinkMember, and taking a row off the roster
// or a course that leaves): the HaNet ID stays, the profile, role and course go.
async function unlinkUser(getAdminApp, staff, uid, { alert = true } = {}) {
  const db = identityDb(getAdminApp);
  const userRef = db.collection("users").doc(uid);
  const linkRef = db.collection("identityLinks").doc(uid);
  let institutionName = null;

  await db.runTransaction(async (tx) => {
    const [user, link] = await Promise.all([tx.get(userRef), tx.get(linkRef)]);
    if (!user.exists) {
      throw new HttpsError("not-found", "Esa persona no está vinculada.");
    }
    if (!staff.hnt) {
      if (user.data().institutionId !== staff.institutionId) {
        throw new HttpsError("permission-denied", "Esa persona no es de tu institución.");
      }
      if (["Admin", "HNT"].includes(user.data().role)) {
        throw new HttpsError("permission-denied", "A esa persona la desvincula el equipo HaNet.");
      }
    }

    const institutionId = user.data().institutionId || link.data()?.institutionId;
    const rut = user.data().rut || link.data()?.rut;
    if (institutionId) {
      const institution = await tx.get(db.collection("institutions").doc(institutionId));
      institutionName = institution.data()?.name || null;
    }
    if (institutionId && rut) {
      const personRef = db.collection("institutions").doc(institutionId).collection("roster").doc(rut);
      const person = await tx.get(personRef);
      if (person.exists && person.data().linkedUid === uid) {
        tx.update(personRef, { linkedUid: FieldValue.delete(), linkedAt: FieldValue.delete() });
      }
    }
    tx.delete(userRef);
    tx.delete(linkRef);
  });

  await writeClaims(getAdminApp(), uid, { role: null, courseId: null, institutionId: null });
  if (alert) await alertAccount(getAdminApp, uid, {
    kind: "role",
    title: "Tu cuenta se desvinculó",
    body: `${institutionName ? `Tu HaNet ID ya no está vinculado a ${institutionName}` : "Tu HaNet ID ya no está vinculado a tu institución"}. Si es un error, habla con tu liceo.`,
  });
}

function build(getAdminApp) {
  const adminListMembers = onCall(async (request) => {
    const requested = id(request.data?.institutionId);
    const staff = await requireStaff(getAdminApp, request, ["Admin", "CEE"], requested || null);
    const institutionId = requested || staff.institutionId || "";
    const db = identityDb(getAdminApp);
    const institutionRef = db.collection("institutions").doc(institutionId);

    if (!institutionId || !(await institutionRef.get()).exists) {
      throw new HttpsError("not-found", "No encontramos esa institución.");
    }

    const roster = await institutionRef.collection("roster").limit(MAX_MEMBERS).get();
    const linkedRefs = roster.docs
      .filter(doc => doc.data().linkedUid)
      .map(doc => db.collection("users").doc(doc.data().linkedUid));
    const profiles = linkedRefs.length > 0 ? await db.getAll(...linkedRefs) : [];
    const roleByUid = new Map(profiles.filter(doc => doc.exists).map(doc => [doc.id, doc.data().role || "Estudiante"]));
    const blockedUids = new Set(profiles.filter(doc => doc.exists && doc.data().blocked === true).map(doc => doc.id));

    const members = roster.docs.map((doc) => {
      const data = doc.data();
      const linkedUid = data.linkedUid && roleByUid.has(data.linkedUid) ? data.linkedUid : null;
      return {
        rut: data.rut,
        fullName: `${data.nombres} ${data.apellidos}`,
        nombres: data.nombres,
        apellidos: data.apellidos,
        curso: data.curso,
        email: data.email,
        uid: linkedUid,
        role: linkedUid ? roleByUid.get(linkedUid) : null,
        blocked: linkedUid ? blockedUids.has(linkedUid) : false,
        // The role this person gets when they link (adminSetPendingRole).
        pendingRole: !linkedUid && ROLES.includes(data.pendingRole) ? data.pendingRole : null,
      };
    }).sort((a, b) => a.fullName.localeCompare(b.fullName, "es"));

    // CEE are students: they see who linked, their course and role, no more.
    if (staff.role === "CEE") {
      return {
        members: members
          .filter(member => member.uid)
          .map(({ fullName, curso, uid, role }) => ({ rut: uid, fullName, nombres: null, apellidos: null, curso, email: null, uid, role, blocked: false, pendingRole: null })),
        truncated: roster.size >= MAX_MEMBERS,
        grants: GRANTS.CEE,
      };
    }
    return { members, truncated: roster.size >= MAX_MEMBERS, grants: staff.hnt ? ROLES : GRANTS[staff.role] };
  });

  const adminSetRole = onCall(async (request) => {
    const staff = await requireStaff(getAdminApp, request, ["Admin", "CEE"]);
    const caller = staff.auth;
    const uid = id(request.data?.uid);
    const role = request.data?.role;

    if (!uid || !ROLES.includes(role)) {
      throw new HttpsError("invalid-argument", "Ese rol no existe.");
    }
    // Changing your own role could leave the panel without anyone able to enter it.
    if (uid === caller.uid) {
      throw new HttpsError("failed-precondition", "No puedes cambiar tu propio rol.");
    }

    const db = identityDb(getAdminApp);
    const userRef = db.collection("users").doc(uid);
    const user = await userRef.get();
    if (!user.exists) {
      throw new HttpsError("not-found", "Esa persona todavía no ha vinculado su HaNet ID.");
    }
    if (!staff.hnt) {
      const grants = GRANTS[staff.role];
      const current = user.data().role || "Estudiante";
      if (user.data().institutionId !== staff.institutionId) {
        throw new HttpsError("permission-denied", "Esa persona no es de tu institución.");
      }
      if (!grants.includes(role) || !grants.includes(current)) {
        throw new HttpsError("permission-denied", "Ese cambio de rol lo hace el equipo HaNet.");
      }
    }

    await userRef.update({ role, roleUpdatedAt: FieldValue.serverTimestamp(), roleUpdatedBy: caller.uid });
    await writeClaims(getAdminApp(), uid, { role });
    if ((user.data().role || "Estudiante") !== role) {
      await alertAccount(getAdminApp, uid, {
        kind: "role",
        title: "Cambió tu rol en HaNet",
        body: `Ahora tu rol es ${role}. Si no lo esperabas, escríbenos a muxp@muxp.art.`,
      });
    }
    return { role };
  });

  // Names someone on the roster for a role before they link their HaNet ID:
  // completeInstitutionalLink gives it to them instead of Estudiante. That way
  // a new institution's first Admin can start the day they join. HaNet team
  // roles are never given this way. null (or Estudiante) takes it back.
  const adminSetPendingRole = onCall({ invoker: "public" }, async (request) => {
    const institutionId = id(request.data?.institutionId);
    const staff = await requireStaff(getAdminApp, request, ["Admin"], institutionId || null);
    const rut = typeof request.data?.rut === "string" ? request.data.rut.replace(/[^0-9kK]/g, "").toUpperCase() : "";
    const requested = request.data?.role ?? null;
    const role = requested === "Estudiante" ? null : requested;
    const grants = staff.hnt ? ROLES.filter(item => item !== "HNT") : GRANTS[staff.role];

    if (!institutionId || !/^\d{6,8}[0-9K]$/.test(rut)) {
      throw new HttpsError("invalid-argument", "Elige a una persona de la nómina.");
    }
    if (role !== null && !grants.includes(role)) {
      throw new HttpsError("permission-denied", "Ese rol lo asigna el equipo HaNet.");
    }

    const ref = identityDb(getAdminApp).collection("institutions").doc(institutionId).collection("roster").doc(rut);
    const row = await ref.get();
    if (!row.exists) throw new HttpsError("not-found", "Esa persona no está en la nómina.");
    if (row.data().linkedUid) {
      throw new HttpsError("failed-precondition", "Esa persona ya se unió a HaNet: cámbiale el rol en Personas y roles.");
    }
    const current = row.data().pendingRole || null;
    if (!staff.hnt && current && !grants.includes(current)) {
      throw new HttpsError("permission-denied", "Ese rol lo asignó el equipo HaNet.");
    }

    await ref.update(role === null
      ? { pendingRole: FieldValue.delete(), pendingRoleBy: FieldValue.delete(), pendingRoleAt: FieldValue.delete() }
      : { pendingRole: role, pendingRoleBy: staff.auth.uid, pendingRoleAt: FieldValue.serverTimestamp() });
    console.log("adminSetPendingRole", { institutionId, role, by: staff.auth.uid });
    return { pendingRole: role };
  });

  // Blocks or unblocks a HaNet ID for breaking the terms. Firebase Auth
  // disables the account, so it cannot sign in and its session stops working
  // (the app shows the blocked screen); the profile keeps the flag for the panel.
  const adminSetBlocked = onCall({ invoker: "public" }, async (request) => {
    const caller = requireHnt(request);
    const uid = id(request.data?.uid);
    const blocked = request.data?.blocked === true;
    if (!uid) {
      throw new HttpsError("invalid-argument", "Falta indicar a quién bloquear.");
    }
    if (uid === caller.uid) {
      throw new HttpsError("failed-precondition", "No puedes bloquearte a ti.");
    }

    const userRef = identityDb(getAdminApp).collection("users").doc(uid);
    if (!(await userRef.get()).exists) {
      throw new HttpsError("not-found", "Esa persona todavía no ha vinculado su HaNet ID.");
    }

    const auth = getAuth(getAdminApp());
    await auth.updateUser(uid, { disabled: blocked });
    if (blocked) {
      await auth.revokeRefreshTokens(uid);
      // HaNet cut the sessions, not a new password.
      await noteSessionsCut(getAdminApp, uid);
    }
    await userRef.update({
      blocked,
      blockedUpdatedAt: FieldValue.serverTimestamp(),
      blockedUpdatedBy: caller.uid,
    });
    console.log("adminSetBlocked", { by: caller.uid, uid, blocked });
    return { blocked };
  });

  // Undoes the link: the person keeps their HaNet ID but loses the profile,
  // the role and the course, and their roster row becomes available again.
  const adminUnlinkMember = onCall(async (request) => {
    const staff = await requireStaff(getAdminApp, request, ["Admin"]);
    const caller = staff.auth;
    const uid = id(request.data?.uid);
    if (!uid) {
      throw new HttpsError("invalid-argument", "Falta indicar a quién desvincular.");
    }
    if (uid === caller.uid) {
      throw new HttpsError("failed-precondition", "No puedes desvincularte a ti.");
    }

    await unlinkUser(getAdminApp, staff, uid);
    console.log("adminUnlinkMember", { by: caller.uid, uid });
    return { unlinked: true };
  });

  // Fixes one row of the roster: names, course or email. If that person
  // already linked their HaNet ID, their profile follows (course in the token
  // too), so changing someone's course no longer needs the database.
  const adminUpdateRosterEntry = onCall({ invoker: "public" }, async (request) => {
    const institutionId = id(request.data?.institutionId);
    const staff = await requireStaff(getAdminApp, request, ["Admin"], institutionId || null);
    const rut = rutOf(request.data?.rut);
    if (!institutionId || !rut) throw new HttpsError("invalid-argument", "Elige a una persona de la nómina.");
    const nombres = text(request.data?.nombres, 80);
    const apellidos = text(request.data?.apellidos, 80);
    const curso = text(request.data?.curso, 60);
    const email = text(request.data?.email, 120).toLowerCase();
    if (!nombres || !apellidos) throw new HttpsError("invalid-argument", "Faltan nombres o apellidos.");
    if (!curso) throw new HttpsError("invalid-argument", "Falta el curso.");
    if (!EMAIL.test(email)) throw new HttpsError("invalid-argument", "Ese correo no es válido.");

    const db = identityDb(getAdminApp);
    const ref = db.collection("institutions").doc(institutionId).collection("roster").doc(rut);
    const row = await ref.get();
    if (!row.exists) throw new HttpsError("not-found", "Esa persona no está en la nómina.");
    const uid = row.data().linkedUid || null;
    const user = uid ? await db.collection("users").doc(uid).get() : null;
    if (!staff.hnt && user?.exists && PROTECTED.includes(user.data().role)) {
      throw new HttpsError("permission-denied", "A esa persona la cambia el equipo HaNet.");
    }

    const courseChanged = row.data().curso !== curso;
    await ref.update({ nombres, apellidos, curso, email, updatedAt: FieldValue.serverTimestamp() });
    if (user?.exists) {
      await user.ref.update({ name: `${nombres} ${apellidos}`, courseId: curso, institutionalEmail: email });
      if (courseChanged) {
        await writeClaims(getAdminApp(), uid, { courseId: curso });
        await alertAccount(getAdminApp, uid, {
          kind: "role",
          title: "Cambió tu curso en HaNet",
          body: `Ahora estás en ${curso}. Si no lo esperabas, habla con tu institución.`,
        });
      }
    }
    console.log("adminUpdateRosterEntry", { institutionId, linked: Boolean(user?.exists), courseChanged, by: staff.auth.uid });
    return { rut, fullName: `${nombres} ${apellidos}`, curso, email };
  });

  // Takes someone off the roster (they left the institution). If they had
  // linked their HaNet ID, it is unlinked first; the HaNet ID stays.
  const adminRemoveRosterEntry = onCall({ invoker: "public" }, async (request) => {
    const institutionId = id(request.data?.institutionId);
    const staff = await requireStaff(getAdminApp, request, ["Admin"], institutionId || null);
    const rut = rutOf(request.data?.rut);
    if (!institutionId || !rut) throw new HttpsError("invalid-argument", "Elige a una persona de la nómina.");
    const ref = identityDb(getAdminApp).collection("institutions").doc(institutionId).collection("roster").doc(rut);
    const row = await ref.get();
    if (!row.exists) return { removed: false };
    const uid = row.data().linkedUid || null;
    if (uid === staff.auth.uid) throw new HttpsError("failed-precondition", "No puedes sacarte a ti de la nómina.");
    if (uid && (await identityDb(getAdminApp).collection("users").doc(uid).get()).exists) {
      await unlinkUser(getAdminApp, staff, uid);
    }
    await ref.delete();
    console.log("adminRemoveRosterEntry", { institutionId, linked: Boolean(uid), by: staff.auth.uid });
    return { removed: true };
  });

  // "Pasar de año": moves whole courses at once (1° A → 2° A...), or lets a
  // course leave (to: null, for those who finish 4° medio: off the roster and
  // unlinked). Everything is read before writing, so 1° A → 2° A and
  // 2° A → 3° A in the same call don't step on each other. dryRun only counts.
  const adminPromoteCourses = onCall({ invoker: "public", timeoutSeconds: 540, memory: "512MiB" }, async (request) => {
    const institutionId = id(request.data?.institutionId);
    const staff = await requireStaff(getAdminApp, request, ["Admin"], institutionId || null);
    const dryRun = request.data?.dryRun === true;
    const raw = Array.isArray(request.data?.moves) ? request.data.moves : [];
    const moves = new Map();
    for (const move of raw) {
      const from = text(move?.from, 60);
      const to = move?.to === null ? null : text(move?.to, 60);
      if (!from || from === STAFF_COURSE || to === STAFF_COURSE || to === "") continue;
      if (to === from) continue;
      moves.set(from, to);
    }
    if (!institutionId) throw new HttpsError("invalid-argument", "Falta la institución.");
    if (moves.size === 0) throw new HttpsError("invalid-argument", "Elige al menos un curso que cambie.");

    const db = identityDb(getAdminApp);
    const institutionRef = db.collection("institutions").doc(institutionId);
    if (!(await institutionRef.get()).exists) throw new HttpsError("not-found", "No encontramos esa institución.");
    const rows = (await institutionRef.collection("roster").get()).docs.filter(doc => moves.has(doc.data().curso));
    const linkedUids = rows.map(doc => doc.data().linkedUid).filter(Boolean);
    const profiles = new Map();
    for (let start = 0; start < linkedUids.length; start += 300) {
      const chunk = linkedUids.slice(start, start + 300).map(uid => db.collection("users").doc(uid));
      (await db.getAll(...chunk)).filter(doc => doc.exists).forEach(doc => profiles.set(doc.id, doc.data()));
    }
    // Staff of the HaNet team or the leadership never move with a course.
    const movable = rows.filter(doc => {
      const profile = profiles.get(doc.data().linkedUid);
      return !profile || !PROTECTED.includes(profile.role);
    });
    const counts = { moved: 0, left: 0, linked: 0, skipped: rows.length - movable.length };
    movable.forEach(doc => {
      if (moves.get(doc.data().curso) === null) counts.left += 1;
      else counts.moved += 1;
      if (profiles.has(doc.data().linkedUid)) counts.linked += 1;
    });
    if (dryRun) return { dryRun: true, ...counts };

    for (let start = 0; start < movable.length; start += PARALLEL) {
      await Promise.all(movable.slice(start, start + PARALLEL).map(async (doc) => {
        const data = doc.data();
        const to = moves.get(data.curso);
        const uid = profiles.has(data.linkedUid) ? data.linkedUid : null;
        if (to === null) {
          if (uid) await unlinkUser(getAdminApp, staff, uid);
          await doc.ref.delete();
          return;
        }
        await doc.ref.update({ curso: to, updatedAt: FieldValue.serverTimestamp() });
        if (uid) {
          await db.collection("users").doc(uid).update({ courseId: to });
          await writeClaims(getAdminApp(), uid, { courseId: to });
        }
      }));
    }
    console.log("adminPromoteCourses", { institutionId, courses: moves.size, ...counts, by: staff.auth.uid });
    return { dryRun: false, ...counts };
  });

  // Ties the caller's own profile to an institution. Profiles created by
  // hand, before institutions existed, have none.
  const adminJoinInstitution = onCall(async (request) => {
    const caller = requireHnt(request);
    const institutionId = id(request.data?.institutionId);
    const db = identityDb(getAdminApp);

    const institution = institutionId ? await db.collection("institutions").doc(institutionId).get() : null;
    if (!institution?.exists || institution.get("deletion")) {
      throw new HttpsError("not-found", "No encontramos esa institución.");
    }
    const userRef = db.collection("users").doc(caller.uid);
    if (!(await userRef.get()).exists) {
      throw new HttpsError("failed-precondition", "Tu cuenta no tiene un perfil al que asignarle institución.");
    }

    await userRef.update({ institutionId });
    return { institutionId };
  });

  return {
    adminListMembers, adminSetRole, adminSetPendingRole, adminSetBlocked, adminUnlinkMember, adminJoinInstitution,
    adminUpdateRosterEntry, adminRemoveRosterEntry, adminPromoteCourses,
  };
}

module.exports = { build, unlinkUser };
