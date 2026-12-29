"use client";

import { albumMenu, SongContextMenu, SongMenu } from "@/components/library/song-menu";
import { RowMark } from "@/components/library/row-mark";
import { AlbumPlayButton } from "@/components/library/album-play-button";
import { sameAlbum, useReverbSession } from "@/contexts/reverb-session-context";
import { useLoaded } from "@/hooks/use-loaded";
import { loadMonthlyPlays, playsOf, summarise, type Track } from "@/lib/my-plays";
import type { PlayCounts } from "@/lib/stats/query";
import { usePlaybackStore } from "@/stores/playback-store";

const monthName = (key: string, month: "narrow" | "long") =>
  new Date(`${key}-01T00:00`).toLocaleDateString(undefined, { month });

/** Your history with an artist. Nothing until you have played them, or where preamp cannot say. */
export function YourListening({ tracks, total }: { tracks: Track[]; total?: PlayCounts }) {
  const { loadAlbum, pending } = useReverbSession();
  const months = useLoaded(loadMonthlyPlays).data;
  const playing = usePlaybackStore((s) => s.song?.id);
  if (!total) return null;
  const { plays, top } = summarise(tracks, total);
  if (!plays) return null;

  const songs = tracks.map((t) => t.song);
  const series = months?.map((m) => ({ key: m.key, plays: playsOf(songs, m.counts) })) ?? [];
  const most = Math.max(1, ...series.map((m) => m.plays));
  // One you have and have never put on
  const unplayed = tracks.find((t) => playsOf(tracks.filter((o) => o.album.id === t.album.id).map((o) => o.song), total) === 0)?.album;

  return (
    <section id="history" className="flex min-w-0 scroll-mt-4 flex-col gap-3" aria-label="Your history">
      <h2 className="text-lg font-semibold">
        Your history <span className="ml-1 text-xs font-normal text-muted-foreground">{plays} plays</span>
      </h2>
      {series.length > 0 && (
        <ol className="flex h-24 items-end gap-1.5" aria-label="Plays by month">
          {series.map((m, i) => (
            <li key={m.key} className="flex h-full flex-1 flex-col justify-end gap-1" title={`${monthName(m.key, "long")}: ${m.plays}`}>
              <span
                className={i === series.length - 1 ? "rounded-sm bg-primary" : "rounded-sm bg-primary/35"}
                style={{ height: `${Math.max(3, (m.plays / most) * 100)}%` }}
              />
              <span className="text-center text-[10px] text-muted-foreground">{monthName(m.key, "narrow")}</span>
            </li>
          ))}
        </ol>
      )}
      <ol className="border-t">
        {top.map((t, i) => {
          const menu = {
            songs: async () => [t.song],
            title: t.song.title,
            play: () => loadAlbum(t.album.artist, t.album.name, t.index, false),
          };
          return (
            <SongContextMenu key={t.song.id} {...menu}>
              <li className="flex items-center border-b">
                <button
                  onClick={() => loadAlbum(t.album.artist, t.album.name, t.index)}
                  aria-current={playing === t.song.id}
                  className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2.5 text-left text-sm transition-colors hover:bg-accent aria-[current=true]:bg-accent"
                >
                  <span className="w-5 font-mono text-muted-foreground">
                    <RowMark current={playing === t.song.id} pending={sameAlbum(pending, t.album) && pending?.startIndex === t.index}>{i + 1}</RowMark>
                  </span>
                  {/* The album under the title on a phone, beside it where there is room */}
                  <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-3">
                    <span className="truncate sm:flex-1">{t.song.title}</span>
                    <span className="truncate text-xs text-muted-foreground sm:max-w-[40%]">{t.album.name}</span>
                  </span>
                  <span className="font-mono text-xs tabular-nums text-muted-foreground">{t.plays}×</span>
                </button>
                <SongMenu {...menu} />
              </li>
            </SongContextMenu>
          );
        })}
      </ol>
      {unplayed && (
        <SongContextMenu {...albumMenu(unplayed.id, unplayed.name)}>
          <div className="flex items-center gap-3 rounded-lg border p-3">
            <p className="min-w-0 flex-1 text-sm">
              <span className="block truncate font-medium">{unplayed.name}</span>
              <span className="text-xs text-muted-foreground">In your library, never played</span>
            </p>
            <AlbumPlayButton album={unplayed} size="icon" variant="outline" className="rounded-full pointer-coarse:size-11" />
          </div>
        </SongContextMenu>
      )}
    </section>
  );
}
