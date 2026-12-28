"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { About as Article } from "@/lib/about/lookup";
import { readJson } from "@/lib/read-json";
import { cn } from "@/lib/utils";

/** Longer text starts folded. */
const FOLD_CHARS = 500;
const LICENCE_URL = "https://creativecommons.org/licenses/by-sa/4.0/";

/** What Wikipedia says about an artist, or one of their albums. Nothing where it has no article. */
export function About({ artist, album }: { artist: string; album?: string }) {
  const [article, setArticle] = useState<Article | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let current = true;
    const params = new URLSearchParams({ artist, ...(album && { album }) });
    fetch(`/api/library/about?${params}`)
      .then((res) => readJson<{ about: Article | null }>(res))
      .then(
        ({ about }) => { if (current) setArticle(about); },
        // An extra that depends on other people's services: the page stands without it
        (e) => console.warn("no article", e),
      );
    return () => { current = false; };
  }, [artist, album]);

  if (!article) return null;
  const long = article.text.length > FOLD_CHARS;

  return (
    <section className="flex max-w-2xl flex-col gap-2" aria-label="About">
      <h2 className="text-lg font-semibold">{album ? "About this album" : "About"}</h2>
      <p className={cn("whitespace-pre-line text-sm leading-relaxed", long && !open && "line-clamp-5")}>{article.text}</p>
      {long && (
        <Button variant="outline" size="sm" className="self-start rounded-full pointer-coarse:min-h-11" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Show less" : "Continue reading"}
        </Button>
      )}
      <p className="text-xs text-muted-foreground">
        From the introduction of{" "}
        <a className="underline" href={article.url} target="_blank" rel="noopener noreferrer">
          “{article.title}” on Wikipedia
        </a>
        , under{" "}
        <a className="underline" href={LICENCE_URL} target="_blank" rel="noopener noreferrer">
          CC BY-SA 4.0
        </a>
      </p>
    </section>
  );
}
