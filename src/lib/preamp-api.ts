import type { Credential, Stats, ScanStatus, IssuesResponse, User, UserStatus, Role } from "@/types/api";

import { jsonBody, readJson } from "@/lib/read-json";
import { trackRequest } from "@/stores/net-store";

const API = "/api/preamp";

const api = async <T = unknown>(path: string, init?: RequestInit): Promise<T> =>
  readJson(await trackRequest(fetch(`${API}${path}`, init)));

export const preampApi = {
  listUsers: () => api<User[]>("/users"),

  updateUser: (id: string, change: { status?: UserStatus; role?: Role }) =>
    api<User>(`/users/${id}`, jsonBody("PATCH", change)),

  deleteUser: (id: string) => api<null>(`/users/${id}`, { method: "DELETE" }),

  /** Your own; with `everyone`, which only an admin may ask for, all of them. */
  listCredentials: (everyone = false) => api<Credential[]>(everyone ? "/credentials?scope=all" : "/credentials"),

  createCredential: (body: {
    client_name: string;
    legacy_auth: boolean;
    ttl: string;
    no_history: boolean;
    read_only: boolean;
  }) => api<Credential>("/credentials", jsonBody("POST", body)),

  renewCredential: (id: string) =>
    api<Credential>(`/credentials/${id}/renew`, { method: "POST" }),

  deleteCredential: (id: string) =>
    api<null>(`/credentials/${id}`, { method: "DELETE" }),

  stats: () => api<Stats>("/stats"),

  scanStatus: () => api<ScanStatus>("/scan"),

  startScan: () => api<ScanStatus>("/scan", { method: "POST" }),

  issues: (type: string, limit = 50, offset = 0) =>
    api<IssuesResponse>(
      `/issues?type=${type}&limit=${limit}&offset=${offset}`,
    ),
};
