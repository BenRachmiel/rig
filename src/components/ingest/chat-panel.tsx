"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ChevronRight, Loader2, SendHorizontal, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Markdown } from "./markdown";
import type { IngestView, TranscriptEntry } from "@/lib/ingest/types";

interface Props {
  view: IngestView;
  onSend: (message: string) => void;
  onStop: () => void;
}

/** Rounding aside, this close to the end is the end, in pixels. */
const AT_END = 4;

/** The conversation with the model, its thinking and raw answers included. */
export function ChatPanel({ view, onSend, onStop }: Props) {
  const [draft, setDraft] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const lastTop = useRef(0);
  /** Reading further up, so new text must not move the page. */
  const [away, setAway] = useState(false);
  /** The answer being read when it was finished: it stays open. */
  const [held, setHeld] = useState<number | null>(null);
  const busy = view.phase === "scanning" || view.phase === "thinking";

  const lookBack = () => {
    setAway(true);
    setHeld(view.transcript.findLast((e) => e.streaming)?.id ?? held);
  };

  useEffect(() => {
    if (!away && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [view.transcript, away]);

  const send = () => {
    const message = draft.trim();
    if (!message) return;
    setAway(false);
    setDraft("");
    onSend(message);
  };

  return (
    <section aria-label="Assistant" className="flex h-full min-h-0 flex-col rounded-xl border bg-card">
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={log}
          onScroll={(e) => {
            const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
            if (scrollHeight - scrollTop - clientHeight <= AT_END) setAway(false);
            else if (scrollTop < lastTop.current) lookBack();
            lastTop.current = scrollTop;
          }}
          className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 [overflow-anchor:none]"
        >
          {view.transcript.length === 0 && !busy && (
            <p className="text-sm text-muted-foreground">
              Scan the inbox and the model plans the import. Its thinking and its answers show up here, and you can talk to
              it: say what a folder is, ask why, or have it change the plan.
            </p>
          )}
          {view.transcript.map((entry) => (
            <Entry key={entry.id} entry={entry} held={entry.id === held} onOpen={lookBack} />
          ))}
          {(busy || view.phase === "importing") && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
              <Loader2 className="size-3 animate-spin" />
              {view.detail || "Thinking"}…
            </p>
          )}
        </div>
        {away && busy && (
          <Button
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => setAway(false)}
            className="absolute bottom-2 left-1/2 -translate-x-1/2 shadow-md"
          >
            <ArrowDown /> Latest
          </Button>
        )}
      </div>
      <form
        className="flex items-end gap-2 border-t p-2"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            send();
          }}
          rows={2}
          disabled={!view.scanned && !busy}
          placeholder={view.scanned || busy ? "Message the model…" : "Scan the inbox first"}
          aria-label="Message to the model"
          className="min-h-10 flex-1 resize-none rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 md:text-sm"
        />
        {busy && (
          <Button type="button" variant="outline" size="icon" onClick={onStop} aria-label="Stop" title="Stop">
            <Square />
          </Button>
        )}
        <Button type="submit" size="icon" disabled={!draft.trim()} aria-label="Send" title="Send">
          <SendHorizontal />
        </Button>
      </form>
      {view.queued > 0 && (
        <p className="px-3 pb-2 text-xs text-muted-foreground">
          {view.queued === 1 ? "Your message goes" : `${view.queued} messages go`} out when the current step is done.
        </p>
      )}
    </section>
  );
}

function Entry({ entry, held, onOpen }: { entry: TranscriptEntry; held: boolean; onOpen: () => void }) {
  if (entry.role === "note") return <p className="break-words text-xs text-muted-foreground">{entry.text}</p>;
  if (entry.role === "owner") {
    return <p className="ml-8 self-end whitespace-pre-wrap break-words rounded-lg bg-secondary px-3 py-2 text-sm">{entry.text}</p>;
  }
  // Until the answer is complete there is no reply to show, so what streams in stays open
  const thinkingNow = !!entry.streaming && !entry.output;
  return (
    <div className="flex flex-col gap-1.5">
      {entry.thinking && (
        <Fold label="Thinking" open={thinkingNow || held} onOpen={onOpen}>
          <Markdown text={entry.thinking} />
        </Fold>
      )}
      {entry.output && (
        <Fold label="Raw output" open={!!entry.streaming || held} onOpen={onOpen}>
          <pre className="whitespace-pre-wrap break-words font-mono">{entry.output}</pre>
        </Fold>
      )}
      {entry.rejected && <p className="text-xs text-amber-600 dark:text-amber-400">Rejected, so this did not happen:</p>}
      {entry.text && <Markdown text={entry.text} className={cn("text-sm", entry.rejected && "opacity-60")} />}
    </div>
  );
}

/** Folded away, except while it is being written or read. Opening or closing it by hand wins. */
function Fold({ label, open: byDefault, onOpen, children }: { label: string; open: boolean; onOpen: () => void; children: ReactNode }) {
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? byDefault;
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setChosen(!open);
          if (!open) onOpen();
        }}
        className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <ChevronRight className={cn("size-3 transition-transform", open && "rotate-90")} />
        {label}
      </button>
      {open && <div className="mt-1 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">{children}</div>}
    </div>
  );
}
