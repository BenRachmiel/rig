import { jsonBody, readJson } from "@/lib/read-json";
import type { RunnerStatus } from "@/lib/runners/runners";

const API = "/api/runners";

const ask = async (init?: RequestInit) => (await readJson<{ runners: RunnerStatus[] }>(await fetch(API, init))).runners;

export const runnersApi = {
  list: () => ask(),
  start: (id: string) => ask(jsonBody("POST", { id })),
  stop: (id: string) => ask(jsonBody("DELETE", { id })),
};
