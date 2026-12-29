import { SongContextMenu, type Thing } from "@/components/library/song-menu";
import type { Row } from "@/lib/stats/query";

/** How many bars are drawn; the rest are only counted. */
const MOST = 25;

/** Ranked bars with their values printed, so no hover is needed to read them. */
export function BarList({ rows, format, thingOf }: {
  rows: Row[];
  format: (value: number) => string;
  /** What a row is, when it is something to play. */
  thingOf?: (row: Row) => Thing;
}) {
  const max = Math.max(...rows.map((r) => r.value), 0) || 1;
  return (
    <div>
      <ul className="flex flex-col gap-1">
        {rows.slice(0, MOST).map((row) => {
          const bar = (
            <li key={row.key} className="group flex items-center gap-3 text-sm">
              <span className="w-32 shrink-0 truncate sm:w-56" title={row.label}>{row.label}</span>
              <span className="h-5 min-w-0 flex-1">
                <span className="block h-full rounded-sm bg-foreground/60 group-hover:bg-foreground" style={{ width: `${(row.value / max) * 100}%` }} />
              </span>
              <span className="w-16 shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">{format(row.value)}</span>
            </li>
          );
          const thing = row.key && thingOf?.(row);
          return thing ? <SongContextMenu key={row.key} {...thing}>{bar}</SongContextMenu> : bar;
        })}
      </ul>
      {rows.length > MOST && <p className="mt-2 text-xs text-muted-foreground">and {(rows.length - MOST).toLocaleString()} more</p>}
    </div>
  );
}
