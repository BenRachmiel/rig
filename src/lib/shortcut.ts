/** Whether a key press belongs to a field, a dialog or a menu. */
export const isTaken = ({ target }: KeyboardEvent) =>
  target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, [role=dialog], [role=menu]") !== null);

export const isMac = () => /Mac/.test(navigator.platform);

/** Ctrl K, or Cmd K on a Mac, where Ctrl K deletes the rest of a line. */
export const isSearchKey = (e: KeyboardEvent) =>
  e.key.toLowerCase() === "k" && !e.altKey && !e.shiftKey && (isMac() ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey);

/** Whether a key press is meant for the page, not the browser, a field, a dialog, a menu or a focused button. */
export function isPageShortcut(e: KeyboardEvent): boolean {
  if (e.altKey || e.ctrlKey || e.metaKey || isTaken(e)) return false;
  return !(e.key === " " && e.target instanceof HTMLElement && e.target.closest("button"));
}
