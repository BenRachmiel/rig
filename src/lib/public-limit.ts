/**
 * Limits on the public pages, which anyone may hammer. Applied before Next sees a request, so a refused
 * one costs no rendering and no database. In memory: rig runs as one process.
 */
import { Server, type IncomingMessage, type ServerResponse } from "node:http";
import { isIP } from "node:net";
import { PROXY_HOPS } from "@/lib/env";
import { isCoverPath } from "@/lib/public-path";

/** A page costs PAGE_COST and a picture 1, so a page with all its pictures is about 50. */
export const CLIENT = { burst: 300, perSecond: 5, open: 64 };
export const EVERYONE = { burst: 2000, perSecond: 50, open: 128 };
const PAGE_COST = 5;
/** Least recently seen go first. */
export const MAX_CLIENTS = 10_000;
/** A reader slower than this is cut off, or a few could hold every place. */
export const RESPONSE_MS = 30_000;

interface Bucket {
  tokens: number;
  at: number;
  open: number;
}

/** Seconds until `cost` can be paid; 0 if it just was. */
function pay(bucket: Bucket, { burst, perSecond }: typeof CLIENT, cost: number): number {
  const now = Date.now();
  bucket.tokens = Math.min(burst, bucket.tokens + ((now - bucket.at) / 1000) * perSecond);
  bucket.at = now;
  if (bucket.tokens < cost) return Math.ceil((cost - bucket.tokens) / perSecond);
  bucket.tokens -= cost;
  return 0;
}

/** One IPv6 household has a /64 to pick addresses from. */
function network(address: string): string {
  if (isIP(address) !== 6 || address.includes(".")) return address;
  const [head, tail] = address.split("::").map((part) => (part ? part.split(":") : []));
  const groups = tail ? [...head, ...Array(8 - head.length - tail.length).fill("0"), ...tail] : head;
  return groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(":");
}

/**
 * Who is asking. Each proxy in front appends the address it saw to X-Forwarded-For, so only the last
 * PROXY_HOPS entries are theirs; anything before them is whatever the client sent.
 */
function clientOf({ headers, socket }: IncomingMessage): string {
  const chain = String(headers["x-forwarded-for"] ?? "").split(",").map((entry) => entry.trim());
  const address = chain[Math.max(0, chain.length - PROXY_HOPS)];
  return network(isIP(address) ? address : (socket.remoteAddress ?? ""));
}

/**
 * The path, if it is under /s/ however it is spelled: what oauth2-proxy lets through arrives undecoded.
 * Null for any other path, undefined for a target that is no URL at all.
 */
function publicPath(url: string): string | null | undefined {
  // Appended, not resolved: against a base, //s/x would name a host
  const target = url.startsWith("/") ? `http://rig${url}` : url;
  if (!URL.canParse(target, "http://rig")) return undefined;
  let { pathname } = new URL(target, "http://rig");
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    // Malformed escapes: judged as sent
  }
  return /^\/+s\//i.test(pathname) ? pathname : null;
}

export function limiter() {
  const clients = new Map<string, Bucket>();
  const everyone: Bucket = { tokens: EVERYONE.burst, at: Date.now(), open: 0 };

  function clientBucket(key: string): Bucket {
    const bucket = clients.get(key) ?? { tokens: CLIENT.burst, at: Date.now(), open: 0 };
    // Back to the end of the line
    clients.delete(key);
    if (clients.size >= MAX_CLIENTS) clients.delete(clients.keys().next().value!);
    clients.set(key, bucket);
    return bucket;
  }

  function answer(response: ServerResponse, status: number, body: string, headers: Record<string, string> = {}): false {
    response.writeHead(status, { ...headers, "cache-control": "no-store", "content-type": "text/plain" }).end(`${body}\n`);
    return false;
  }

  const refuse = (response: ServerResponse, status: 429 | 503, seconds: number) =>
    answer(response, status, "Too many requests, try again shortly", { "retry-after": String(seconds) });

  /** Lets the request on to the app, or answers it here. */
  function admit(request: IncomingMessage, response: ServerResponse): boolean {
    const path = publicPath(request.url ?? "/");
    if (path === undefined) return answer(response, 400, "Bad request");
    if (path === null) return true;
    const client = clientBucket(clientOf(request));
    const cost = isCoverPath(path) ? 1 : PAGE_COST;
    const wait = pay(client, CLIENT, cost);
    if (wait) return refuse(response, 429, wait);
    if (client.open >= CLIENT.open) return refuse(response, 429, 1);
    if (everyone.open >= EVERYONE.open) return refuse(response, 503, 1);
    const crowded = pay(everyone, EVERYONE, cost);
    if (crowded) return refuse(response, 503, crowded);

    client.open++;
    everyone.open++;
    const timeout = setTimeout(() => response.destroy(), RESPONSE_MS);
    response.once("close", () => {
      clearTimeout(timeout);
      client.open--;
      everyone.open--;
    });
    return true;
  }

  return { admit, clients };
}

/** Puts the limits in front of every HTTP server of this process. */
export function limitPublicPages() {
  const { admit } = limiter();
  const emit = Server.prototype.emit;
  Server.prototype.emit = function (this: Server, event: string, ...args: unknown[]) {
    if (event === "request" && !admit(args[0] as IncomingMessage, args[1] as ServerResponse)) return true;
    return emit.call(this, event, ...args);
  } as typeof emit;
}
