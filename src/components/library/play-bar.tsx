/** How often a track was played, against the most played beside it. */
export function PlayBar({ plays, max }: { plays: number; max: number }) {
  const label = `${plays} play${plays !== 1 ? "s" : ""}`;
  return (
    <span className="block h-1 w-10 shrink-0 overflow-hidden rounded-full bg-muted sm:w-16" title={label} role="img" aria-label={label}>
      <span className="block h-full rounded-full bg-primary/60" style={{ width: `${(plays / max) * 100}%` }} />
    </span>
  );
}
