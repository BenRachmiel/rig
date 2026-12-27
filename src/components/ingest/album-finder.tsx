"use client";

import { useState } from "react";
import { Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ingestApi } from "@/lib/ingest-api";
import { cn } from "@/lib/utils";
import type { EditionOption } from "@/lib/ingest/types";

interface Props {
  /** The folder, or the staged album. */
  id: string;
  label: string;
  disabled: boolean;
  onPick: (edition: string) => Promise<unknown>;
}

/** Finds the album of a folder by a search or a link, and stages the edition that is picked. */
export function AlbumFinder({ id, label, disabled, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [options, setOptions] = useState<EditionOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const find = async (wanted?: string) => {
    setBusy(true);
    setError(null);
    try {
      setOptions(await ingestApi.find(id, wanted));
    } catch (e) {
      setOptions(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const pick = async (edition: string) => {
    setBusy(true);
    await onPick(edition);
    setBusy(false);
    setOpen(false);
  };

  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="outline"
        size="xs"
        className="self-start"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          setOpen(!open);
          if (!open) void find(query.trim() || undefined);
        }}
      >
        <Search /> {label}
      </Button>
      {open && (
        <div className="flex flex-col gap-2 rounded-lg border p-3">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void find(query.trim() || undefined);
            }}
          >
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Artist - Album, or a MusicBrainz or Discogs link"
              aria-label="Search for an album"
            />
            <Button type="submit" size="sm" variant="secondary" disabled={busy || disabled}>Search</Button>
          </form>
          {busy && (
            <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3 animate-spin" /> One moment…
            </p>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {!busy && options && <EditionList options={options} disabled={disabled} onPick={pick} />}
        </div>
      )}
    </div>
  );
}

export function EditionList({ options, disabled, onPick }: { options: EditionOption[]; disabled: boolean; onPick: (id: string) => void }) {
  if (!options.length) return <p className="text-sm text-muted-foreground">MusicBrainz has nothing for this. Try other words, a link, or the files’ own tags.</p>;
  return (
    <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto">
      {options.map((o) => {
        const status = o.current ? "In use" : o.inLibrary ? "Already in the library" : null;
        return (
          <li key={o.id}>
            <button
              type="button"
              disabled={disabled || !!status || o.unplaced.length > 0}
              onClick={() => onPick(o.id)}
              className="flex w-full items-start gap-3 rounded-md px-2 py-1.5 text-left text-sm enabled:hover:bg-muted disabled:opacity-60"
            >
              <span className="min-w-0 flex-1 break-words">
                {o.artist} - {o.album}{o.year && ` (${o.year})`}
                <span className="block text-xs text-muted-foreground">{o.edition}</span>
              </span>
              <span className="shrink-0 text-right text-xs text-muted-foreground">
                <span className={cn(o.matched === o.total && "font-medium text-foreground")}>{o.matched} of {o.total} match</span>
                {o.missing > 0 && <span className="block">{o.missing} not in this rip</span>}
                {o.unplaced.length > 0 && <span className="block">No place for {o.unplaced.length}</span>}
                {status && <span className="block">{status}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
