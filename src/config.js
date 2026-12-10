export const API_URL = import.meta.env.VITE_DIRECTUS_URL || 'http://localhost:8055';
export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false';
export const POLL_MS = 90_000; // notification re-fetch interval
export const AI_ENABLED = false; // flip to true when the AI backend exists
