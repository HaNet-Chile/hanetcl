/**
 * Tells a sign-out HaNet asked for (the person's own "Cerrar sesión", an
 * error screen leaving the account) from one it didn't: a password reset,
 * "Cerrar sesión en todas partes" on another device, a blocked account. Only
 * the second one gets the "Tu sesión se cerró" alert.
 */
let expected = false;

/** Called right before HaNet itself signs out. */
export function expectSignOut() {
  expected = true;
}

/** Whether the sign-out that just happened was HaNet's own; resets the mark. */
export function takeExpectedSignOut() {
  const was = expected;
  expected = false;
  return was;
}
