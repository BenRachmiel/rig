import { use } from "react";
import { SongContextMenu } from "@/components/library/song-menu";
import { Artwork } from "./artwork";

/** Something listed, with its menu where it can be played. */
export function Playable(props: React.ComponentProps<typeof SongContextMenu>) {
  return use(Artwork).playable ? <SongContextMenu {...props} /> : props.children;
}
