"use client";

import { useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import * as libraryApi from "@/lib/library-api";
import { cn } from "@/lib/utils";

export type Picked = Awaited<ReturnType<typeof libraryApi.lyricsAt>>;

interface Props {
  file: string;
  artist: string;
  title: string;
  disabled: boolean;
  onPicked: (picked: Picked) => void;
}

/** For a song whose lyrics were not found, or are the wrong ones: find it on LRCLIB and paste its link. */
export function LyricsLink({ file, artist, title, disabled, onPicked }: Props) {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const picked = await libraryApi.lyricsAt(file, link);
      if (picked.lyrics.text) {
        onPicked(picked);
        setOpen(false);
        setLink("");
      } else {
        setError("LRCLIB has no lyrics on that track");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  if (!open) {
    return (
      <Button variant="ghost" size="sm" className="-my-1 shrink-0 pointer-coarse:min-h-11" disabled={disabled} onClick={() => setOpen(true)} aria-label={`Use a link for ${title}`}>
        Use a link
      </Button>
    );
  }
  return (
    <form onSubmit={load} className="mt-1 flex basis-full flex-wrap items-center gap-2">
      <Input
        autoFocus
        value={link}
        onChange={(e) => setLink(e.target.value)}
        placeholder="https://lrclib.net/tracks/…"
        aria-label={`LRCLIB link for ${title}`}
        aria-invalid={!!error}
        inputMode="url"
        className="flex-1 max-sm:basis-full"
      />
      <Button type="submit" variant="outline" className="pointer-coarse:min-h-10" disabled={disabled || loading || !link.trim()}>
        {loading ? <Loader2 className="size-4 animate-spin" aria-label="Loading" /> : "Load"}
      </Button>
      <a
        href={`https://lrclib.net/search/${encodeURIComponent(`${artist} ${title}`)}`}
        target="_blank"
        rel="noreferrer"
        className={cn(buttonVariants({ variant: "ghost" }), "gap-1.5 pointer-coarse:min-h-10")}
      >
        Search LRCLIB
        <ExternalLink className="size-3.5" />
      </a>
      {error && <p role="alert" className="basis-full text-xs text-destructive">{error}</p>}
    </form>
  );
}
