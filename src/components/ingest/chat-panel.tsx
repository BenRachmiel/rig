"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRight, Loader2, SendHorizontal, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { IngestView, TranscriptEntry } from "@/lib/ingest/types";

interface Props {
  view: IngestView;
  onSend: (message: string) => void;
  onStop: () => void;
}

/** How close to the end still counts as reading along, in pixels. */
const NEAR_END = 80;

/** The conversation with the model, its thinking and raw answers included. */
export function ChatPanel({ view, onSend, onStop }: Props) {
  const [draft, setDraft] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const busy = view.phase === "scanning" || view.phase === "thinking";

  // Keep up with new text, unless the reader has scrolled back
  useEffect(() => {
    if (following.current && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [view.transcript]);

  const send = () => {
    const message = draft.trim();
    if (!message) return;
    following.current = true;
    setDraft("");
    onSend(message);
  };

  return (
    <section aria-label="Assistant" className="flex h-full min-h-0 flex-col rounded-xl border bg-card">
      <div
        ref={log}
        onScroll={(e) => {
          const el = e.currentTarget;
          following.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_END;
        }}
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3"
      >
        {view.transcript.length === 0 && !busy && (
          <p className="text-sm text-muted-foreground">
            Scan the inbox and the model plans the import. Its thinking and its answers show up here, and you can talk to
            it: say what a folder is, ask why, or have it change the plan.
          </p>
        )}
        {view.transcript.map((entry) => (
          <Entry key={entry.id} entry={entry} />
        ))}
        {(busy || view.phase === "importing") && (
          <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
            <Loader2 className="size-3 animate-spin" />
            {view.detail || "Thinking"}…
          </p>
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

function Entry({ entry }: { entry: TranscriptEntry }) {
  if (entry.role === "note") return <p className="text-xs text-muted-foreground">{entry.text}</p>;
  if (entry.role === "owner") {
    return <p className="ml-8 self-end whitespace-pre-wrap rounded-lg bg-secondary px-3 py-2 text-sm">{entry.text}</p>;
  }
  // Until the answer is complete there is no reply to show, so what streams in stays open
  const thinkingNow = !!entry.streaming && !entry.output;
  return (
    <div className="flex flex-col gap-1.5">
      {entry.thinking && <Stream label="Thinking" text={entry.thinking} live={thinkingNow} />}
      {entry.output && <Stream label="Raw output" text={entry.output} live={!!entry.streaming} />}
      {entry.text && <p className="whitespace-pre-wrap text-sm">{entry.text}</p>}
    </div>
  );
}

/** Folded away, except while it is being written. Opening or closing it by hand wins. */
function Stream({ label, text, live }: { label: string; text: string; live: boolean }) {
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? live;
  const box = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (live && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [text, live]);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setChosen(!open)}
        className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <ChevronRight className={cn("size-3 transition-transform", open && "rotate-90")} />
        {label}
      </button>
      {open && (
        <pre
          ref={box}
          className="mt-1 max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-md bg-muted px-2.5 py-2 font-mono text-xs text-muted-foreground"
        >
          {text}
        </pre>
      )}
    </div>
  );
}
