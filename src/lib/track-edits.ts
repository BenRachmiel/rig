import { isValidYear } from "@/lib/validate";

type Edits = Record<string, string | number | null>;

/** A year is kept as typed until saved, so a half-typed one is never written. */
export const isValidEdit = (edits: Edits) => !("year" in edits) || isValidYear(String(edits.year ?? ""));

/** The tags to send for a valid edit. An emptied year removes the frame. */
export function editTags(edits: Edits): Edits {
  if (!isValidEdit(edits)) throw new Error("Year needs four digits");
  if (!("year" in edits)) return edits;
  return { ...edits, year: edits.year ? Number(edits.year) : null };
}
