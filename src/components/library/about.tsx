"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Answer as Kept } from "@/lib/about/cache";
import type { About as Known } from "@/lib/about/lookup";
import { readJson } from "@/lib/read-json";
import { cn } from "@/lib/utils";

type Answer = Omit<Kept, "found"> & { about: Known | null };

/** Longer text starts folded. */
const FOLD_CHARS = 500;
const DAY_MS = 24 * 60 * 60 * 1000;
const LICENCE_URL = "https://creativecommons.org/licenses/by-sa/4.0/";

const link = (url: string, label: string) => (
  <a className="underline" href={url} target="_blank" rel="noopener noreferrer">{label}</a>
);

function status({ due, at, failed }: Answer, now: number) {
  if (failed) return `Update failed. Saved ${new Date(at).toLocaleDateString()}`;
  const days = Math.ceil((due - now) / DAY_MS);
  return days > 0 ? `Updates in ${days} day${days !== 1 ? "s" : ""}` : "Updating in the background";
}

/**
 * What Wikipedia says about an artist, or one of their albums, and where else to read about them.
 * Give it a key, so that another subject starts afresh.
 */
export function About({ artist, album }: { artist: string; album?: string }) {
  const [answer, setAnswer] = useState<(Answer & { now: number }) | null>(null);
  const [busy, setBusy] = useState(true);
  const [open, setOpen] = useState(false);
  const mounted = useRef(true);

  const load = useCallback(async (refresh: boolean) => {
    const params = new URLSearchParams({ artist, ...(album && { album }), ...(refresh && { refresh: "1" }) });
    try {
      const found = await readJson<Answer>(await fetch(`/api/library/about?${params}`));
      if (mounted.current) setAnswer({ ...found, now: Date.now() });
    } catch (e) {
      // An extra that depends on other people's services: the page stands without it
      console.warn("no article", e);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }, [artist, album]);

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
  const long = !!article && article.text.length > FOLD_CHARS;
  const button = (label: string) => (
    <Button variant="link" size="sm" className="h-auto p-0 text-xs pointer-coarse:min-h-11" disabled={busy} onClick={retry}>
      {busy ? "Updating…" : label}
    </Button>
  );

  return (
    <section className="flex max-w-2xl flex-col gap-2" aria-label="About">
      {article && (
        <>
          <h2 className="text-lg font-semibold">{album ? "About this album" : "About"}</h2>
          <p className={cn("whitespace-pre-line text-sm leading-relaxed", long && !open && "line-clamp-5")}>{article.text}</p>
          {long && (
            <Button variant="outline" size="sm" className="self-start rounded-full pointer-coarse:min-h-11" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? "Show less" : "Continue reading"}
            </Button>
          )}
          <p className="text-xs text-muted-foreground">
            From the introduction of {link(article.url, `“${article.title}” on Wikipedia`)}, under {link(LICENCE_URL, "CC BY-SA 4.0")}
          </p>
        </>
      )}
      {!!answer?.about?.links.length && (
        <ul className="flex flex-wrap gap-x-4 text-xs" aria-label="Elsewhere">
          {answer.about.links.map((l) => <li key={l.url}>{link(l.url, l.label)}</li>)}
        </ul>
      )}
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground" role="status">
        {answer ? (
          <>
            {!article && <span>No Wikipedia article found.</span>}
            <span>{status(answer, answer.now)}</span>
            <span aria-hidden>·</span>
            {button("Update now")}
          </>
        ) : busy ? (
          <span>Looking it up…</span>
        ) : (
          <>
            <span>Could not look this up.</span>
            {button("Retry")}
          </>
        )}
      </p>
    </section>
  );
}
