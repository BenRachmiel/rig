import { PREAMP_ADMIN_URL } from "@/lib/env";
import { remoteUserHeader } from "@/lib/server-helpers";
import { fetchUpstream } from "@/lib/upstream";

const scan = async (method: "GET" | "POST") => {
  const res = await fetchUpstream(`${PREAMP_ADMIN_URL}/admin/scan`, { method, headers: await remoteUserHeader() });
  return new Response(res.body, { status: res.status, headers: { "content-type": "application/json" } });
};

export const GET = () => scan("GET");
export const POST = () => scan("POST");
