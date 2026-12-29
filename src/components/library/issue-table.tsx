"use client";

import { useState } from "react";
import Link from "next/link";
import { Save, Loader2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import * as libraryApi from "@/lib/library-api";
import { AlbumLink } from "@/components/library/album-link";
import { artistMenu, SongContextMenu, songsOf } from "@/components/library/song-menu";
import { songAt } from "@/components/library/text-hits";
import { albumHref, libraryHref } from "@/lib/album-path";
import { artistPath } from "@/lib/folder-name";
import { isValidYear } from "@/lib/validate";
import { albumKey } from "@/components/library/issue-wizard";
import type { SongIssue, AlbumIssue } from "@/types/api";

type IssueType = string;

/** On a phone each row wraps into a block, so that no column is off screen. */
const STACKED = "max-md:block [&_thead]:max-md:hidden [&_tbody]:max-md:block [&_tr]:max-md:flex [&_tr]:max-md:flex-wrap [&_tr]:max-md:items-center [&_tr]:max-md:py-2 [&_td]:max-md:whitespace-normal [&_td]:max-md:py-1 [&_td:first-child]:max-md:basis-full [&_td[data-label]]:before:max-md:content-[attr(data-label)] [&_td[data-label]]:before:max-md:mr-1.5 [&_td[data-label]]:before:max-md:text-xs [&_td[data-label]]:before:max-md:text-muted-foreground";

function isSongIssue(type: IssueType): boolean {
  return type.startsWith("songs_");
}

interface Props {
  type: IssueType;
  items: SongIssue[] | AlbumIssue[];
  total: number;
  onLoadMore: () => void;
  onSaved: () => void;
  /** Opens the wizard, at one album if its key is given. */
  onFixAll?: (startAt?: string) => void;
}

export function IssueTable({ type, items, total, onLoadMore, onSaved, onFixAll }: Props) {
  if (isSongIssue(type)) {
    return (
      <SongIssueTable
        type={type}
        items={items as SongIssue[]}
        total={total}
        onLoadMore={onLoadMore}
        onSaved={onSaved}
        onFixAll={onFixAll}
      />
    );
  }
  return (
    <AlbumIssueTable
      items={items as AlbumIssue[]}
      total={total}
      onLoadMore={onLoadMore}
      onFixAll={onFixAll}
    />
  );
}

function SongIssueTable({
  type,
  items,
  total,
  onLoadMore,
  onSaved,
  onFixAll,
}: {
  type: IssueType;
  items: SongIssue[];
  total: number;
  onLoadMore: () => void;
  onSaved: () => void;
  /** Opens the wizard, at one album if its key is given. */
  onFixAll?: (startAt?: string) => void;
}) {
  const isArtistType = type === "songs_unknown_artist";
  // Keyed by path, so a refetch cannot move an edit onto another song
  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({});
  const [saving, setSaving] = useState<Set<string>>(new Set());

  const setEdit = (path: string, field: string, value: string) => {
    setEdits((prev) => ({
      ...prev,
      [path]: { ...prev[path], [field]: value },
    }));
  };

  const isDirty = (song: SongIssue) => {
    const e = edits[song.path];
    if (!e) return false;
    return Object.entries(e).some(([k, v]) => {
      const orig = String(song[k as keyof SongIssue] ?? "");
      return v !== orig;
    });
  };

  const yearInvalid = (song: SongIssue) => !isValidYear(edits[song.path]?.year ?? "");

  const saveSong = async (song: SongIssue) => {
    const e = edits[song.path];
    if (!e || yearInvalid(song)) return;

    const tags: Record<string, string | number | null> = {};
    for (const [k, v] of Object.entries(e)) {
      if (k === "year") {
        tags[k] = v ? parseInt(v, 10) : null;
      } else {
        tags[k] = v || null;
      }
    }

    setSaving((prev) => new Set(prev).add(song.path));
    try {
      // For artist changes, also move the file
      let target = song.path;
      if (tags.artist && typeof tags.artist === "string" && tags.artist !== song.artist) {
        target = artistPath(song.path, tags.artist);
      }
      await libraryApi.retagAndMove([{ from: song.path, to: target, files: [song.path] }], tags);

      toast.success(`Saved tags for "${song.title}"`);
      setEdits((prev) => {
        const next = { ...prev };
        delete next[song.path];
        return next;
      });
      onSaved();
    } catch (err) {
      toast.error(`Failed to save: ${err}`);
    } finally {
      setSaving((prev) => {
        const next = new Set(prev);
        next.delete(song.path);
        return next;
      });
    }
  };

  const dirty = items.filter(isDirty);
  const dirtyCount = dirty.length;

  const saveAll = async () => {
    for (const song of dirty) await saveSong(song);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          Showing {items.length} of {total}
        </p>
        <div className="flex items-center gap-2">
          {dirtyCount > 0 && (
            <Button size="sm" onClick={saveAll}>
              <Save className="h-3.5 w-3.5 mr-1.5" />
              Save all ({dirtyCount})
            </Button>
          )}
          {onFixAll && (
            <Button size="sm" variant="outline" onClick={() => onFixAll()}>
              <Wand2 className="h-3.5 w-3.5 mr-1.5" />
              Fix all
            </Button>
          )}
        </div>
      </div>
      <Table className={STACKED}>
        <TableHeader>
          <TableRow>
            <TableHead>Title</TableHead>
            <TableHead>Artist</TableHead>
            <TableHead>Album</TableHead>
            <TableHead>Genre</TableHead>
            <TableHead className="w-20">Year</TableHead>
            <TableHead className="sticky right-0 w-16 bg-card" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((song) => {
            // From the path, since folder names need not match the tags
            const parts = song.path.split("/");
            const folder = parts.length > 1 ? parts[0] : song.artist;
            const songAlbumHref = albumHref(song.path) ?? libraryHref(folder);
            return (
            <TableRow key={song.path}>
              <TableCell className="font-medium">
                <SongContextMenu title={song.title} songs={songAt(song)}>
                  <Link href={songAlbumHref} className="hover:underline">
                    {song.title}
                  </Link>
                </SongContextMenu>
              </TableCell>
              <TableCell data-label="Artist">
                {isArtistType ? (
                  <Input
                    className="h-7 w-32"
                    aria-label={`Artist of ${song.title}`}
                    defaultValue={song.artist}
                    onChange={(e) => setEdit(song.path, "artist", e.target.value)}
                  />
                ) : (
                  <SongContextMenu {...artistMenu(folder)}>
                    <Link href={libraryHref(folder)} className="hover:underline">
                      {song.artist}
                    </Link>
                  </SongContextMenu>
                )}
              </TableCell>
              <TableCell data-label="Album">
                <SongContextMenu kind="album" title={song.album} songs={songsOf(folder, song.album)}>
                  <Link href={songAlbumHref} className="hover:underline">
                    {song.album}
                  </Link>
                </SongContextMenu>
              </TableCell>
              <TableCell data-label="Genre">
                <Input
                  className="h-7 w-32"
                  aria-label={`Genre of ${song.title}`}
                  defaultValue={song.genre}
                  onChange={(e) => setEdit(song.path, "genre", e.target.value)}
                />
              </TableCell>
              <TableCell data-label="Year">
                <Input
                  className="h-7 w-16"
                  inputMode="numeric"
                  aria-label={`Year of ${song.title}`}
                  aria-invalid={yearInvalid(song)}
                  defaultValue={song.year || ""}
                  onChange={(e) => setEdit(song.path, "year", e.target.value)}
                />
              </TableCell>
              <TableCell className="sticky right-0 bg-card max-md:ml-auto">
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  aria-label={`Save ${song.title}`}
                  disabled={!isDirty(song) || yearInvalid(song) || saving.has(song.path)}
                  onClick={() => saveSong(song)}
                >
                  {saving.has(song.path) ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                </Button>
              </TableCell>
            </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {items.length < total && (
        <Button variant="outline" size="sm" onClick={onLoadMore}>
          Load more
        </Button>
      )}
    </div>
  );
}

function AlbumIssueTable({
  items,
  total,
  onLoadMore,
  onFixAll,
}: {
  items: AlbumIssue[];
  total: number;
  onLoadMore: () => void;
  /** Opens the wizard, at one album if its key is given. */
  onFixAll?: (startAt?: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          Showing {items.length} of {total}
        </p>
        {onFixAll && (
          <Button size="sm" variant="outline" onClick={() => onFixAll()}>
            <Wand2 className="h-3.5 w-3.5 mr-1.5" />
            Fix all
          </Button>
        )}
      </div>
      <Table className={STACKED}>
        <TableHeader>
          <TableRow>
            <TableHead>Album</TableHead>
            <TableHead>Artist</TableHead>
            <TableHead className="w-20">Year</TableHead>
            <TableHead>Genre</TableHead>
            <TableHead className="w-16">Songs</TableHead>
            {onFixAll && <TableHead className="sticky right-0 w-16 bg-card" />}
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((album) => (
            <TableRow key={albumKey(album)}>
              <TableCell className="font-medium">
                <AlbumLink artist={album.artist} album={album.name} />
              </TableCell>
              <TableCell className="max-md:basis-full">
                <SongContextMenu {...artistMenu(album.artist)}>
                  <Link href={libraryHref(album.artist)} className="hover:underline">{album.artist}</Link>
                </SongContextMenu>
              </TableCell>
              <TableCell data-label="Year">{album.year || "—"}</TableCell>
              <TableCell data-label="Genre">{album.genre || "—"}</TableCell>
              <TableCell data-label="Songs">{album.song_count}</TableCell>
              {onFixAll && (
                <TableCell className="sticky right-0 bg-card max-md:ml-auto">
                  <Button size="xs" variant="ghost" aria-label={`Fix ${album.name}`} onClick={() => onFixAll(albumKey(album))}>
                    Fix
                  </Button>
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {items.length < total && (
        <Button variant="outline" size="sm" onClick={onLoadMore}>
          Load more
        </Button>
      )}
    </div>
  );
}
