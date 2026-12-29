"use client";

import { Suspense, use, useCallback, useEffect, useState } from "react";
import { Play, Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Enlarge, ENLARGED_PX } from "@/components/ui/enlarge";
import { reverbApi } from "@/lib/reverb-api";
import { useSearchParams } from "next/navigation";
import { About } from "@/components/library/about";
import { artistMenu, SongContextMenu, SongMenu } from "@/components/library/song-menu";
import { LoadFailed } from "@/components/library/load-failed";
import { RelatedArtists } from "@/components/library/connections";
import { useConnections, useSimilar } from "@/hooks/use-connections";
import { AlbumPanel } from "@/components/library/album-panel";
import { AlbumShelf } from "@/components/library/album-shelf";
import { ALBUM_GRID } from "@/components/library/album-tile";
import { ArtistPhoto } from "@/components/library/artist-photo";
import { CoverWash } from "@/components/library/cover-wash";
import { YourListening } from "@/components/library/your-listening";
import { useReverbSession } from "@/contexts/reverb-session-context";
import { useLoaded } from "@/hooks/use-loaded";
import { PHONE_QUERY, useMediaQuery } from "@/hooks/use-media-query";
import { useTracks } from "@/hooks/use-tracks";
import { mentionsOf } from "@/lib/mentions";
import { loadPlays, playsOf } from "@/lib/my-plays";
import { Skeleton } from "@/components/ui/skeleton";
import { loadArtist, type ShelfAlbum } from "@/lib/artist-albums";
import { reportError } from "@/lib/report-error";

const PHOTO_PX = 384;
const NO_ALBUMS: ShelfAlbum[] = [];
/** Jump links, each shown once there is something to jump to. */
const SECTIONS = [
  ["#albums", "Albums", "inline-block"],
  ["#history", "Your history", "hidden group-has-[#history]/page:inline-block"],
  ["#about", "About", "hidden group-has-[#about_h2]/page:inline-block"],
  ["#similar", "Similar", "hidden group-has-[#similar]/page:inline-block"],
  ["#connections", "Connections", "hidden group-has-[#connections]/page:inline-block"],
];
/** The open album is in the query, so that Back closes it. */
const OPEN_PARAM = "album";

export default function ArtistPage({ params }: { params: Promise<{ artist: string }> }) {
  const { artist } = use(params);
  const name = decodeURIComponent(artist);
  return (
    <Suspense>
      <Artist key={name} name={name} />
    </Suspense>
  );
}

function Artist({ name }: { name: string }) {
  const [artist, setArtist] = useState<Awaited<ReturnType<typeof loadArtist>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const param = useSearchParams().get(OPEN_PARAM);
  // On a phone there is no room to show both, so a cover leads to the album's page
  const phone = useMediaQuery(PHONE_QUERY);
  const open = phone ? null : param;

  useEffect(() => {
    loadArtist(name)
      .then(setArtist)
      .catch((e) => {
        setFailed(true);
        reportError("Could not load albums")(e);
      })
      .finally(() => setLoading(false));
  }, [name, attempt]);

  const reload = () => {
    setFailed(false);
    setLoading(true);
    setAttempt((n) => n + 1);
  };

  const albums = artist?.albums ?? NO_ALBUMS;
  const songs = useTracks(albums);
  const counts = useLoaded(loadPlays).data;
  const [renewed, setRenewed] = useState(0);
  const onRenewed = useCallback(() => setRenewed((n) => n + 1), []);
  const ties = useConnections(name, renewed);
  const similar = useSimilar(name);
  const session = useReverbSession();
  const plays = new Map(
    counts && albums.map((a) => [a.name, playsOf(songs.filter((t) => t.album.id === a.indexed?.id).map((t) => t.song), counts)]),
  );
  const mentions = mentionsOf(albums.flatMap((a) => a.indexed ?? []), songs, session);
  const opened = albums.find((a) => a.name === open);
  const tracks = albums.reduce((sum, a) => sum + (a.indexed?.songCount ?? 0), 0);

  // One history entry however many albums are looked at
  const show = (album: string) => {
    const url = `?${new URLSearchParams({ [OPEN_PARAM]: album })}`;
    if (open === null) window.history.pushState({ albumOpened: true }, "", url);
    // Only what is ours: handed Next's own state back, it takes the call for its own and ignores the new URL
    else window.history.replaceState({ albumOpened: window.history.state?.albumOpened }, "", url);
  };
  const close = () => {
    if (window.history.state?.albumOpened) window.history.back();
    else window.history.replaceState(null, "", window.location.pathname);
  };

  const menu = { ...artistMenu(name), here: true };
  const photo = <ArtistPhoto coverArt={artist?.photo} px={PHOTO_PX} className="size-24 sm:size-44 shadow-2xl" />;

  return (
    // The outer box lets the wash span the window, which is wider than the page column
    <div className="group/page relative isolate">
    <CoverWash src={albums[0]?.coverSrc} />
    <div className="page flex flex-col gap-6">
      <div className="flex items-center gap-4">
        <SongContextMenu {...menu}>
          <div className="rounded-full">
            {artist?.photo ? (
              <Enlarge src={reverbApi.coverArtUrl(artist.photo, ENLARGED_PX)} title={name} className="rounded-full">{photo}</Enlarge>
            ) : photo}
          </div>
        </SongContextMenu>
        <div className="min-w-0">
          <SongContextMenu {...menu}>
            <h1 className="w-fit max-w-full text-4xl md:text-6xl font-bold tracking-tight break-words">{name}</h1>
          </SongContextMenu>
          <p className="font-mono text-xs uppercase text-muted-foreground">
            {!failed && `${albums.length} album${albums.length !== 1 ? "s" : ""}`}
            {tracks > 0 && ` · ${tracks} track${tracks !== 1 ? "s" : ""}`}
          </p>
          {songs.length > 0 && (
            <div className="mt-3 flex gap-2">
              <Button size="sm" className="rounded-full px-4 pointer-coarse:min-h-11" onClick={() => session.playSongs(songs.map((t) => t.song))}>
                <Play className="mr-1.5 h-3.5 w-3.5 fill-current" />
                Play all
              </Button>
              <Button variant="outline" size="sm" className="rounded-full px-4 pointer-coarse:min-h-11" onClick={() => session.playSongs(songs.map((t) => t.song), { shuffle: true })}>
                <Shuffle className="mr-1.5 h-3.5 w-3.5" />
                Shuffle
              </Button>
              <SongMenu {...menu} className="size-8" />
            </div>
          )}
        </div>
      </div>

      <nav className="flex flex-wrap gap-1 text-sm text-muted-foreground" aria-label="On this page">
        {SECTIONS.map(([href, label, shown]) => (
          // Scrolled to by hand: a history entry here would get between an open album and Back
          <a
            key={href}
            href={href}
            onClick={(e) => {
              e.preventDefault();
              document.querySelector(href)?.scrollIntoView({ behavior: "smooth" });
            }}
            className={`rounded-full px-3 py-1.5 hover:bg-accent hover:text-foreground pointer-coarse:py-3 ${shown}`}
          >
            {label}
          </a>
        ))}
      </nav>

      <div id="albums" className="scroll-mt-4">
      {loading ? (
        <div className={ALBUM_GRID}>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="aspect-square rounded-md" />
          ))}
        </div>
      ) : failed ? (
        <LoadFailed what="the albums" onRetry={reload} />
      ) : (
        <AlbumShelf
          title="Albums"
          albums={albums}
          selected={opened?.name}
          plays={plays}
          missing={ties?.missing}
          onOpen={phone ? undefined : (album) => (album.name === open ? close() : show(album.name))}
        />
      )}
      </div>

      {opened && <AlbumPanel key={opened.name} album={opened} counts={counts} onClose={close} />}

      {/* Side by side only when there is an article to put there */}
      <div className="grid items-start gap-8 lg:has-[[aria-label=About]_h2]:grid-cols-2">
        <YourListening tracks={songs} total={counts} />
        {artist && <About key={artist.folder} artist={artist.folder} mentions={mentions} onRenewed={onRenewed} />}
      </div>

      {similar && <RelatedArtists id="similar" title="Similar artists" source="ListenBrainz" artists={similar} />}
      {ties && <RelatedArtists id="connections" title="Connections" source="MusicBrainz" artists={ties.connections} />}
    </div>
    </div>
  );
}
