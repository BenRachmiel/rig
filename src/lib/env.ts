export const PREAMP_ADMIN_URL =
  process.env.PREAMP_ADMIN_URL ?? "http://localhost:4534";
export const PREAMP_URL = process.env.PREAMP_URL ?? "http://localhost:4533";
export const MUSIC_DIR = process.env.MUSIC_DIR ?? "/music";
export const DATA_DIR = process.env.DATA_DIR ?? "/data";
/** How many proxies in front add to X-Forwarded-For: a gateway, then oauth2-proxy. */
const hops = Number(process.env.PROXY_HOPS);
export const PROXY_HOPS = Number.isInteger(hops) && hops > 0 ? hops : 2;
export const LISTENBRAINZ_TOKEN = process.env.LISTENBRAINZ_TOKEN;
/** Where rips wait to be imported, relative to MUSIC_DIR. */
export const INGEST_DIR = process.env.INGEST_DIR ?? "_slskd";
/** OpenAI-compatible API for the import assistant, including the /v1. */
export const LLM_URL = process.env.LLM_URL;
export const LLM_API_KEY = process.env.LLM_API_KEY;
export const LLM_MODEL = process.env.LLM_MODEL;
