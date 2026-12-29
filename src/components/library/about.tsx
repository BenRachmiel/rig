"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Play } from "lucide-react";
import { SongContextMenu, songsOf, type Thing } from "@/components/library/song-menu";
import { Button } from "@/components/ui/button";
import type { Answer as Kept } from "@/lib/about/cache";
import type { About as Known } from "@/lib/about/lookup";
import { findMentions, type Mention } from "@/lib/mentions";
import { readJson } from "@/lib/read-json";
import { cn } from "@/lib/utils";

type Answer = Omit<Kept, "found"> & { about: Known | null };

const DAY_MS = 24 * 60 * 60 * 1000;
const LICENCE_URL = "https://creativecommons.org/licenses/by-sa/4.0/";

const link = (url: string, label: string) => (
  <a className="underline" href={url} target="_blank" rel="noopener noreferrer">{label}</a>
);

/** When it was saved and when it is due, for whoever hovers over the update link. */
function status({ due, at, failed }: Answer, now: number) {
  if (failed) return `Update failed. Saved ${new Date(at).toLocaleDateString()}`;
  const days = Math.ceil((due - now) / DAY_MS);
  return days > 0 ? `Updates in ${days} day${days !== 1 ? "s" : ""}` : "Updating in the background";
}

const thingOf = ({ name, album, song, play }: Mention): Thing => ({
  title: name,
  play,
  ...(song ? { songs: async () => [song] } : { kind: "album", songs: songsOf(album.artist, album.name) }),
});

/** The article's text, with what it names made playable. */
function Story({ text, mentions }: { text: string; mentions: Mention[] }) {
  return findMentions(text, mentions).map((piece, i) =>
    typeof piece === "string" ? (
      // Wikipedia puts one line break between paragraphs, which would leave no space between them
      piece.split(/\n+/).map((part, j) => (
        <Fragment key={`${i}.${j}`}>
          {j > 0 && <span data-paragraph-gap className="block h-3" />}
          {part}
        </Fragment>
      ))
    ) : (
      <SongContextMenu key={i} {...thingOf(piece.mention)}>
        <button onClick={piece.mention.play} className="text-left underline decoration-primary/50 underline-offset-4 hover:decoration-primary" aria-label={`Play ${piece.text}`}>
          {piece.mention.pending ? <Loader2 className="mr-0.5 inline size-2.5 animate-spin" /> : <Play className="mr-0.5 inline size-2.5 fill-current" />}
          {piece.text}
        </button>
      </SongContextMenu>
    ),
  );
}

/**
 * What Wikipedia says about an artist, or one of their albums, and where else to read about them.
 * Give it a key, so that another subject starts afresh.
 */
export function About({ artist, album, mentions = [], onRenewed }: {
  artist: string;
  album?: string;
  mentions?: Mention[];
  /** The reader asked for an update, and it is in. */
  onRenewed?: () => void;
}) {
  const [answer, setAnswer] = useState<(Answer & { now: number }) | null>(null);
  const [busy, setBusy] = useState(true);
  const [open, setOpen] = useState(false);
  /** The folded text has more to it than shows. */
  const [overflows, setOverflows] = useState(false);
  const [failed, setFailed] = useState(false);
  const mounted = useRef(true);

  const load = useCallback(async (refresh: boolean) => {
    const params = new URLSearchParams({ artist, ...(album && { album }), ...(refresh && { refresh: "1" }) });
    try {
      const found = await readJson<Answer>(await fetch(`/api/library/about?${params}`));
      if (!mounted.current) return;
      setAnswer({ ...found, now: Date.now() });
      setFailed(false);
      if (refresh) onRenewed?.();
    } catch (e) {
      // An extra that depends on other people's services: the page stands without it
      console.warn("no article", e);
      if (mounted.current) setFailed(true);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }, [artist, album, onRenewed]);

  useEffect(() => {
    mounted.current = true;
    load(false);
    return () => { mounted.current = false; };
  }, [load]);

  const retry = () => {
    setBusy(true);
    load(true);
  };

  const article = answer?.about?.article;
  // Measured, as how much fits depends on the width
  const measure = useCallback((el: HTMLParagraphElement | null) => {
    if (!el) return;
    const fit = () => {
      // Unfolded, everything fits, which says nothing about folding it again
      if (el.getAttribute("data-folded") === "true") setOverflows(el.scrollHeight > el.clientHeight);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  const links = answer?.about?.links ?? [];
  const update = (label: string) => (
    <Button
      variant="link"
      size="sm"
      className="h-auto p-0 text-xs text-muted-foreground underline pointer-coarse:min-h-11"
      title={answer ? status(answer, answer.now) : undefined}
      disabled={busy}
      // So that keyboard focus stays on it while it works
      focusableWhenDisabled
      onClick={retry}
    >
      {busy ? "Updating…" : label}
    </Button>
  );

  // Nothing to say until the first answer, and without an article only the way to other places
  if (!answer && busy && !failed) return null;

  return (
    <section id="about" className="flex max-w-2xl scroll-mt-4 flex-col gap-3" aria-label="About">
      {article && <h2 className="text-lg font-semibold">About</h2>}
      {/* A card like the other things on the page; only links to elsewhere need none */}
      <div className={cn("flex flex-col gap-4", article && "rounded-xl border bg-card/40 p-4 sm:p-5")}>
        {article && (
          <p
            ref={measure}
            data-folded={!open}
            className={cn("text-[15px] leading-7 text-foreground/80", !open && "line-clamp-6")}
            // A name below the fold, reached by keyboard, must not be focused out of sight
            onFocus={(e) => {
              // The browser has scrolled to it by now
              if (e.currentTarget.scrollTop > 0) setOpen(true);
            }}
          >
            <Story text={article.text} mentions={mentions} />
          </p>
        )}
        {(open || overflows) && (
          <Button variant="outline" size="sm" className="self-start rounded-full pointer-coarse:min-h-11" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Show less" : "Continue reading"}
          </Button>
        )}
        <p className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground", article && "border-t pt-3")}>
          {article && (
            <span>
              From {link(article.url, "Wikipedia")}, {link(LICENCE_URL, "CC BY-SA 4.0")}
            </span>
          )}
          {links.map((l) => <span key={l.url}>{link(l.url, l.label)}</span>)}
          {answer && failed && <span role="status">Update failed.</span>}
          {answer?.failed && !failed && <span role="status">{status(answer, answer.now)}</span>}
          {!answer && <span role="status">Could not look up more about this.</span>}
          {update(answer ? "Update" : "Retry")}
        </p>
      </div>
    </section>
  );
}
