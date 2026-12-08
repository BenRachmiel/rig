"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { reverbApi } from "@/lib/reverb-api";
import { albumHref } from "@/lib/album-path";

/** Turns a preamp album id into the folder-based album page. */
export default function LibraryAlbumRedirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    reverbApi
      .getAlbum(decodeURIComponent(id))
      .then((album) => {
        const href = albumHref(album.song[0]?.path ?? "");
        if (href) router.replace(href);
        else setError("This album is not in an Artist/Album folder.");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to open album"));
  }, [id, router]);

  return (
    <div className="flex flex-col items-center gap-3 p-8 text-sm text-muted-foreground">
      {error ? (
        <>
          <p>{error}</p>
          <Link href="/library" className="underline">Back to Library</Link>
        </>
      ) : (
        <Loader2 className="size-5 animate-spin" />
      )}
    </div>
  );
}
