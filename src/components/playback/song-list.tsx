"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { GripVertical, X } from "lucide-react";
import type { QueueItem } from "@/app/reverb/reducer";
import { RowMark } from "@/components/library/row-mark";
import { SongContextMenu, SongMenu } from "@/components/library/song-menu";
import { cn, formatTime } from "@/lib/utils";
import type { SongID3 } from "@/types/api";

interface SongListProps {
  /** What the list is, as in "Remove X from the queue". */
  name: string;
  items: QueueItem[];
  /** Where the track that is on is; -1 when it is not in the list. */
  current: number;
  onSelect: (index: number) => void;
  onRemove?: (key: number) => void;
  /** Put an item before another, or last. */
  onMove?: (key: number, before: number | null) => void;
  /** Changes when the whole order did, to find the track that is on again. */
  shuffled?: boolean;
  /** The list is what is playing: it scrolls by itself, follows the track that is on, and keeps that one. */
  queue?: boolean;
  /** Drawn before the title. */
  art?: (song: SongID3) => React.ReactNode;
}

/** Every row is this tall, so that only those in view need drawing. */
const ROW_PX = 48;
/** Rows drawn beyond each edge of the view. */
const SPARE_ROWS = 10;
/** Dragging this close to an edge scrolls, by so much a frame. */
const EDGE_PX = 48;
const EDGE_STEP_PX = 8;
const SIDE_BUTTON = "flex size-9 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground pointer-coarse:size-11";

interface Drag {
  key: number;
  from: number;
  /** Where the row's top is now, from the top of the list. */
  top: number;
}

/** Songs in an order that can be changed. Memoized: the playback position above it changes many times a second. */
export const SongList = memo(function SongList({ name, items, current, onSelect, onRemove, onMove, queue, shuffled, art }: SongListProps) {
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [view, setView] = useState({ from: 0, to: 2 * SPARE_ROWS });
  const [drag, setDrag] = useState<Drag | null>(null);
  /** Read out to those who cannot see a row move. */
  const [moved, setMoved] = useState("");
  /** The row whose handle has the arrow keys: moving it can take its focus. */
  const nudged = useRef<number | null>(null);
  /** Ends a drag without moving anything. */
  const letGo = useRef<(() => void) | null>(null);
  const currentKey = items[current]?.key;

  /** What scrolls: the list itself, or the page around it. */
  const scroller = useCallback(() => (queue ? box.current : (box.current?.closest("main") ?? null)), [queue]);

  useEffect(() => {
    const el = scroller();
    if (!el) return;
    const measure = () => {
      if (!list.current) return;
      const above = el.getBoundingClientRect().top - list.current.getBoundingClientRect().top;
      const from = Math.max(0, Math.floor(above / ROW_PX) - SPARE_ROWS);
      const to = Math.ceil((above + el.clientHeight) / ROW_PX) + SPARE_ROWS;
      setView((was) => (was.from === from && was.to === to ? was : { from, to }));
    };
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const resized = new ResizeObserver(measure);
    resized.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      resized.disconnect();
    };
  }, [scroller, items.length]);

  // On a new track or order only: an edit further down must not scroll the list away. Nor from under an open
  // menu, which goes when its row does
  useEffect(() => {
    if (!queue || !box.current || box.current.querySelector("[data-popup-open]")) return;
    const at = items.findIndex((i) => i.key === currentKey);
    box.current.scrollTop = (at + 0.5) * ROW_PX - box.current.clientHeight / 2;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentKey, queue, shuffled]);

  const row = (key: number) => list.current?.querySelector<HTMLElement>(`[data-key="${key}"]`);
  useEffect(() => {
    if (nudged.current !== null) row(nudged.current)?.querySelector<HTMLElement>("[data-handle]")?.focus();
    nudged.current = null;
  }, [items]);

  // The row held can go, and the whole list too, without the pointer ever being let up
  const heldGone = drag !== null && !items.some((i) => i.key === drag.key);
  useEffect(() => {
    if (heldGone) letGo.current?.();
  }, [heldGone]);
  useEffect(() => () => letGo.current?.(), []);

  const grab = (e: React.PointerEvent<HTMLElement>, key: number, from: number) => {
    const ol = list.current;
    const el = scroller();
    if (!ol || !el || e.button !== 0) return;
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    let pointer = e.clientY;
    const held = pointer - ol.getBoundingClientRect().top - from * ROW_PX;
    const last = (items.length - 1) * ROW_PX;
    let top = from * ROW_PX;
    const place = () => {
      top = Math.min(last, Math.max(0, pointer - ol.getBoundingClientRect().top - held));
      setDrag({ key, from, top });
    };
    let frame = requestAnimationFrame(function scroll() {
      const edges = el.getBoundingClientRect();
      const step = pointer < edges.top + EDGE_PX ? -EDGE_STEP_PX : pointer > edges.bottom - EDGE_PX ? EDGE_STEP_PX : 0;
      if (step) {
        el.scrollTop += step;
        place();
      }
      frame = requestAnimationFrame(scroll);
    });
    const move = (ev: PointerEvent) => {
      pointer = ev.clientY;
      place();
    };
    const stop = () => {
      letGo.current = null;
      cancelAnimationFrame(frame);
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", finish);
      handle.removeEventListener("pointercancel", finish);
      setDrag(null);
    };
    const finish = (ev: PointerEvent) => {
      stop();
      const to = Math.round(top / ROW_PX);
      if (ev.type === "pointerup" && to !== from) onMove?.(key, items[to > from ? to + 1 : to]?.key ?? null);
    };
    letGo.current = stop;
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", finish);
    handle.addEventListener("pointercancel", finish);
  };

  const nudge = (at: number, by: 1 | -1) => {
    if (at + by < 0 || at + by >= items.length) return;
    nudged.current = items[at].key;
    onMove?.(items[at].key, items[by === 1 ? at + 2 : at - 1]?.key ?? null);
    setMoved(`${items[at].song.title}, ${at + by + 1} of ${items.length}`);
  };

  const remove = (at: number) => {
    // The button pressed goes with its row
    const next = items[at + 1] ?? items[at - 1];
    const el = next && row(next.key);
    (el?.querySelector<HTMLElement>("[data-remove]") ?? el?.querySelector("button"))?.focus({ preventScroll: true });
    onRemove?.(items[at].key);
  };

  /** Where a row is drawn, making room for the one being dragged. */
  const topOf = (key: number, at: number) => {
    if (!drag) return at * ROW_PX;
    if (key === drag.key) return drag.top;
    const to = Math.round(drag.top / ROW_PX);
    if (at > drag.from && at <= to) return (at - 1) * ROW_PX;
    return (at < drag.from && at >= to ? at + 1 : at) * ROW_PX;
  };

  return (
    <div
      ref={box}
      className={cn("w-full", queue && "relative min-h-0 flex-1 overflow-y-auto overscroll-contain")}
    >
      <span className="sr-only" role="status">{moved}</span>
      <ol ref={list} className="relative" style={{ height: items.length * ROW_PX }} aria-label={name}>
        {items.map(({ key, song }, i) => {
          // The dragged row stays, wherever the list has scrolled to: it has the pointer
          if ((i < view.from || i >= view.to) && key !== drag?.key) return null;
          const on = key === currentKey;
          const menu = { songs: async () => [song], title: song.title, play: () => onSelect(i) };
          const removeLabel = `Remove ${song.title} from ${name}`;
          return (
            <SongContextMenu key={key} {...menu}>
              <li
                data-key={key}
                aria-setsize={items.length}
                aria-posinset={i + 1}
                className={cn(
                  "absolute inset-x-0 top-0 flex items-center rounded-[9px] hover:bg-foreground/5",
                  (on || key === drag?.key) && "bg-accent",
                  key === drag?.key ? "z-10 shadow-lg" : drag && "transition-transform duration-150",
                )}
                style={{ height: ROW_PX, transform: `translateY(${topOf(key, i)}px)` }}
              >
                <button
                  onClick={() => onSelect(i)}
                  aria-current={on}
                  className="flex h-full min-w-0 flex-1 items-center gap-3 px-3 text-left text-sm"
                >
                  <span className={cn("flex w-6 shrink-0 justify-center font-mono text-[11px] tabular-nums", !on && "text-muted-foreground")}>
                    <RowMark pending={false} current={on}>{String(i + 1).padStart(2, "0")}</RowMark>
                  </span>
                  {art?.(song)}
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate", on && "font-medium")}>{song.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{song.artist}</span>
                  </span>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">{formatTime(song.duration)}</span>
                </button>
                {!queue && <SongMenu {...menu} />}
                {onRemove && !(queue && on) ? (
                  <button data-remove onClick={() => remove(i)} className={SIDE_BUTTON} aria-label={removeLabel} title={removeLabel}>
                    <X className="size-4" />
                  </button>
                ) : (
                  <span className="w-9 shrink-0 pointer-coarse:w-11" />
                )}
                {onMove && (
                  <button
                    data-handle
                    // Holding it starts a drag, not the row's menu
                    onTouchStart={(e) => e.stopPropagation()}
                    onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
                    onPointerDown={(e) => grab(e, key, i)}
                    onKeyDown={(e) => {
                      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                      e.preventDefault();
                      e.stopPropagation();
                      nudge(i, e.key === "ArrowUp" ? -1 : 1);
                    }}
                    className={cn(SIDE_BUTTON, "cursor-grab touch-none active:cursor-grabbing")}
                    aria-label={`Move ${song.title}, with the up and down arrow keys`}
                  >
                    <GripVertical className="size-4" />
                  </button>
                )}
              </li>
            </SongContextMenu>
          );
        })}
      </ol>
    </div>
  );
});
