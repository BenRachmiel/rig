"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, Loader2, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlbumFinder } from "./album-finder";
import { TrackLyricsNote } from "@/components/library/track-lyrics-note";
import { cn } from "@/lib/utils";
import type { AlbumEdits, CoverOption, StagedAlbum, StagedTrack, TrackTags } from "@/lib/ingest/types";
import { CoverPlaceholder } from "@/components/ui/cover-placeholder";

interface Props {
  album: StagedAlbum;
  disabled: boolean;
  onEdit: (edits: AlbumEdits) => void;
  onPick: (edition: string) => Promise<unknown>;
  onUseFiles: () => void;
  onUpload: (image: File) => void;
  onImport: () => void;
}

const duration = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

/** Everything importing this album would do, before it is done. */
export function AlbumReview({ album, disabled, onEdit, onPick, onUseFiles, onUpload, onImport }: Props) {
  const done = album.status === "imported";
  const locked = disabled || done;
  return (
    <article aria-label={album.album} className={cn("@container flex flex-col gap-4 py-4", done && "opacity-60")}>
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">{album.album}</h2>
          <p className="truncate text-sm text-muted-foreground">
            {album.artist} · {album.year || "no year"} · {album.tracks.length} tracks
          </p>
          <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
            {album.sources.join(" + ")} → <span className="text-foreground">{album.dest}/</span>
          </p>
        </div>
        {done ? (
          <Badge variant="secondary">
            <Check /> Imported
          </Badge>
        ) : (
          <Button size="sm" onClick={onImport} disabled={locked || album.problems.length > 0}>
            {album.status === "importing" && <Loader2 className="animate-spin" />}
            Approve
          </Button>
        )}
      </header>

      {album.error && <p role="alert" className="text-sm text-destructive">Not imported: {album.error}</p>}
      <Notes items={album.problems} className="text-destructive" />
      <Notes items={album.warnings} className="text-foreground" />
      {!done && album.changes.length > 0 && (
        <div className="rounded-lg bg-muted px-3 py-2 text-sm">
          <p className="text-xs font-medium text-muted-foreground">Just changed</p>
          <Notes items={album.changes} />
        </div>
      )}

      {!done && (
        <>
          <div className="flex flex-wrap items-start gap-2">
            <AlbumFinder id={album.id} label="Change album or edition" disabled={locked} onPick={onPick} />
            {album.releaseGroup && (
              <Button variant="outline" size="xs" disabled={locked} onClick={onUseFiles}>
                Use the files’ tags
              </Button>
            )}
          </div>
          <CoverPicker album={album} disabled={locked} onPick={(cover) => onEdit({ cover })} onUpload={onUpload} />
          <div className="grid grid-cols-2 gap-2 @lg:grid-cols-4">
            {(["artist", "album", "year", "genre"] as const).map((name) => (
              <div key={name} className="flex flex-col items-start gap-1 text-xs text-muted-foreground">
                <label className="flex w-full flex-col gap-1 capitalize">
                  {name}
                  <EditField value={album[name]} disabled={locked} onSave={(value) => onEdit({ [name]: value })} />
                </label>
                <UseOld value={sharedTag(album.tracks, name)} now={album[name]} disabled={locked} onUse={(value) => onEdit({ [name]: value })} />
              </div>
            ))}
          </div>
          <Tracks album={album} disabled={locked} onEdit={onEdit} />
          {album.deletes.length > 0 && (
            <p className="break-words text-xs text-muted-foreground">
              Also deleted from the inbox: {album.deletes.join(", ")}
            </p>
          )}
        </>
      )}
    </article>
  );
}

function Notes({ items, className }: { items: string[]; className?: string }) {
  if (!items.length) return null;
  return (
    <ul className={cn("flex flex-col gap-0.5 text-sm", className)}>
      {items.map((item) => (
        <li key={item} className="break-words">{item}</li>
      ))}
    </ul>
  );
}

/** Saves when left or on Enter; Escape puts the old value back. */
function EditField({ value, label, disabled, onSave }: { value: string; label?: string; disabled: boolean; onSave: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Input
      value={draft ?? value}
      aria-label={label}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null && draft.trim() !== value) onSave(draft.trim());
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setDraft(null);
      }}
      className="h-7 text-foreground"
    />
  );
}

/** What a tag says on every track now, if they agree. */
function sharedTag(tracks: StagedTrack[], key: "artist" | "album" | "year" | "genre"): string | null {
  const values = new Set(tracks.map((t) => show(t.before[key])));
  return values.size === 1 ? [...values][0] : null;
}

/** Offers what the files say, where MusicBrainz says something else. */
function UseOld({ value, now, disabled, onUse }: { value: string | null; now: string; disabled: boolean; onUse: (value: string) => void }) {
  if (!value || value === now) return null;
  return (
    <button
      type="button"
      disabled={disabled}
      title="Use what the files say"
      onClick={() => onUse(value)}
      className="max-w-full break-words text-left text-xs text-muted-foreground underline decoration-dotted underline-offset-2 enabled:hover:text-foreground"
    >
      Use “{value}”
    </button>
  );
}

function CoverPicker({ album, disabled, onPick, onUpload }: {
  album: StagedAlbum;
  disabled: boolean;
  onPick: (key: string) => void;
  onUpload: (image: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div role="radiogroup" aria-label="Cover" className="flex gap-3 overflow-x-auto p-1">
      {album.covers.map((option) => (
        <button
          key={option.key}
          type="button"
          role="radio"
          aria-checked={option.key === album.cover}
          disabled={disabled}
          title={option.label}
          onClick={() => option.key !== album.cover && onPick(option.key)}
          className={cn(
            "flex w-28 shrink-0 flex-col gap-1 rounded-lg p-1 text-left text-xs text-muted-foreground",
            option.key === album.cover ? "text-foreground ring-2 ring-primary" : "hover:bg-muted",
          )}
        >
          <CoverImage option={option} />
          <span className="line-clamp-2 break-words">{option.label}</span>
        </button>
      ))}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const [image] = e.target.files ?? [];
          if (image) onUpload(image);
          // So that the same file can be chosen again
          e.target.value = "";
        }}
      />
      <Button variant="outline" size="sm" className="self-center" disabled={disabled} onClick={() => input.current?.click()}>
        <Upload /> Upload
      </Button>
    </div>
  );
}

function CoverImage({ option }: { option: CoverOption }) {
  const [size, setSize] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  if (!option.url || failed) {
    return (
      <span className="relative block aspect-square w-full rounded-md bg-muted">
        <CoverPlaceholder aria-hidden={false} aria-label={failed ? "Not available" : "No picture"} />
      </span>
    );
  }
  return (
    <span className="relative block">
      <img
        src={option.url}
        alt=""
        loading="lazy"
        onLoad={(e) => setSize(`${e.currentTarget.naturalWidth}×${e.currentTarget.naturalHeight}`)}
        onError={() => setFailed(true)}
        className="aspect-square w-full rounded-md bg-muted object-contain"
      />
      {/* The archive only sends a preview, so its size would mislead */}
      {size && option.key !== "archive" && (
        <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[10px] text-white">{size}</span>
      )}
    </span>
  );
}

const TAG_ROWS: [keyof TrackTags, string][] = [
  ["title", "Title"], ["artist", "Artist"], ["albumArtist", "Album artist"], ["album", "Album"],
  ["year", "Year"], ["genre", "Genre"], ["track", "Track"], ["disc", "Disc"],
];

const show = (value: string | number | null) => String(value ?? "");
const isChanged = (key: keyof TrackTags, { before, after }: StagedTrack) => show(before[key]) !== show(after[key]);

/** The tags that go from one same value to another on every track, so they need saying only once. */
export function sharedChanges(tracks: StagedTrack[]): (keyof TrackTags)[] {
  const [first, ...rest] = tracks;
  if (!rest.length) return [];
  return TAG_ROWS.map(([key]) => key).filter(
    (key) =>
      isChanged(key, first) &&
      rest.every((t) => show(t.before[key]) === show(first.before[key]) && show(t.after[key]) === show(first.after[key])),
  );
}

function TagList({ track, keys }: { track: StagedTrack; keys: (keyof TrackTags)[] }) {
  return (
    <dl className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] content-start gap-x-3 text-xs">
      {TAG_ROWS.filter(([key]) => keys.includes(key)).map(([key, name]) => (
        <div key={key} className="contents">
          <dt className="text-muted-foreground">{name}</dt>
          <dd className="break-words">
            {isChanged(key, track) && (
              <>
                <del className="text-muted-foreground">{track.before[key] ?? "none"}</del>{" → "}
              </>
            )}
            {track.after[key] ?? "none"}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Tracks({ album, disabled, onEdit }: Pick<Props, "album" | "disabled" | "onEdit">) {
  const [all, setAll] = useState(false);
  const shared = sharedChanges(album.tracks);
  const keysFor = (track: StagedTrack) =>
    TAG_ROWS.map(([key]) => key).filter((key) => all || (isChanged(key, track) && !shared.includes(key)));
  const retitled = album.tracks.filter((t) => t.before.title && t.before.title !== t.after.title);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1">
        <h3 className="mr-auto text-sm font-medium">Files and tags</h3>
        {retitled.length > 1 && (
          <Button
            variant="ghost"
            size="xs"
            disabled={disabled}
            onClick={() => onEdit({ titles: Object.fromEntries(retitled.map((t) => [t.id, t.before.title!])) })}
          >
            Use the files’ titles
          </Button>
        )}
        <Button variant="ghost" size="xs" aria-pressed={all} onClick={() => setAll(!all)}>
          {all ? "Only what changes" : "Show every tag"}
        </Button>
      </div>
      {!all && shared.length > 0 && (
        <div className="flex flex-col gap-1 rounded-lg bg-muted px-3 py-2">
          <p className="text-xs font-medium text-muted-foreground">On every track</p>
          <TagList track={album.tracks[0]} keys={shared} />
        </div>
      )}
      <ol className="flex flex-col divide-y">
        {album.tracks.map((track, i) => (
          <li key={track.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 py-2 @2xl:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)]">
            <div className="row-span-2 flex flex-col @2xl:row-span-1">
              {([["up", ArrowUp, album.tracks[i - 1]], ["down", ArrowDown, album.tracks[i + 1]]] as const).map(([way, Arrow, other]) => (
                <Button
                  key={way}
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Move ${track.to} ${way}`}
                  title={`Move ${way}`}
                  disabled={disabled || !other}
                  onClick={() => onEdit({ swap: [track.id, other.id] })}
                >
                  <Arrow />
                </Button>
              ))}
            </div>
            <div className="min-w-0">
              <EditField
                value={track.after.title ?? ""}
                label={"Title of " + track.to}
                disabled={disabled}
                onSave={(title) => onEdit({ titles: { [track.id]: title } })}
              />
              <UseOld
                value={track.before.title}
                now={track.after.title ?? ""}
                disabled={disabled}
                onUse={(title) => onEdit({ titles: { [track.id]: title } })}
              />
              <p className="mt-1 break-words font-mono text-xs text-muted-foreground">
                {track.from.split("/").pop()} → <span className="text-foreground">{track.to}</span>
              </p>
              <p className="text-xs tabular-nums text-muted-foreground">
                {duration(track.sec)}
                {track.expectedSec > 0 && <> · MusicBrainz {duration(track.expectedSec)}</>}
              </p>
              <TrackLyricsNote lyrics={track.lyrics} />
            </div>
            <TagList track={track} keys={keysFor(track)} />
          </li>
        ))}
      </ol>
    </div>
  );
}
