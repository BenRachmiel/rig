const HOURS_ONLY_FROM = 100;

/** "45 min", "12h 30m", or just "111h" once the minutes stop mattering. */
export function formatListenTime(seconds: number): string {
  if (seconds <= 0) return "0 min";
  if (seconds < 60) return "<1 min";
  const totalMin = Math.round(seconds / 60);
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h >= HOURS_ONLY_FROM || m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatHour(hour: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12} ${hour < 12 ? "AM" : "PM"}`;
}

/** "12a", "6p": compact enough for chart axes. */
export function formatHourShort(hour: number): string {
  return formatHour(hour).replace(" AM", "a").replace(" PM", "p");
}

/** Buckets are calendar labels already in the viewer's timezone, so format them as UTC. */
export function formatBucket(bucket: string, kind: "day" | "month", long = false): string {
  const date = new Date(kind === "day" ? `${bucket}T00:00:00Z` : `${bucket}-01T00:00:00Z`);
  const fmt = (o: Intl.DateTimeFormatOptions) => date.toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
  if (kind === "day") return long ? fmt({ weekday: "short", month: "short", day: "numeric" }) : fmt({ month: "short", day: "numeric" });
  if (long) return fmt({ month: "long", year: "numeric" });
  // January carries the year, so a chart spanning several can be read
  return date.getUTCMonth() === 0 ? `${fmt({ month: "short" })} '${fmt({ year: "2-digit" })}` : fmt({ month: "short" });
}

export function peakHour(byHour: number[]): number | null {
  const max = Math.max(...byHour);
  return max > 0 ? byHour.indexOf(max) : null;
}

/** "Mar 4, 2026" from YYYY-MM-DD. */
export const longDate = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** A clock as preamp's parameters give it: `tz` is minutes east of UTC, and `zone`, an IANA name, wins. */
export interface Clock {
  tz?: string;
  zone?: string;
}

/** The date on that clock, YYYY-MM-DD. */
export function localDay({ tz, zone }: Clock, now = new Date()): string {
  if (zone) return new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(now);
  return new Date(now.getTime() + Number(tz ?? 0) * 60_000).toISOString().slice(0, 10);
}
