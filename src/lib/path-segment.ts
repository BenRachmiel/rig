/** Sanitise a metadata value for use as a single path segment (directory or filename). Safe in the browser. */
export function safePathSegment(name: string): string {
  return name.replace(/[/\0]/g, "_");
}
