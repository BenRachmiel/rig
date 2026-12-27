/** Browsing and deleting in the inbox, by hand. Server only. */
import fs from "node:fs/promises";
import path from "node:path";
import { ApiError, badRequest } from "@/lib/api-error";
import { BUSY_MARKER } from "./survey";
import type { InboxEntry } from "./types";

const notThere = (e: NodeJS.ErrnoException): never => {
  if (e.code === "ENOENT" || e.code === "ENOTDIR") throw new ApiError("No longer there", 404);
  throw e;
};

/** A path strictly inside the inbox, that no link leads out of. Hidden entries are not the owner's. */
async function inside(inbox: string, relative: string) {
  const full = path.resolve(inbox, relative);
  const clean = path.relative(inbox, full);
  if (!clean || clean.split(path.sep).some((part) => part.startsWith("."))) throw badRequest("Not something in the inbox");
  const [root, parent] = await Promise.all([fs.realpath(inbox), fs.realpath(path.dirname(full)).catch(notThere)]);
  if (parent !== root && !parent.startsWith(root + path.sep)) throw badRequest("Not something in the inbox");
  return { full, clean, stat: await fs.lstat(full).catch(notThere) };
}

/** One level of the inbox, folders first. `dir` is empty for the top. */
export async function listInbox(inbox: string, dir: string): Promise<InboxEntry[]> {
  let full = inbox;
  if (dir) {
    const found = await inside(inbox, dir);
    if (!found.stat.isDirectory()) throw badRequest("Not a folder");
    full = found.full;
  }
  const names = await fs.readdir(full).catch(notThere);
  const entries = await Promise.all(
    names.filter((name) => !name.startsWith(".")).map(async (name) => {
      const stat = await fs.lstat(path.join(/*turbopackIgnore: true*/ full, name));
      return { name, path: path.join(dir, name), dir: stat.isDirectory(), size: stat.size };
    }),
  );
  return entries.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name, "en", { numeric: true }));
}

/** Deletes a file, or a folder with all that is in it. Returns its path as the survey has it. */
export async function removeFromInbox(inbox: string, relative: string): Promise<string> {
  const { full, clean } = await inside(inbox, relative);
  if ((await fs.readdir(inbox)).includes(BUSY_MARKER)) {
    throw new ApiError(`${BUSY_MARKER} is in the inbox: another copy is running, so nothing was deleted`, 409);
  }
  await fs.rm(full, { recursive: true });
  return clean;
}
