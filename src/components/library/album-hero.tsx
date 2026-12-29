"use client";

import { albumArtistOf } from "@/lib/album-order";
import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { ExternalLink, MoreHorizontal, Pencil, Save, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import * as libraryApi from "@/lib/library-api";
import { rymSearchUrl } from "@/lib/links";
import { reportError } from "@/lib/report-error";
import { cn, formatTime } from "@/lib/utils";
import { AlbumPlayButton } from "@/components/library/album-play-button";
import { SongMenuItems, songsOf } from "@/components/library/song-menu";
import type { TrackWithTags } from "@/app/library/[artist]/[album]/page";
import { CoverPlaceholder } from "@/components/ui/cover-placeholder";
import { Enlarge } from "@/components/ui/enlarge";
import { CoverWash } from "@/components/library/cover-wash";

const COVER = "w-24 h-24 md:w-32 md:h-32 rounded-md border shrink-0";
const COVER_LARGE = "w-28 h-28 md:w-56 md:h-56 shadow-2xl";

interface AlbumHeroProps {
  basePath: string;
  tracks: TrackWithTags[];
  artistName: string;
  albumName: string;
  editing: boolean;
  onToggleEdit: () => void;
  dirtyCount: number;
  saveDisabled: boolean;
  onSaveAll: () => void;
  initialGenre: string;
  initialYear: string;
  onStartRename: () => void;
  /** Cover upload, renaming and tag editing are for admins. */
  canEdit: boolean;
  /** Shown across from the title. */
  nav?: React.ReactNode;
}

export function AlbumHero({
  basePath,
  tracks,
  artistName,
  albumName,
  editing,
  onToggleEdit,
  dirtyCount,
  saveDisabled,
  onSaveAll,
  initialGenre,
  initialYear,
  onStartRename,
  canEdit,
  nav,
}: AlbumHeroProps) {
  const [coverSrc, setCoverSrc] = useState<string | null>(null);
  const [coverKey, setCoverKey] = useState(0);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // A string, so that typing in a tag field does not check the cover again
  const embeddedPath = tracks[0]?.tags?.hasCover ? tracks[0].entry.path : null;
  const tags = tracks.find((t) => t.tags)?.tags;

  useEffect(() => {
    let current = true;
    const dirUrl = libraryApi.coverDirUrl(basePath);
    fetch(dirUrl, { method: "HEAD" }).then(
      (r) => {
        if (!current) return;
        if (r.ok) setCoverSrc(dirUrl);
        else setCoverSrc(embeddedPath && libraryApi.coverUrl(embeddedPath));
      },
      (e) => { if (current) reportError("Could not check for cover art")(e); },
    );
    return () => { current = false; };
  }, [basePath, embeddedPath, coverKey]);

  const handleUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setUploading(true);
      try {
        const unchanged = await libraryApi.uploadCover(basePath, file);
        if (unchanged.length) toast.warning(libraryApi.oldArtWarning(unchanged));
        else toast.success("Cover uploaded");
        setCoverKey((k) => k + 1);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Upload failed");
      } finally {
        setUploading(false);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    },
    [basePath],
  );

  const album = { artist: albumArtistOf(tags) ?? artistName, name: tags?.album ?? albumName };
  const cover = coverSrc && `${coverSrc}${coverSrc.includes("?") ? "&" : "?"}v=${coverKey}`;
  const seconds = tracks.reduce((sum, t) => sum + (t.tags?.duration ?? 0), 0);
  const meta = [initialYear, initialGenre, tracks.length > 0 && `${tracks.length} track${tracks.length !== 1 ? "s" : ""}`, seconds > 0 && formatTime(seconds)]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className={cn("flex flex-wrap items-start gap-4", !editing && "md:items-end md:gap-6")}>
      <CoverWash src={coverSrc} />
      {cover ? (
        <Enlarge src={cover} title={`the cover of ${albumName}`} className="rounded-md">
          <img key={coverKey} src={cover} alt="Cover" className={cn(COVER, "object-cover", !editing && COVER_LARGE)} />
        </Enlarge>
      ) : (
        <div className={cn(COVER, "relative bg-muted", !editing && COVER_LARGE)}>
          <CoverPlaceholder />
        </div>
      )}

      <div className="flex flex-1 flex-col gap-1.5 min-w-0 py-0.5">
        <h1 className={cn("font-bold tracking-tight break-words", editing ? "text-xl md:text-3xl" : "text-2xl md:text-5xl")}>{albumName}</h1>
        <Link
          href={`/library/${encodeURIComponent(artistName)}`}
          className="text-sm text-muted-foreground hover:text-foreground transition-colors break-words"
        >
          {artistName}
        </Link>
        {meta && (
          <span className="font-mono text-xs uppercase text-muted-foreground">{meta}</span>
        )}

        <div className="flex flex-wrap items-center gap-2 mt-1.5">
          {/* By tag, which is what preamp indexes; folder names can differ */}
          <AlbumPlayButton
            album={album}
            size="sm"
            className="rounded-full px-4 pointer-coarse:min-h-11"
            disabled={tracks.length === 0}
            text
          />

          {canEdit && (
            <Button
              variant={editing ? "secondary" : "outline"}
              size="sm"
              className="rounded-full px-3 pointer-coarse:min-h-11"
              onClick={onToggleEdit}
            >
              <Pencil className="h-3.5 w-3.5 mr-1.5" />
              {editing ? "Done" : "Edit"}
            </Button>
          )}

          {editing && dirtyCount > 0 && (
            <Button size="sm" onClick={onSaveAll} disabled={saveDisabled}>
              <Save className="h-3.5 w-3.5 mr-1.5" />
              Save {dirtyCount}
            </Button>
          )}

          {canEdit && (
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleUpload}
            />
          )}

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="ghost" size="icon" className="h-8 w-8 pointer-coarse:size-11" aria-label="More actions" />
              }
            >
              <MoreHorizontal className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {tracks.length > 0 && <SongMenuItems album onAlbumPage songs={songsOf(album.artist, album.name)} />}
              <DropdownMenuItem render={<a href={rymSearchUrl(artistName, albumName)} target="_blank" rel="noopener noreferrer" />}>
                <ExternalLink className="h-4 w-4" />
                Search RYM
              </DropdownMenuItem>
              {canEdit && (
                <>
                  <DropdownMenuItem
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                  >
                    <Upload className="h-4 w-4" />
                    {uploading ? "Uploading..." : "Upload cover"}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={onStartRename}>
                    <Pencil className="h-4 w-4" />
                    Rename artist
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {nav && <div className="w-full lg:w-auto lg:self-start">{nav}</div>}
    </div>
  );
}
