"use client";

import { useEffect, useState, useCallback } from "react";
import { use, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useIsAdmin } from "@/hooks/use-me";
import * as libraryApi from "@/lib/library-api";
import { reportError } from "@/lib/report-error";
import { artistFolder } from "@/lib/folder-name";
import { artistChanges, type TaggedFile } from "@/lib/rename-artist";
import { compareTracks } from "@/lib/album-order";
import { browseTracks } from "@/lib/browse-tracks";
import { editTags, isValidEdit } from "@/lib/track-edits";
import { AlbumHero } from "@/components/library/album-hero";
import { AlbumBulkEditPanel } from "@/components/library/album-bulk-edit";
import { TrackList } from "@/components/library/track-list";
import { libraryHref } from "@/lib/album-path";
import { About } from "@/components/library/about";
import { AlbumNeighbours } from "@/components/library/album-neighbours";
import { AlbumShelf } from "@/components/library/album-shelf";
import { LoadFailed } from "@/components/library/load-failed";
import { Credits } from "@/components/library/credits";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { useLoaded } from "@/hooks/use-loaded";
import { useArtistAlbums, useTracks } from "@/hooks/use-tracks";
import { formatListenTime } from "@/lib/listening-format";
import { mentionsOf } from "@/lib/mentions";
import { loadPlays, placeOf, summarise } from "@/lib/my-plays";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { LibraryEntry, TagData } from "@/types/api";

export interface TrackWithTags {
  entry: LibraryEntry;
  tags: TagData | null;
  edits: Record<string, string | number | null>;
  dirty: boolean;
}

function describeRename(
  from: string,
  { folder, total, changes }: { folder: string; total: number; changes: Map<string, unknown> },
) {
  const tags = `Tags change on ${changes.size} of ${total} track${total !== 1 ? "s" : ""}; other artists are left as they are.`;
  return folder === from
    ? `${tags} No files move. Continue?`
    : `${tags} The whole album folder moves from "${from}" to "${folder}". Continue?`;
}

export default function AlbumPage({
  params,
}: {
  params: Promise<{ artist: string; album: string }>;
}) {
  const { artist, album } = use(params);
  const router = useRouter();
  const admin = useIsAdmin();
  const artistName = decodeURIComponent(artist);
  const albumName = decodeURIComponent(album);
  const basePath = `${artistName}/${albumName}`;

  // The artist's albums, for what is around this one. Extras: without them the album still shows
  const artistAlbums = useArtistAlbums(artistName);
  const others = artistAlbums.filter((a) => a.name !== albumName);
  const songs = useTracks(useMemo(() => artistAlbums.filter((a) => a.name === albumName), [artistAlbums, albumName]));
  const counts = useLoaded(loadPlays).data;
  const session = useReverbSession();
  const listened = counts && summarise(songs, counts);
  const plays = new Map(songs.map((t) => [placeOf(t.song.disc, t.song.track, t.song.title), counts?.get(t.song.id) ?? 0]));
  const [renewed, setRenewed] = useState(0);
  const onRenewed = useCallback(() => setRenewed((n) => n + 1), []);
  const mentions = mentionsOf(others.flatMap((a) => a.indexed ?? []), songs, session);

  const [tracks, setTracks] = useState<TrackWithTags[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<Set<string>>(new Set());
  const [initialGenre, setInitialGenre] = useState("");
  const [initialYear, setInitialYear] = useState("");

  // Editing state
  const [editing, setEditing] = useState(false);
  const [confirmingExitEdit, setConfirmingExitEdit] = useState(false);

  // Artist rename state
  const [renamingArtist, setRenamingArtist] = useState(false);
  const [newArtistName, setNewArtistName] = useState(artistName);
  const [changingArtist, setChangingArtist] = useState(false);
  // Worked out before asking, so the dialog can say what will change
  const [renamePlan, setRenamePlan] = useState<{
    folder: string;
    total: number;
    changes: ReturnType<typeof artistChanges>;
  } | null>(null);

  const [failed, setFailed] = useState(false);
  const loadTracks = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const { entries } = await libraryApi.browse(basePath);
      const files = entries.filter((e) => e.type === "file");

      const loaded = await Promise.all(
        files.map(async (entry) => {
          try {
            const tags = await libraryApi.readTags(entry.path);
            return { entry, tags, edits: {}, dirty: false };
          } catch {
            return { entry, tags: null, edits: {}, dirty: false };
          }
        })
      );

      loaded.sort((a, b) =>
        compareTracks({ tags: a.tags, path: a.entry.path }, { tags: b.tags, path: b.entry.path }),
      );
      setTracks(loaded);

      const firstTags = loaded.find((t) => t.tags)?.tags;
      if (firstTags) {
        setInitialGenre(firstTags.genre ?? "");
        setInitialYear(firstTags.year != null ? String(firstTags.year) : "");
      }
    } catch (e) {
      setFailed(true);
      reportError("Could not load the album")(e);
    } finally {
      setLoading(false);
    }
  }, [basePath]);

  useEffect(() => {
    loadTracks();
  }, [loadTracks]);

  const updateField = (idx: number, field: string, value: string | number | null) => {
    setTracks((prev) =>
      prev.map((t, i) =>
        i === idx
          ? { ...t, edits: { ...t.edits, [field]: value }, dirty: true }
          : t
      )
    );
  };

  // An empty box means "leave as is", not "clear on every track"
  const applyToAllTracks = (genre: string, year: string) => {
    const fill = { ...(genre && { genre }), ...(year && { year }) };
    if (Object.keys(fill).length === 0) return;
    setTracks((prev) =>
      prev.map((t) => ({ ...t, edits: { ...t.edits, ...fill }, dirty: true }))
    );
    toast.success("Applied to all tracks");
  };

  const saveTrack = async (idx: number) => {
    const track = tracks[idx];
    if (!track.dirty || !isValidEdit(track.edits)) return;

    const path = track.entry.path;
    setSaving((prev) => new Set(prev).add(path));

    try {
      await libraryApi.writeTags(path, editTags(track.edits));
      toast.success(`Saved: ${track.entry.name}`);
      const tags = await libraryApi.readTags(path);
      setTracks((prev) =>
        prev.map((t) => {
          if (t.entry.path !== path) return t;
          // What was typed during the save is still to be saved
          const edits = Object.fromEntries(Object.entries(t.edits).filter(([k, v]) => v !== track.edits[k]));
          return { ...t, tags, edits, dirty: Object.keys(edits).length > 0 };
        })
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving((prev) => {
        const next = new Set(prev);
        next.delete(path);
        return next;
      });
    }
  };

  const saveAll = async () => {
    const dirtyIndices = tracks
      .map((t, i) => (t.dirty ? i : -1))
      .filter((i) => i >= 0);
    for (const idx of dirtyIndices) {
      await saveTrack(idx);
    }
  };

  const dirtyCount = tracks.filter((t) => t.dirty).length;
  const editsValid = tracks.every((t) => isValidEdit(t.edits));

  const toggleEdit = () => {
    if (editing && dirtyCount > 0) {
      setConfirmingExitEdit(true);
      return;
    }
    setEditing(!editing);
  };

  const discardAndExitEdit = () => {
    setTracks((prev) =>
      prev.map((t) => ({ ...t, edits: {}, dirty: false }))
    );
    setEditing(false);
    setConfirmingExitEdit(false);
  };

  // Artist rename
  /** The album is read again after a rename, which would drop them. */
  const hasUnsavedEdits = () => {
    if (dirtyCount > 0) toast.error("Save or discard your edits first");
    return dirtyCount > 0;
  };

  const startRename = () => {
    setRenamingArtist(true);
    setNewArtistName(artistName);
  };

  const requestChangeArtist = async () => {
    const trimmed = newArtistName.trim();
    if (!trimmed || trimmed === artistName) {
      setRenamingArtist(false);
      setNewArtistName(artistName);
      return;
    }
    if (hasUnsavedEdits()) return;
    setChangingArtist(true);
    try {
      const folder = artistFolder(trimmed);
      // Subfolders move with the album, so their tracks are retagged too
      const files: TaggedFile[] = await Promise.all(
        (await browseTracks(basePath)).map(async (path) => ({ path, tags: await libraryApi.readTags(path) })),
      );
      setRenamePlan({ folder, total: files.length, changes: artistChanges(files, artistName, trimmed) });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to read the album");
    } finally {
      setChangingArtist(false);
    }
  };

  const changeArtist = async () => {
    if (!renamePlan || hasUnsavedEdits()) return;
    const trimmed = newArtistName.trim();
    const { folder, changes } = renamePlan;
    setChangingArtist(true);
    try {
      const target = `${folder}/${albumName}`;
      await libraryApi.retagAndMove(
        [{ from: basePath, to: target, files: [...changes.keys()] }],
        (file) => changes.get(file)!,
      );
      if (target === basePath) {
        // Same folder, so the route does not change: reload in place
        toast.success(`Retagged album as "${trimmed}"`);
        setRenamingArtist(false);
        setChangingArtist(false);
        await loadTracks();
        return;
      }
      toast.success(`Moved album to "${trimmed}"`);
      router.replace(libraryHref(folder, albumName));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to change artist");
      setChangingArtist(false);
    }
  };

  return (
    // The outer box lets the cover's wash span the window, which is wider than the page column
    <div className="relative isolate">
    <div className="page flex flex-col gap-8">
      <AlbumHero
        basePath={basePath}
        tracks={tracks}
        artistName={artistName}
        albumName={albumName}
        editing={editing}
        onToggleEdit={toggleEdit}
        dirtyCount={dirtyCount}
        saveDisabled={!editsValid || saving.size > 0}
        onSaveAll={saveAll}
        initialGenre={initialGenre}
        initialYear={initialYear}
        onStartRename={startRename}
        canEdit={admin}
        nav={!editing && <AlbumNeighbours albums={artistAlbums} current={albumName} />}
      />

      <div className="flex flex-col gap-8 lg:flex-row lg:items-start lg:gap-10">
      <div className="flex flex-1 min-w-0 flex-col gap-4">

      {renamingArtist && (
        <div className="flex items-center gap-2">
          <Input
            value={newArtistName}
            onChange={(e) => setNewArtistName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") requestChangeArtist();
              if (e.key === "Escape") {
                setRenamingArtist(false);
                setNewArtistName(artistName);
              }
            }}
            className="h-8 text-sm max-w-xs"
            placeholder="New artist name"
            aria-label="New artist name"
            autoFocus
            disabled={changingArtist}
          />
          {changingArtist ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          ) : (
            <>
              <Button size="sm" onClick={requestChangeArtist}>
                Rename
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setRenamingArtist(false);
                  setNewArtistName(artistName);
                }}
              >
                Cancel
              </Button>
            </>
          )}
        </div>
      )}

      {editing && (
        <AlbumBulkEditPanel
          artistName={artistName}
          albumName={albumName}
          initialGenre={initialGenre}
          initialYear={initialYear}
          onApplyToAll={applyToAllTracks}
        />
      )}

      {loading ? (
        <div className="border-y divide-y">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-2.5">
              <Skeleton className="h-4 w-8" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-4" />
            </div>
          ))}
        </div>
      ) : failed && tracks.length === 0 ? (
        <LoadFailed what="the tracks" onRetry={loadTracks} />
      ) : tracks.length === 0 ? (
        <div className="rounded-lg border p-8 text-center text-muted-foreground">
          No audio files found
        </div>
      ) : (
        <TrackList
          tracks={tracks}
          artistName={artistName}
          albumName={albumName}
          editing={editing}
          saving={saving}
          plays={plays}
          onUpdateField={updateField}
          onSaveTrack={saveTrack}
        />
      )}

      {!editing && <About key={basePath} artist={artistName} album={albumName} mentions={mentions} onRenewed={onRenewed} />}
      </div>
      {!editing && (
        <aside className="flex flex-col gap-6 empty:hidden lg:w-72 lg:shrink-0">
          {!!listened?.plays && (
            <section className="flex gap-6 rounded-xl border p-5" aria-label="Your plays">
              <p className="text-xs text-muted-foreground"><span className="block text-2xl font-bold text-foreground">{listened.plays}</span>track plays</p>
              <p className="text-xs text-muted-foreground"><span className="block text-2xl font-bold text-foreground">{formatListenTime(listened.seconds)}</span>listened</p>
            </section>
          )}
          <Credits key={basePath} artist={artistName} album={albumName} renewed={renewed} />
        </aside>
      )}
      </div>

      {!editing && others.length > 0 && <AlbumShelf title={`More by ${artistName}`} albums={others} />}

      <ConfirmDialog
        open={renamePlan !== null}
        onOpenChange={(open) => !open && setRenamePlan(null)}
        title="Rename artist"
        description={renamePlan ? describeRename(artistName, renamePlan) : ""}
        confirmLabel="Rename"
        variant="default"
        onConfirm={changeArtist}
      />

      <ConfirmDialog
        open={confirmingExitEdit}
        onOpenChange={setConfirmingExitEdit}
        title="Discard changes?"
        description={`You have ${dirtyCount} unsaved change${dirtyCount !== 1 ? "s" : ""}. Exiting edit mode will discard them.`}
        confirmLabel="Discard"
        variant="destructive"
        onConfirm={discardAndExitEdit}
      />
    </div>
    </div>
  );
}
