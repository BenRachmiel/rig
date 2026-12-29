/** Everyone's public pages, for admins. */
import { route } from "@/lib/api-error";
import { db } from "@/lib/db";
import { listPages } from "@/lib/public-stats";

export const GET = route(() => Response.json({ pages: listPages(db()) }));
