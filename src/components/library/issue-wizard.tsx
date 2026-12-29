"use client";

import { useState, useEffect, useRef, useEffectEvent } from "react";
import {
  Loader2,
  Upload,
  Search,
  SkipForward,
  Save,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LyricsStep, lyricsToWrite, type LyricsRow } from "@/components/library/lyrics-step";
import * as libraryApi from "@/lib/library-api";
import { albumCoverDir, albumFiles } from "@/lib/album-files";
import { artistPath } from "@/lib/folder-name";
import { createLatest } from "@/lib/latest";
import { isValidYear } from "@/lib/validate";
import { fetchAllIssues } from "@/lib/fetch-all-issues";
import { reportError } from "@/lib/report-error";
import type { SongIssue, AlbumIssue, MusicBrainzResult } from "@/types/api";
import { CoverPlaceholder } from "@/components/ui/cover-placeholder";

type IssueKey =
  | "albums_missing_art"
  | "albums_no_year"
  | "albums_no_genre"
  | "albums_missing_lyrics"
  | "songs_unknown_artist"
  | "songs_no_genre"
  | "songs_no_year"
  | "songs_zero_duration";

type Variant = "album-metadata" | "album-art" | "album-lyrics" | "song-metadata" | "song-artist";

export const albumKey = (album: AlbumIssue) => `${album.artist}/${album.name}`;

interface IssueWizardProps {
  issueType: IssueKey;
  /** albumKey of the album to open first. */
  startAt?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
  existingArtists?: string[];
}

interface SongGroup {
  key: string;
  artist: string;
  album: string;
  songs: SongIssue[];
}

const VARIANT_MAP: Record<IssueKey, Variant> = {
  albums_no_year: "album-metadata",
  albums_no_genre: "album-metadata",
  albums_missing_art: "album-art",
  albums_missing_lyrics: "album-lyrics",
  songs_no_year: "song-metadata",
  songs_no_genre: "song-metadata",
  songs_unknown_artist: "song-artist",
  songs_zero_duration: "song-metadata",
};

const TITLES: Record<Variant, string> = {
  "album-metadata": "Fix Album Metadata",
  "album-art": "Fix Album Art",
  "album-lyrics": "Find Lyrics",
  "song-metadata": "Fix Song Metadata",
  "song-artist": "Fix Song Artist",
};

function isSongType(type: IssueKey): boolean {
  return type.startsWith("songs_");
}

function groupSongs(songs: SongIssue[]): SongGroup[] {
  const map = new Map<string, SongGroup>();
  for (const song of songs) {
    const key = `${song.artist}/${song.album}`;
    let group = map.get(key);
    if (!group) {
      group = { key, artist: song.artist, album: song.album, songs: [] };
      map.set(key, group);
    }
    group.songs.push(song);
  }
  return Array.from(map.values());
}

export function IssueWizard({
  issueType,
  startAt,
  open,
  onOpenChange,
  onComplete,
  existingArtists = [],
}: IssueWizardProps) {
  const variant = VARIANT_MAP[issueType];

  // Data
  const [items, setItems] = useState<(AlbumIssue | SongIssue)[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  // Navigation
  const [currentIndex, setCurrentIndex] = useState(0);
  const [resolved, setResolved] = useState(0);

  // Fields
  const [genre, setGenre] = useState("");
  const [year, setYear] = useState("");
  const [artist, setArtist] = useState("");
  const [songFields, setSongFields] = useState<
    { genre: string; year: string }[]
  >([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  // Album art
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [mbCoverUrl, setMbCoverUrl] = useState<string | null>(null);
  /** The one that has been on screen: no other can be saved. */
  const [coverSeen, setCoverSeen] = useState<string | null>(null);
  const [searchingCover, setSearchingCover] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [lyricsRows, setLyricsRows] = useState<LyricsRow[]>([]);

  // Saving
  const [saving, setSaving] = useState(false);

  // MusicBrainz metadata lookup (for album metadata variant)
  const [lookingUp, setLookingUp] = useState(false);
  /** What is filled in came from MusicBrainz, unasked. */
  const [suggested, setSuggested] = useState(false);

  const songGroups = isSongType(issueType)
    ? groupSongs(items as SongIssue[])
    : [];
  const stepCount = isSongType(issueType)
    ? songGroups.length
    : (items as AlbumIssue[]).length;
  const currentGroup = isSongType(issueType)
    ? songGroups[currentIndex]
    : undefined;
  const currentAlbum = !isSongType(issueType)
    ? (items as AlbumIssue[])[currentIndex]
    : undefined;

  // A lookup still running belongs to the step it was started on
  const [claimStep] = useState(createLatest);
  const onStep = useRef<() => boolean>(() => false);

  // Whether anything was written, so closing early still refreshes
  const touched = useRef(false);

  function resetFields() {
    setGenre("");
    setYear("");
    setArtist("");
    setSongFields([]);
    setCoverFile(null);
    setCoverPreview(null);
    setMbCoverUrl(null);
    setShowSuggestions(false);
    setLookingUp(false);
    setSearchingCover(false);
    setSuggested(false);
    setLyricsRows([]);
  }

  const openAt = useEffectEvent((all: (AlbumIssue | SongIssue)[]) => {
    setItems(all);
    if (startAt) setCurrentIndex(Math.max(0, (all as AlbumIssue[]).findIndex((a) => albumKey(a) === startAt)));
  });

  // Everything up front: paging by offset skips entries as fixed ones drop off the list
  useEffect(() => {
    if (!open) return;
    let current = true;
    touched.current = false;
    setCurrentIndex(0);
    setResolved(0);
    setItems([]);
    setLoadFailed(false);
    resetFields();
    setLoading(true);
    fetchAllIssues(issueType)
      .then((all) => { if (current) openAt(all); })
      .catch((e) => {
        if (!current) return;
        setLoadFailed(true);
        reportError("Could not load issues")(e);
      })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [open, issueType]);

  // Release the previous preview's object URL
  useEffect(() => () => { if (coverPreview) URL.revokeObjectURL(coverPreview); }, [coverPreview]);

  const itemKey = currentGroup?.key ?? (currentAlbum && albumKey(currentAlbum));

  /** Fill in what was looked up ahead of time, by the runner on the Admin page. */
  const suggest = async (album: AlbumIssue) => {
    const current = onStep.current;
    const [best] = await libraryApi.musicbrainzLookup(album.artist, album.name, { held: true });
    if (!best || !current()) return;
    if (variant === "album-art") {
      setMbCoverUrl(libraryApi.releaseCoverUrl(best.id));
      setSuggested(true);
    } else {
      fillIn(best);
      setSuggested((!album.genre && !!best.genre) || (!album.year && !!best.year));
    }
  };

  // Functional, so what the album has and anything typed since wins
  const fillIn = (best: MusicBrainzResult) => {
    setGenre((had) => had || best.genre);
    setYear((had) => had || best.year);
  };

  // Init fields when current item changes
  const initStep = useEffectEvent(() => {
    onStep.current = claimStep();
    resetFields();
    if (variant === "song-metadata" && currentGroup) {
      setSongFields(
        currentGroup.songs.map((s) => ({
          genre: s.genre || "",
          year: s.year ? String(s.year) : "",
        })),
      );
    }
    if (variant === "album-metadata" && currentAlbum) {
      setGenre(currentAlbum.genre || "");
      setYear(currentAlbum.year ? String(currentAlbum.year) : "");
    }
    if ((variant === "album-metadata" || variant === "album-art") && currentAlbum) {
      suggest(currentAlbum).catch(reportError("Could not read suggestions"));
    }
  });
  useEffect(() => initStep(), [itemKey, variant]);

  const close = () => {
    if (touched.current) onComplete();
    onOpenChange(false);
  };

  // Not while saving, or the refresh would run before the writes are done
  const handleOpenChange = (next: boolean) => {
    if (!next && !saving) close();
  };

  const advance = () => {
    if (currentIndex + 1 >= stepCount) {
      close();
      return;
    }
    setCurrentIndex(currentIndex + 1);
  };

  // Only what was changed: the fields start from one track's values, and the others can differ
  const albumTags: Record<string, string | number> = {
    ...(genre.trim() && genre.trim() !== currentAlbum?.genre && { genre: genre.trim() }),
    ...(year.trim() && Number(year) !== currentAlbum?.year && { year: Number(year) }),
  };

  // Save handlers
  const saveAlbumMetadata = async () => {
    if (!currentAlbum) return;
    setSaving(true);
    try {
      const files = await albumFiles(currentAlbum.artist, currentAlbum.name);

      touched.current = true;
      await Promise.all(files.map((file) => libraryApi.writeTags(file, albumTags)));

      toast.success(`Updated ${files.length} tracks in "${currentAlbum.name}"`);
      setResolved((r) => r + 1);
      advance();
    } catch (err) {
      toast.error(`Failed: ${err}`);
    } finally {
      setSaving(false);
    }
  };

  const saveAlbumArt = async () => {
    if (!currentAlbum) return;

    setSaving(true);
    try {
      let file = coverFile;
      if (!file && mbCoverUrl) {
        // The preview is a thumbnail; keep a larger one
        const res = await fetch(mbCoverUrl.replace(/front-250$/, "front-1200"));
        if (!res.ok) throw new Error("Failed to download cover");
        file = new File([await res.blob()], "cover.jpg", { type: "image/jpeg" });
      }
      if (!file) {
        toast.error("No cover selected");
        return;
      }
      const albumPath = await albumCoverDir(currentAlbum.artist, currentAlbum.name);
      const unchanged = await libraryApi.uploadCover(albumPath, file);
      touched.current = true;
      if (unchanged.length) toast.warning(libraryApi.oldArtWarning(unchanged));
      else toast.success(`Cover added to "${currentAlbum.name}"`);
      setResolved((r) => r + 1);
      advance();
    } catch (err) {
      toast.error(`Failed: ${err}`);
    } finally {
      setSaving(false);
    }
  };

  const saveAlbumLyrics = async () => {
    if (!currentAlbum) return;
    setSaving(true);
    try {
      const writes = lyricsToWrite(lyricsRows);
      touched.current = true;
      await Promise.all(writes.map((row) => libraryApi.writeLyrics(row.file, row.lyrics!.text)));

      toast.success(`Added lyrics to ${writes.length} tracks in "${currentAlbum.name}"`);
      setResolved((r) => r + 1);
      advance();
    } catch (err) {
      toast.error(`Failed: ${err}`);
    } finally {
      setSaving(false);
    }
  };

  const saveSongMetadata = async () => {
    if (!currentGroup) return;
    setSaving(true);
    try {
      touched.current = true;
      await Promise.all(
        currentGroup.songs.map((song, i) => {
          const fields = songFields[i];
          if (!fields) return Promise.resolve();
          const tags: Record<string, string | number | null> = {};
          if (fields.genre) tags.genre = fields.genre;
          if (fields.year) tags.year = parseInt(fields.year, 10);
          return libraryApi.writeTags(song.path, tags);
        }),
      );

      toast.success(
        `Updated ${currentGroup.songs.length} tracks in "${currentGroup.album}"`,
      );
      setResolved((r) => r + 1);
      advance();
    } catch (err) {
      toast.error(`Failed: ${err}`);
    } finally {
      setSaving(false);
    }
  };

  const saveSongArtist = async () => {
    if (!currentGroup || !artist.trim()) return;
    setSaving(true);
    try {
      const newArtist = artist.trim();
      const relocations = currentGroup.songs.map((song) => ({
        from: song.path,
        to: artistPath(song.path, newArtist),
        files: [song.path],
      }));
      touched.current = true;
      await libraryApi.retagAndMove(relocations, { artist: newArtist });

      toast.success(
        `Moved ${currentGroup.songs.length} tracks to "${newArtist}"`,
      );
      setResolved((r) => r + 1);
      advance();
    } catch (err) {
      toast.error(`Failed: ${err}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSave = () => {
    switch (variant) {
      case "album-metadata":
        return saveAlbumMetadata();
      case "album-art":
        return saveAlbumArt();
      case "album-lyrics":
        return saveAlbumLyrics();
      case "song-metadata":
        return saveSongMetadata();
      case "song-artist":
        return saveSongArtist();
    }
  };

  const handleSkip = () => {
    advance();
  };

  // MusicBrainz metadata lookup for album
  const handleMbLookup = async () => {
    if (!currentAlbum) return;
    const current = onStep.current;
    setLookingUp(true);
    try {
      const results = await libraryApi.musicbrainzLookup(
        currentAlbum.artist,
        currentAlbum.name,
      );
      if (!current()) return;
      if (results.length > 0) {
        fillIn(results[0]);
        toast.success("Filled from MusicBrainz");
      } else {
        toast.info("No results found on MusicBrainz");
      }
    } catch (err) {
      if (current()) toast.error(`MusicBrainz lookup failed: ${err}`);
    } finally {
      if (current()) setLookingUp(false);
    }
  };

  // MusicBrainz cover art lookup
  const handleMbCoverSearch = async () => {
    if (!currentAlbum) return;
    const current = onStep.current;
    setSearchingCover(true);
    setSuggested(false);
    setMbCoverUrl(null);
    try {
      const [release] = await libraryApi.musicbrainzLookup(
        currentAlbum.artist,
        currentAlbum.name,
      );
      if (!current()) return;
      if (release) {
        setMbCoverUrl(libraryApi.releaseCoverUrl(release.id));
        setCoverFile(null);
        setCoverPreview(null);
      } else {
        toast.info("No cover art found on MusicBrainz");
      }
    } catch (err) {
      if (current()) toast.error(`Cover search failed: ${err}`);
    } finally {
      if (current()) setSearchingCover(false);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Cleared so choosing the same file again still counts as a change
    e.target.value = "";
    if (!file) return;
    setCoverFile(file);
    setCoverPreview(URL.createObjectURL(file));
    setMbCoverUrl(null);
  };

  const applySongFieldsToAll = () => {
    if (songFields.length === 0) return;
    const first = songFields[0];
    setSongFields(songFields.map(() => ({ ...first })));
  };

  const updateSongField = (
    idx: number,
    field: "genre" | "year",
    value: string,
  ) => {
    setSongFields((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: value };
      return next;
    });
  };

  // Artist autocomplete
  const filteredArtists = artist.length > 0
    ? existingArtists
        .filter((a) => a.toLowerCase().includes(artist.toLowerCase()))
        .slice(0, 5)
    : [];

  const yearsValid = isValidYear(year) && songFields.every((f) => isValidYear(f.year));

  const canSave = () => {
    if (!yearsValid) return false;
    switch (variant) {
      case "album-metadata":
        return Object.keys(albumTags).length > 0;
      case "album-art":
        return coverFile !== null || (mbCoverUrl !== null && mbCoverUrl === coverSeen);
      case "album-lyrics":
        return lyricsRows.every((r) => r.lyrics) && lyricsToWrite(lyricsRows).length > 0;
      case "song-metadata":
        return songFields.some((f) => f.genre.trim() || f.year.trim());
      case "song-artist":
        return artist.trim() !== "";
    }
  };

  const progressPct = stepCount > 0 ? Math.round((currentIndex / stepCount) * 100) : 0;

  if (loading) {
    return (
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  if (stepCount === 0) {
    return (
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{TITLES[variant]}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-4">
            {loadFailed ? "Could not load issues. Close this and try again." : "No issues to resolve."}
          </p>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <DialogHeader>
          <DialogTitle>{TITLES[variant]}</DialogTitle>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>
              {currentIndex + 1} of {stepCount}
            </span>
            {resolved > 0 && (
              <span className="text-muted-foreground">({resolved} fixed)</span>
            )}
          </div>
          <Progress value={progressPct} />
        </DialogHeader>

        {/* Body */}
        <div className="flex-1 overflow-y-auto space-y-4 py-2 min-h-0">
          {/* Item info card */}
          {variant === "album-metadata" && currentAlbum && (
            <AlbumInfoCard album={currentAlbum} />
          )}
          {variant === "album-art" && currentAlbum && (
            <AlbumInfoCard album={currentAlbum} />
          )}
          {variant === "album-lyrics" && currentAlbum && (
            <>
              <AlbumInfoCard album={currentAlbum} />
              <LyricsStep
                key={itemKey}
                artist={currentAlbum.artist}
                album={currentAlbum.name}
                rows={lyricsRows}
                disabled={saving}
                onRows={setLyricsRows}
              />
            </>
          )}
          {(variant === "song-metadata" || variant === "song-artist") &&
            currentGroup && (
              <div className="rounded-lg border bg-muted/50 p-3">
                <p className="font-medium">{currentGroup.album}</p>
                <p className="text-sm text-muted-foreground">
                  {currentGroup.artist} &middot; {currentGroup.songs.length}{" "}
                  track{currentGroup.songs.length !== 1 ? "s" : ""}
                </p>
              </div>
            )}

          {suggested && !coverFile && (
            <p className="text-xs text-muted-foreground">Filled in from MusicBrainz. Check it before saving.</p>
          )}

          {/* Album metadata fields */}
          {variant === "album-metadata" && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label htmlFor="wizard-genre" className="text-sm font-medium">Genre</label>
                <Input
                  id="wizard-genre"
                  value={genre}
                  onChange={(e) => setGenre(e.target.value)}
                  placeholder="e.g. Rock, Electronic, Jazz"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="wizard-year" className="text-sm font-medium">Year</label>
                <Input
                  id="wizard-year"
                  inputMode="numeric"
                  aria-invalid={!isValidYear(year)}
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  placeholder="e.g. 2020"
                />
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleMbLookup}
                disabled={lookingUp}
              >
                {lookingUp ? (
                  <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5 mr-1.5" />
                )}
                MusicBrainz Lookup
              </Button>
            </div>
          )}

          {/* Album art fields */}
          {variant === "album-art" && (
            <div className="space-y-3">
              {/* Cover preview */}
              {(coverPreview || mbCoverUrl) && (
                <div className="flex justify-center">
                  <img
                    src={coverPreview || mbCoverUrl || undefined}
                    alt="Cover preview"
                    className="h-48 w-48 rounded-lg object-cover border"
                    onLoad={() => setCoverSeen(mbCoverUrl)}
                    onError={() => {
                      // Nobody asked for a suggestion
                      if (!suggested) toast.error("Cover image could not be loaded");
                      setSuggested(false);
                      setMbCoverUrl(null);
                    }}
                  />
                </div>
              )}

              {!coverPreview && !mbCoverUrl && (
                <div className="flex justify-center">
                  <div className="relative h-48 w-48 rounded-md border bg-muted">
                    <CoverPlaceholder />
                  </div>
                </div>
              )}

              <div className="flex gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleFileSelect}
                />
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5 mr-1.5" />
                  Upload
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={handleMbCoverSearch}
                  disabled={searchingCover}
                >
                  {searchingCover ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5 mr-1.5" />
                  )}
                  MusicBrainz Cover
                </Button>
              </div>
            </div>
          )}

          {/* Song metadata fields */}
          {variant === "song-metadata" && currentGroup && (
            <div className="space-y-3">
              {currentGroup.songs.length > 1 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={applySongFieldsToAll}
                  disabled={songFields.length === 0}
                >
                  Apply first to all
                </Button>
              )}

              <div className="space-y-2">
                {currentGroup.songs.map((song, i) => (
                  <div
                    key={song.path}
                    className="rounded-lg border p-2.5 space-y-1.5"
                  >
                    <p className="text-sm font-medium truncate">{song.title}</p>
                    <div className="flex gap-2">
                      <Input
                        className="h-7 flex-1"
                        placeholder="Genre"
                        aria-label={`Genre of ${song.title}`}
                        value={songFields[i]?.genre ?? ""}
                        onChange={(e) =>
                          updateSongField(i, "genre", e.target.value)
                        }
                      />
                      <Input
                        className="h-7 w-20"
                        inputMode="numeric"
                        placeholder="Year"
                        aria-label={`Year of ${song.title}`}
                        aria-invalid={!isValidYear(songFields[i]?.year ?? "")}
                        value={songFields[i]?.year ?? ""}
                        onChange={(e) =>
                          updateSongField(i, "year", e.target.value)
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Song artist field */}
          {variant === "song-artist" && currentGroup && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label htmlFor="wizard-artist" className="text-sm font-medium">Artist</label>
                <p className="text-xs text-muted-foreground">
                  Tags will be updated and files moved to the new artist folder.
                </p>
                <div
                  className="relative"
                  onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setShowSuggestions(false); }}
                >
                  <Input
                    id="wizard-artist"
                    value={artist}
                    onChange={(e) => {
                      setArtist(e.target.value);
                      setShowSuggestions(true);
                    }}
                    onFocus={() => setShowSuggestions(true)}
                    placeholder="Type artist name..."
                  />
                  {showSuggestions && filteredArtists.length > 0 && (
                    <div className="absolute z-10 top-full mt-1 w-full rounded-lg border bg-popover shadow-md">
                      {filteredArtists.map((a) => (
                        <button
                          key={a}
                          type="button"
                          className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent transition-colors first:rounded-t-lg last:rounded-b-lg"
                          // Keeps the focus in the input, where not every browser gives it to a button
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setArtist(a);
                            setShowSuggestions(false);
                          }}
                        >
                          {a}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Songs list (read-only) */}
              <div className="space-y-1">
                {currentGroup.songs.map((song) => (
                  <div
                    key={song.path}
                    className="rounded border px-2.5 py-1.5 text-sm truncate"
                  >
                    {song.title}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <DialogFooter>
          <Button variant="outline" onClick={handleSkip} disabled={saving}>
            <SkipForward className="h-3.5 w-3.5 mr-1.5" />
            Skip
          </Button>
          <Button onClick={handleSave} disabled={saving || !canSave()}>
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5 mr-1.5" />
            )}
            Save & Next
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AlbumInfoCard({ album }: { album: AlbumIssue }) {
  return (
    <div className="rounded-lg border bg-muted/50 p-3">
      <p className="font-medium">{album.name}</p>
      <p className="text-sm text-muted-foreground">
        {album.artist} &middot; {album.song_count} track
        {album.song_count !== 1 ? "s" : ""}
        {album.year ? ` · ${album.year}` : ""}
      </p>
    </div>
  );
}
