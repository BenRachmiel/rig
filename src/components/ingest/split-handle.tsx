"use client";

import { DEFAULT_CHAT_SHARE } from "@/stores/settings-store";

const MIN_SHARE = 20;
const MAX_SHARE = 75;
const KEY_STEP = 2;

/** The bar between the albums and the chat. `share` is the width of what is right of it, in percent. */
export function SplitHandle({ share, onChange, className }: { share: number; onChange: (share: number) => void; className?: string }) {
  const change = (next: number) => onChange(Math.min(MAX_SHARE, Math.max(MIN_SHARE, next)));
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Width of the chat"
      aria-valuenow={Math.round(share)}
      aria-valuemin={MIN_SHARE}
      aria-valuemax={MAX_SHARE}
      tabIndex={0}
      title="Drag to resize, double-click to reset"
      className={`group cursor-col-resize touch-none items-center justify-center outline-none ${className ?? ""}`}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const { right, width } = e.currentTarget.parentElement!.getBoundingClientRect();
        change(((right - e.clientX) / width) * 100);
      }}
      onDoubleClick={() => change(DEFAULT_CHAT_SHARE)}
      onKeyDown={(e) => {
        const step = { ArrowLeft: KEY_STEP, ArrowRight: -KEY_STEP }[e.key];
        if (!step) return;
        e.preventDefault();
        change(share + step);
      }}
    >
      <span className="h-12 w-1 rounded-full bg-border transition-colors group-hover:bg-primary group-focus-visible:bg-primary" />
    </div>
  );
}
