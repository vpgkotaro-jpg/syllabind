// localStorage persistence. Everything stays in this browser; nothing is sent anywhere.

export const STORAGE_KEY = 'syllabind.v1';

export function emptyState() {
  return { version: 1, courses: [] };
}

/** Load state, tolerating missing or corrupt data (returns an empty state instead of throwing). */
export function loadState(storage = globalThis.localStorage) {
  try {
    const raw = storage && storage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.courses)) return emptyState();
    data.courses = data.courses.filter((c) => c && typeof c.id === 'string' && Array.isArray(c.items));
    data.courses.forEach((c) => {
      c.scores = c.scores && typeof c.scores === 'object' ? c.scores : {};
      c.policies = Array.isArray(c.policies) ? c.policies : [];
    });
    return data;
  } catch (err) {
    return emptyState();
  }
}

/** Save state. Returns false if storage is unavailable or full. */
export function saveState(state, storage = globalThis.localStorage) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (err) {
    return false;
  }
}

export function clearState(storage = globalThis.localStorage) {
  try {
    storage.removeItem(STORAGE_KEY);
    return true;
  } catch (err) {
    return false;
  }
}
