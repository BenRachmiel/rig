import { entryExists } from "@/lib/library-api";
import { artistFolder } from "@/lib/folder-name";

/** The folder for an artist given either its folder name or its tag. */
export async function artistFolderFor(name: string): Promise<string> {
  // A slash is never part of one folder's name
  if (!name.includes("/") && (await entryExists(name))) return name;
  return artistFolder(name);
}
