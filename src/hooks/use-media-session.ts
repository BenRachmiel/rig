import { useEffect, useRef } from "react";
import { reverbApi } from "@/lib/reverb-api";
import type { SongID3 } from "@/types/api";

/** Clips stay anonymous: discovery is blind until the listener commits. */
export type NowPlaying = { kind: "clip" } | { kind: "track"; song: SongID3 };

interface MediaControls {
  play: () => void;
  pause: () => void;
  next: () => void;
  previous: () => void;
  currentTime: () => number;
  seek: (time: number) => void;
}

const ARTWORK_PX = [96, 256, 512];
/** Used when the system's seek buttons don't say how far to jump. */
const SEEK_STEP_S = 10;

function metadata(now: NowPlaying): MediaMetadataInit {
  if (now.kind === "clip") {
    return {
      title: "Discovering...",
      artist: "Reverb",
      artwork: [{ src: "/icon-512.png", sizes: "512x512", type: "image/png" }],
    };
  }
  const { title, artist, album, coverArt } = now.song;
  return {
    title,
    artist,
    album,
    artwork: coverArt
      ? ARTWORK_PX.map((px) => ({ src: reverbApi.coverArtUrl(coverArt, px), sizes: `${px}x${px}` }))
      : [],
  };
}

/**
 * Report the element's position; the system extrapolates from it, so only call on changes.
 * A clip passes its own length: a sliced FLAC still declares the whole song's.
 */
export function updatePositionState(el: HTMLAudioElement, duration = el.duration) {
  if (!("mediaSession" in navigator) || !(duration > 0) || !isFinite(duration)) return;
  navigator.mediaSession.setPositionState({
    duration,
    position: Math.min(el.currentTime, duration),
    playbackRate: el.playbackRate,
  });
}

/** Drop the previous track's position while the next one loads. */
export function clearPositionState() {
  if ("mediaSession" in navigator) navigator.mediaSession.setPositionState();
}

/**
 * Publish playback to the OS media controls (Android notification, MPRIS on Linux).
 * Clips cannot be seeked or stepped back through, so those controls are album-only.
 */
export function useMediaSession(now: NowPlaying | null, active: boolean, controls: MediaControls) {
  const controlsRef = useRef(controls);
  useEffect(() => { controlsRef.current = controls; });

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const session = navigator.mediaSession;
    const c = () => controlsRef.current;
    const track = now?.kind === "track";
    const seekBy = (delta: number) => c().seek(c().currentTime() + delta);

    session.metadata = now && new MediaMetadata(metadata(now));
    if (!now) clearPositionState();

    const handlers: [MediaSessionAction, MediaSessionActionHandler | null][] = [
      ["play", now && (() => c().play())],
      ["pause", now && (() => c().pause())],
      ["nexttrack", now && (() => c().next())],
      ["previoustrack", track ? () => c().previous() : null],
      ["seekto", track ? (d) => { if (d.seekTime !== undefined) c().seek(d.seekTime); } : null],
      ["seekbackward", track ? (d) => seekBy(-(d.seekOffset ?? SEEK_STEP_S)) : null],
      ["seekforward", track ? (d) => seekBy(d.seekOffset ?? SEEK_STEP_S) : null],
    ];
    for (const [action, handler] of handlers) session.setActionHandler(action, handler);
  }, [now]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = !now ? "none" : active ? "playing" : "paused";
  }, [now, active]);
}
