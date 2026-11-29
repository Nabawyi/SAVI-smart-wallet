const cooldownMs = 60_000;
const inMemory = new Map<string, number>();

function storageKey(uid: string) {
  return `savi-verification-cooldown:${uid}`;
}

export function markVerificationSent(uid: string) {
  const until = Date.now() + cooldownMs;
  inMemory.set(uid, until);
  try {
    sessionStorage.setItem(storageKey(uid), String(until));
  } catch {
    // The in-memory cooldown still applies if browser storage is unavailable.
  }
}

export function resendSeconds(uid: string) {
  let until = inMemory.get(uid) ?? 0;
  try {
    until = Math.max(until, Number(sessionStorage.getItem(storageKey(uid))) || 0);
  } catch {
    // Use the in-memory timestamp.
  }
  return Math.max(0, Math.min(60, Math.ceil((until - Date.now()) / 1000)));
}
