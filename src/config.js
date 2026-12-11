const envUrl = (import.meta.env.VITE_DIRECTUS_URL || '').trim();
const isLocalTarget = !envUrl || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/i.test(envUrl);
export const API_URL = import.meta.env.DEV && isLocalTarget
  ? ''
  : (envUrl ? envUrl.replace(/\/+$/, '') : '');
export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false';
export const POLL_MS = 90_000; // notification re-fetch interval
export const AI_ENABLED = false; // flip to true when the AI backend exists
