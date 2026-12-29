/** Whether a key press is meant for the page, not the browser, a field, a dialog, a menu or a focused button. */
export function isPageShortcut(e: KeyboardEvent): boolean {
  if (e.altKey || e.ctrlKey || e.metaKey) return false;
  if (!(e.target instanceof HTMLElement)) return true;
  if (e.target.isContentEditable || e.target.closest("input, textarea, [role=dialog], [role=menu]")) return false;
  return !(e.key === " " && e.target.closest("button"));
}
