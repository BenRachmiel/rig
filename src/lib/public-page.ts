/**
 * The public page, as a string of HTML with no script. It is served from the same origin as the
 * signed-in app, and titles come from downloaded files: everything that goes in is escaped.
 */
import { formatListenTime } from "@/lib/listening-format";
import { PUBLIC_LISTS, PUBLIC_RANGES, type PublicRangeKey, type Snapshot } from "@/types/public-stats";

export type Theme = "light" | "dark";

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => ENTITIES[c]);

const LIGHT = "color-scheme:light;--bg:#fff;--fg:#0a0a0a;--muted:#737373;--line:#e5e5e5";
const DARK = "color-scheme:dark;--bg:#000;--fg:#fafafa;--muted:#a1a1a1;--line:#262626";

const palette = (theme?: Theme) =>
  theme
    ? `:root{${theme === "dark" ? DARK : LIGHT}}`
    : `:root{${LIGHT}}@media(prefers-color-scheme:dark){:root{${DARK}}}`;

const CSS = `*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--fg);font:14px/1.4 system-ui,sans-serif;padding:20px 16px}
main{max-width:34rem;margin:0 auto}
h1{font-size:20px;overflow-wrap:anywhere}
h2{font-size:12px;font-weight:500;color:var(--muted);margin:24px 0 4px}
.muted{color:var(--muted);font-size:12px}
nav{display:flex;gap:16px;margin:16px 0;border-bottom:1px solid var(--line)}
nav a{color:var(--muted);text-decoration:none;padding:6px 0;border-bottom:2px solid transparent}
nav a[aria-current]{color:var(--fg);border-color:var(--fg)}
dl{display:grid;grid-template-columns:1fr 1fr;gap:8px}
dl div{border:1px solid var(--line);border-radius:10px;padding:10px 12px}
dt{font-size:12px;color:var(--muted)}
dd{font-size:24px;font-weight:600;font-variant-numeric:tabular-nums}
ol{list-style:none;counter-reset:rank}
li{counter-increment:rank;display:flex;gap:10px;align-items:baseline;padding:6px 0;border-bottom:1px solid var(--line)}
li::before{content:counter(rank);color:var(--muted);min-width:1.5em;font-variant-numeric:tabular-nums}
li span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
li small{display:block;color:var(--muted);overflow:hidden;text-overflow:ellipsis}
li b{font-weight:400;color:var(--muted);font-variant-numeric:tabular-nums}`;

const document = (title: string, theme: Theme | undefined, body: string) =>
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>${palette(theme)}${CSS}</style>
</head>
<body><main>${body}</main></body>
</html>
`;

export const missingPage = (theme?: Theme) =>
  document("Not found", theme, `<h1>Nothing here</h1><p class="muted">This page does not exist, or is no longer shared.</p>`);

interface Row {
  name: string;
  artist?: string;
  plays: number;
}

const item = ({ name, artist, plays }: Row) => {
  const by = artist === undefined ? "" : `<small>${escapeHtml(artist)}</small>`;
  return `<li><span title="${escapeHtml(name)}">${escapeHtml(name)}${by}</span><b>${plays.toLocaleString("en-US")}</b></li>`;
};

const longDate = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function publicPage(
  { name, asOf, snapshot }: { name: string; asOf: string; snapshot: Snapshot },
  range: PublicRangeKey,
  theme?: Theme,
): string {
  const shown = snapshot[range];
  const links = PUBLIC_RANGES.map(({ value, label }) => {
    const href = `?range=${value}${theme ? `&amp;theme=${theme}` : ""}`;
    return `<a href="${href}"${value === range ? ' aria-current="page"' : ""}>${label}</a>`;
  }).join("");
  const lists = PUBLIC_LISTS.map(({ key, title }) => {
    const rows: Row[] = shown[key];
    return rows.length ? `<h2>${title}</h2><ol>${rows.map(item).join("")}</ol>` : "";
  }).join("");
  const totals = `<dl><div><dt>Plays</dt><dd>${shown.plays.toLocaleString("en-US")}</dd></div><div><dt>Time listened</dt><dd>${escapeHtml(formatListenTime(shown.seconds))}</dd></div></dl>`;
  const body = shown.plays ? totals + lists : `<p class="muted">No plays in this range.</p>`;
  return document(
    `${escapeHtml(name)} · Listening`,
    theme,
    `<h1>${escapeHtml(name)}</h1><p class="muted">Listening, as of ${escapeHtml(longDate(asOf))}</p><nav>${links}</nav>${body}`,
  );
}
