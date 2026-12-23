"use client";

import { motion, useReducedMotion } from "motion/react";
import type { ListeningStats } from "@/lib/listening-api";
import { formatHour, formatListenTime, peakHour } from "@/lib/listening-format";
import { cn } from "@/lib/utils";
import { CoverArt } from "./wrapped-art";
import { CountUp } from "./wrapped-count";
import { formatCount, hourBars, topGenres } from "./wrapped-helpers";

/** From this many minutes the big number is set smaller so it still fits its card. */
const HUGE = 100_000;

/** A gradient between two chart colours, pulled toward black so white type stays readable in both themes. */
const gradient = (from: number, to: number, angle = 145) =>
  `linear-gradient(${angle}deg, color-mix(in oklab, var(--chart-${from}) 78%, black), color-mix(in oklab, var(--chart-${to}) 58%, black))`;

function Card({
  index,
  className,
  background,
  children,
}: {
  index: number;
  className?: string;
  background?: string;
  children: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.article
      initial={reduce ? false : { opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, delay: index * 0.07, ease: "easeOut" }}
      style={{ background }}
      className={cn(
        "relative isolate flex h-[26rem] w-[82%] max-w-80 shrink-0 snap-center flex-col justify-between overflow-hidden rounded-3xl p-5 text-white ring-1 ring-white/10",
        "lg:h-auto lg:w-auto lg:max-w-none lg:p-6",
        className,
      )}
    >
      {children}
    </motion.article>
  );
}

const Label = ({ children }: { children: React.ReactNode }) => (
  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/70">{children}</p>
);

/** Cover art blurred into a glowing backdrop, with a scrim so the type on top stays readable. */
function Backdrop({ albumId, name }: { albumId: string; name: string }) {
  return (
    <>
      <CoverArt albumId={albumId} name={name} size={96} className="absolute inset-0 -z-10 scale-150 opacity-80 blur-3xl" />
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/75 via-black/35 to-black/15" />
    </>
  );
}

/** A cover with its title: stacked and large on a phone, a compact row on desktop. */
function MediaCard({
  index,
  label,
  albumId,
  title,
  subtitle,
  detail,
}: {
  index: number;
  label: string;
  albumId: string;
  title: string;
  subtitle?: string;
  detail: string;
}) {
  return (
    <Card index={index} className="lg:col-span-4 lg:justify-center">
      <Backdrop albumId={albumId} name={title} />
      <div className="lg:hidden">
        <Label>{label}</Label>
      </div>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:gap-4">
        <CoverArt albumId={albumId} name={title} size={512} className="aspect-square w-full rounded-2xl shadow-2xl ring-1 ring-white/25 lg:w-24 lg:shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="hidden lg:block">
            <Label>{label}</Label>
          </div>
          <h3 className="line-clamp-2 break-words text-2xl font-extrabold leading-tight lg:mt-1 lg:text-lg">{title}</h3>
          {subtitle && <p className="truncate text-sm text-white/75">{subtitle}</p>}
          <p className="mt-1 text-sm font-medium text-white/90">{detail}</p>
        </div>
      </div>
    </Card>
  );
}

/** The summary at the top of /listening: a story-style scroller on a phone, a bento grid on a desktop. */
export function WrappedHero({ stats }: { stats: ListeningStats }) {
  const { totals, topArtists, topSongs, topAlbums, genres, byHour } = stats;
  const artist = topArtists[0];
  const song = topSongs[0];
  const album = topAlbums[0];
  const genreList = topGenres(genres);
  const hour = peakHour(byHour);
  const bars = hourBars(byHour);
  const minutes = Math.round(totals.seconds / 60);
  const plays = (n: number) => `${formatCount(n)} ${n === 1 ? "play" : "plays"}`;

  let i = 0;
  return (
    <section
      aria-label="Listening highlights"
      className={cn(
        "-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:-mx-6 md:px-6",
        "lg:mx-0 lg:grid lg:auto-rows-[11rem] lg:grid-flow-dense lg:grid-cols-12 lg:overflow-visible lg:px-0 lg:pb-0",
      )}
    >
      <Card index={i++} background={gradient(1, 5)} className="lg:col-span-5 lg:row-span-2">
        <div aria-hidden className="absolute -right-20 -top-20 -z-10 size-72 rounded-full bg-white/25 blur-3xl" />
        <Label>Time listened</Label>
        <div>
          <div
            className={cn(
              "font-black leading-none tracking-tighter tabular-nums",
              minutes >= HUGE ? "text-6xl sm:text-7xl" : "text-7xl sm:text-8xl",
            )}
          >
            <CountUp value={minutes} />
          </div>
          <p className="mt-1 text-2xl font-bold">minutes</p>
          <p className="mt-2 text-sm text-white/85">
            {formatListenTime(totals.seconds)} across {plays(totals.plays)}
          </p>
        </div>
        <dl className="grid grid-cols-3 gap-3 border-t border-white/25 pt-4">
          {(
            [
              ["artists", totals.artists],
              ["albums", totals.albums],
              ["songs", totals.songs],
            ] as const
          ).map(([name, value]) => (
            <div key={name}>
              <dd className="text-2xl font-extrabold tabular-nums">
                <CountUp value={value} />
              </dd>
              <dt className="text-xs text-white/75">{name}</dt>
            </div>
          ))}
        </dl>
      </Card>

      {artist && (
        <Card index={i++} className="lg:col-span-3 lg:row-span-2">
          <Backdrop albumId={artist.albumId} name={artist.name} />
          <Label>Top artist</Label>
          <div className="flex flex-col gap-4">
            <CoverArt
              albumId={artist.albumId}
              name={artist.name}
              size={512}
              className="aspect-square w-full rounded-2xl shadow-2xl ring-1 ring-white/25 lg:w-44"
            />
            <div className="min-w-0">
              <h3 className="line-clamp-2 text-3xl font-black leading-tight">{artist.name}</h3>
              <p className="mt-1 text-sm font-medium text-white/90">
                {plays(artist.plays)} · {formatListenTime(artist.seconds)}
              </p>
            </div>
          </div>
        </Card>
      )}

      {song && (
        <MediaCard
          index={i++}
          label="Top song"
          albumId={song.albumId}
          title={song.title}
          subtitle={song.artist}
          detail={plays(song.plays)}
        />
      )}

      {album && (
        <MediaCard
          index={i++}
          label="Top album"
          albumId={album.id}
          title={album.name}
          subtitle={album.artist}
          detail={plays(album.plays)}
        />
      )}

      {genreList[0] && (
        <Card index={i++} background={gradient(3, 2, 160)} className="lg:col-span-3">
          <Label>Top genre</Label>
          <div>
            <h3 className="line-clamp-2 text-4xl font-black leading-none tracking-tight lg:text-3xl">{genreList[0].name}</h3>
            <p className="mt-2 text-sm font-medium text-white/90">{genreList[0].percent}% of your plays</p>
          </div>
          {genreList.length > 1 && (
            <ul className="flex flex-wrap gap-1.5 lg:hidden">
              {genreList.slice(1).map((g) => (
                <li key={g.name} className="rounded-full bg-white/20 px-2.5 py-1 text-xs font-medium">
                  {g.name} · {g.percent}%
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {hour !== null && (
        <Card index={i++} background={gradient(2, 1, 200)} className="lg:col-span-3">
          <Label>Peak hour</Label>
          <div>
            <div className="text-6xl font-black leading-none tracking-tighter lg:text-5xl">{formatHour(hour)}</div>
            <p className="mt-2 text-sm text-white/85 lg:hidden">That is when you press play the most.</p>
          </div>
          <div aria-hidden className="flex h-16 items-end gap-[3px] lg:h-10">
            {bars.map((bar, h) => (
              <div
                key={h}
                className={cn("flex-1 rounded-full", h === hour ? "bg-white" : "bg-white/35")}
                style={{ height: `${Math.max(6, bar * 100)}%` }}
              />
            ))}
          </div>
        </Card>
      )}

      {topAlbums.length > 1 && (
        <Card index={i++} background="oklch(0.17 0 0)" className="lg:col-span-6 lg:justify-center">
          <Label>Your albums</Label>
          <div className="grid grid-cols-3 gap-1.5 lg:grid-cols-6 lg:mt-3">
            {topAlbums.slice(0, 9).map((a) => (
              <CoverArt
                key={a.id}
                albumId={a.id}
                name={a.name}
                size={192}
                className="aspect-square w-full rounded-lg ring-1 ring-white/10 lg:nth-[n+7]:hidden"
              />
            ))}
          </div>
        </Card>
      )}
    </section>
  );
}
