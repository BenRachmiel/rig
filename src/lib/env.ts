export const PREAMP_ADMIN_URL =
  process.env.PREAMP_ADMIN_URL ?? "http://localhost:4534";
export const PREAMP_URL = process.env.PREAMP_URL ?? "http://localhost:4533";
/** Sign-in names that may change the library, comma separated. Unset: everyone signed in may. */
export const ADMIN_USERS = (process.env.ADMIN_USERS ?? "").split(",").map((u) => u.trim()).filter(Boolean);
export const MUSIC_DIR = process.env.MUSIC_DIR ?? "/music";
export const DATA_DIR = process.env.DATA_DIR ?? "/data";
export const LISTENBRAINZ_TOKEN = process.env.LISTENBRAINZ_TOKEN;
/** Where rips wait to be imported, relative to MUSIC_DIR. */
export const INGEST_DIR = process.env.INGEST_DIR ?? "_slskd";
/** OpenAI-compatible API for the import assistant, including the /v1. */
export const LLM_URL = process.env.LLM_URL;
export const LLM_API_KEY = process.env.LLM_API_KEY;
export const LLM_MODEL = process.env.LLM_MODEL;
