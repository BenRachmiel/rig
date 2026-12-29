import { jsonBody, readJson } from "@/lib/read-json";
import type { RunnerStatus } from "@/lib/runners/runners";
import type { RunMode } from "@/types/api";

const API = "/api/runners";

const ask = async (init?: RequestInit) => (await readJson<{ runners: RunnerStatus[] }>(await fetch(API, init))).runners;

export const runnersApi = {
  list: () => ask(),
  start: (id: string, mode: RunMode) => ask(jsonBody("POST", { id, mode })),
  stop: (id: string) => ask(jsonBody("DELETE", { id })),
};
