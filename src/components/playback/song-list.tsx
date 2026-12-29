"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Reorder, useDragControls } from "motion/react";
import { GripVertical, X } from "lucide-react";
import type { QueueItem } from "@/app/reverb/reducer";
import { SongMenu } from "@/components/library/song-menu";
import { keepTouches } from "@/lib/keep-touches";
import { cn, formatTime } from "@/lib/utils";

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
  /** The list is what is playing: it scrolls by itself, follows the track that is on, and keeps that one. */
  queue?: boolean;
}

const SIDE_BUTTON = "flex size-9 shrink-0 items-center justify-center text-foreground/40 hover:text-foreground pointer-coarse:size-11";

/** Songs in an order that can be changed. Memoized: the playback position above it changes many times a second. */
export const SongList = memo(function SongList({ name, items: given, current, onSelect, onRemove, onMove, queue }: SongListProps) {
  const box = useRef<HTMLOListElement>(null);
  /** The order while something is dragged; the list itself changes on letting go. */
  const [dragged, setDragged] = useState<QueueItem[] | null>(null);
  const items = dragged ?? given;
  const currentKey = given[current]?.key;

  // On a new track only: an edit further down must not scroll the list away
  useEffect(() => {
    const row = box.current?.querySelector<HTMLElement>("[data-current]");
    if (!queue || !box.current || !row) return;
    box.current.scrollTop = row.offsetTop - box.current.clientHeight / 2 + row.clientHeight / 2;
  }, [currentKey, queue]);

  const drop = (key: number) => {
    if (!dragged) return;
    onMove?.(key, dragged[dragged.findIndex((i) => i.key === key) + 1]?.key ?? null);
    setDragged(null);
  };
  const nudge = (key: number, by: 1 | -1) => {
    const at = given.findIndex((i) => i.key === key);
    if (at + by < 0 || at + by >= given.length) return;
    onMove?.(key, given[by === 1 ? at + 2 : at - 1]?.key ?? null);
  };

  return (
    <Reorder.Group
      as="ol"
      axis="y"
      values={items}
      onReorder={setDragged}
      ref={(el: HTMLOListElement | null) => { box.current = el; return keepTouches(el); }}
      className={cn("relative w-full", queue && "flex-1 min-h-0 overflow-y-auto overscroll-contain")}
      aria-label={name}
      layoutScroll={queue}
    >
      {items.map((item, i) => (
        <Row
          key={item.key}
          item={item}
          number={i + 1}
          current={item.key === currentKey}
          menu={!queue}
          onSelect={() => onSelect(i)}
          onRemove={onRemove && !(queue && item.key === currentKey) ? () => onRemove(item.key) : undefined}
          removeLabel={`Remove ${item.song.title} from ${name}`}
          onDrop={() => drop(item.key)}
          onNudge={onMove && ((by) => nudge(item.key, by))}
        />
      ))}
    </Reorder.Group>
  );
});

function Row({ item, number, current, menu, onSelect, onRemove, removeLabel, onDrop, onNudge }: {
  item: QueueItem;
  number: number;
  current: boolean;
  menu: boolean;
  onSelect: () => void;
  onRemove?: () => void;
  removeLabel: string;
  onDrop: () => void;
  onNudge?: (by: 1 | -1) => void;
}) {
  const controls = useDragControls();
  const { song } = item;
  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDrop}
      layout="position"
      data-current={current || undefined}
      className="flex items-center rounded-md hover:bg-foreground/5"
    >
      <button
        onClick={onSelect}
        aria-current={current}
        className={cn("flex min-h-11 min-w-0 flex-1 items-center gap-3 px-3 text-left text-sm", !current && "text-foreground/60")}
      >
        <span className="w-6 shrink-0 text-right font-mono text-xs tabular-nums opacity-60">{number}</span>
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate", current && "font-medium")}>{song.title}</span>
          <span className="block truncate text-xs opacity-60">{song.artist}</span>
        </span>
        <span className="font-mono text-xs tabular-nums opacity-60">{formatTime(song.duration)}</span>
      </button>
      {menu && <SongMenu songs={async () => [song]} title={song.title} />}
      {onRemove ? (
        <button onClick={onRemove} className={SIDE_BUTTON} aria-label={removeLabel} title={removeLabel}>
          <X className="size-4" />
        </button>
      ) : (
        <span className="w-9 shrink-0 pointer-coarse:w-11" />
      )}
      {onNudge && <button
        onPointerDown={(e) => controls.start(e)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
          e.preventDefault();
          e.stopPropagation();
          onNudge(e.key === "ArrowUp" ? -1 : 1);
        }}
        className={cn(SIDE_BUTTON, "cursor-grab touch-none active:cursor-grabbing")}
        aria-label={`Move ${song.title}, with the up and down arrow keys`}
      >
        <GripVertical className="size-4" />
      </button>}
    </Reorder.Item>
  );
}
