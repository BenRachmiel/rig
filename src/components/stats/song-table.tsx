import { SongContextMenu, songsIn } from "@/components/library/song-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { albumIdHref } from "@/lib/album-path";
import type { Answer } from "@/lib/stats/query";
import Link from "next/link";

/** How many songs are listed; the rest are only counted. */
const MOST = 200;

export function SongTable({ songs, plays }: { songs: Answer["songs"]; plays: boolean }) {
  return (
    <div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Title</TableHead>
            <TableHead>Artist</TableHead>
            <TableHead className="hidden md:table-cell">Album</TableHead>
            <TableHead className="hidden md:table-cell">Year</TableHead>
            {plays && <TableHead className="text-right">Plays</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {songs.slice(0, MOST).map((s) => (
            <SongContextMenu key={s.id} title={s.title} songs={songsIn(s.albumId ?? "", s.id)}>
              <TableRow>
                <TableCell className="max-w-40 truncate md:max-w-72">{s.title}</TableCell>
                <TableCell className="max-w-32 truncate text-muted-foreground md:max-w-56">{s.artist}</TableCell>
                <TableCell className="hidden max-w-56 truncate text-muted-foreground md:table-cell">
                  {s.albumId ? <Link href={albumIdHref(s.albumId)} className="hover:text-foreground">{s.album}</Link> : s.album}
                </TableCell>
                <TableCell className="hidden text-muted-foreground md:table-cell">{s.year || ""}</TableCell>
                {plays && <TableCell className="text-right font-mono tabular-nums">{s.plays}</TableCell>}
              </TableRow>
            </SongContextMenu>
          ))}
        </TableBody>
      </Table>
      {songs.length > MOST && <p className="mt-2 text-xs text-muted-foreground">First {MOST} of {songs.length.toLocaleString()} songs.</p>}
    </div>
  );
}
