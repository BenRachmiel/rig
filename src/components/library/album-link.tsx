"use client";

import { useRouter } from "next/navigation";
import { albumIdHref } from "@/lib/album-path";
import { findAlbumId } from "@/lib/library-api";
import { reportError } from "@/lib/report-error";

/** For an album known only by its tags: preamp's id leads to the folder it is in. */
export function AlbumLink({ artist, album }: { artist: string; album: string }) {
  const router = useRouter();
  const open = () =>
    findAlbumId(artist, album).then(
      (id) => router.push(albumIdHref(id)),
      reportError("Could not open the album"),
    );

  return (
    <button type="button" className="hover:underline" onClick={open}>
      {album}
    </button>
  );
}
