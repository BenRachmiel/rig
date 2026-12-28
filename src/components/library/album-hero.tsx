"use client";

import { albumArtistOf } from "@/lib/album-order";
import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { ExternalLink, Headphones, Image as ImageIcon, MoreHorizontal, Pencil, Save, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import * as libraryApi from "@/lib/library-api";
import { rymSearchUrl } from "@/lib/links";
import { reportError } from "@/lib/report-error";
import { cn } from "@/lib/utils";
import type { TrackWithTags } from "@/app/library/[artist]/[album]/page";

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

  const meta = [initialYear, initialGenre, `${tracks.length} track${tracks.length !== 1 ? "s" : ""}`]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex items-start gap-4">
      {coverSrc ? (
        <img
          key={coverKey}
          src={`${coverSrc}${coverSrc.includes("?") ? "&" : "?"}v=${coverKey}`}
          alt="Cover"
          className="w-20 h-20 md:w-32 md:h-32 rounded-lg object-cover border shrink-0"
        />
      ) : (
        <div className="w-20 h-20 md:w-32 md:h-32 rounded-lg border bg-muted flex items-center justify-center shrink-0">
          <ImageIcon className="h-6 w-6 text-muted-foreground" />
        </div>
      )}

      <div className="flex flex-col gap-1.5 min-w-0 py-0.5">
        <h1 className="text-xl md:text-2xl font-bold break-words">{albumName}</h1>
        <Link
          href={`/library/${encodeURIComponent(artistName)}`}
          className="text-sm text-muted-foreground hover:text-foreground transition-colors break-words"
        >
          {artistName}
        </Link>
        {meta && (
          <span className="text-xs text-muted-foreground">{meta}</span>
        )}

        <div className="flex flex-wrap items-center gap-2 mt-1.5">
          {/* By tag, which is what preamp indexes; folder names can differ */}
          <Link
            href={`/reverb?artist=${encodeURIComponent(albumArtistOf(tags) ?? artistName)}&album=${encodeURIComponent(tags?.album ?? albumName)}`}
            className={cn(buttonVariants({ size: "sm" }))}
          >
            <Headphones className="h-3.5 w-3.5 mr-1.5" />
            Listen
          </Link>

          {canEdit && (
            <Button
              variant={editing ? "secondary" : "outline"}
              size="sm"
              onClick={onToggleEdit}
            >
              <Pencil className="h-3.5 w-3.5 mr-1.5" />
              {editing ? "Done" : "Edit"}
            </Button>
          )}

          <a
            href={rymSearchUrl(artistName, albumName)}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
            RYM
          </a>

          {editing && dirtyCount > 0 && (
            <Button size="sm" onClick={onSaveAll} disabled={saveDisabled}>
              <Save className="h-3.5 w-3.5 mr-1.5" />
              Save {dirtyCount}
            </Button>
          )}

          {canEdit && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleUpload}
              />

              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="More actions" />
                  }
                >
                  <MoreHorizontal className="h-4 w-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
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
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
