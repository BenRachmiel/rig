"use client";

import { memo, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Captions, Music, Search, Settings, User } from "lucide-react";
import { useLibrarySearch } from "@/components/library/search-results";
import { SongContextMenu, songsIn } from "@/components/library/song-menu";
import { pageOf, songAt, useTextHits } from "@/components/library/text-hits";
import { Kbd } from "@/components/ui/kbd";
import { Skeleton } from "@/components/ui/skeleton";
import { useLoaded } from "@/hooks/use-loaded";
import { useMac } from "@/hooks/use-mac";
import { albumIdHref, libraryHref } from "@/lib/album-path";
import { reverbApi } from "@/lib/reverb-api";
import { cn } from "@/lib/utils";
import { useLibraryStore } from "@/stores/library-store";
import { useNavStore } from "@/stores/nav-store";
import type { SongID3 } from "@/types/api";
import { thumb } from "./parts";
import { PlaceButton } from "./place-button";
import { usePlaces } from "./places";
import { LABEL } from "@/components/ui/border-label";
import { Rise, RiseAction } from "./rise";

const RECENT = 2;
/** Of each kind of result. The library shows the rest. */
const SHOWN = 4;
const ROW = "relative flex h-[38px] w-full shrink-0 items-center gap-3 rounded-lg px-2.5 text-left text-sm";

const loadRecent = () => reverbApi.getAlbumList("recent", RECENT);

interface Entry {
  id: string;
  group: string;
  image: React.ReactNode;
  name: string;
  about?: string;
  /** The words it was found by, shown instead of `about`. */
  lyric?: string | null;
  here?: boolean;
  href?: string;
  /** `href` is one of the app's places, not a thing in the library. */
  place?: boolean;
  /** What choosing it does, before going to `href` if it has one. */
  act?: () => void;
  menu?: Omit<React.ComponentProps<typeof SongContextMenu>, "children">;
}

/** Takes up as much of a row as an icon does. */
const cover = (of: Pick<SongID3, "coverArt">) => <span className="-mx-1 shrink-0 *:block *:size-[26px]">{thumb(of)}</span>;

interface SearchPanelProps {
  onClose: () => void;
  /** Where the line has no room for their button. */
  onLyrics?: () => void;
}

/** Everywhere there is to go, and everything in the library, from one field and the keyboard. */
export const SearchPanel = memo(function SearchPanel({ onClose, onLyrics }: SearchPanelProps) {
  const input = useRef<HTMLInputElement>(null);
  const list = useId();
  const mac = useMac();
  const [typed, setTyped] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  /** The menu key was pressed: the event that comes of it is for the entry, not for the field. */
  const menuKey = useRef(false);
  const query = typed.trim();
  const { main, rest } = usePlaces();
  const openSettings = useNavStore((s) => s.openSettings);
  const recent = useLoaded(loadRecent);
  const { results, found, searching, upToDate } = useLibrarySearch(query);
  const text = useTextHits(query, results?.songs ?? []);

  // Whatever had the keyboard gets it back, unless something else was given it
  useEffect(() => {
    const before = document.activeElement;
    input.current?.focus();
    return () => {
      if (document.activeElement === document.body && before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, []);

  const places: Entry[] = [
    ...[...main, ...rest].map(({ href, label, hint, icon: Icon, here }) => ({ id: href, name: label, about: hint, image: <Icon />, href, place: true, here })),
    ...(onLyrics ? [{ id: "lyrics", name: "Lyrics", about: "Of what is on", image: <Captions />, act: onLyrics }] : []),
    { id: "settings", name: "Settings", about: "Theme, playback", image: <Settings />, act: openSettings },
  ].map((place) => ({ ...place, group: "Places" }));

  const idle = (): Entry[] => [
    ...places,
    ...(recent.data ?? []).map((a) => ({
      id: a.id, group: "Recent", name: a.name, about: `Album · ${a.artist}`, image: cover(a), href: albumIdHref(a.id),
      menu: { album: true, songs: songsIn(a.id), title: a.name },
    })),
  ];
  const matching = (): Entry[] => [
    ...places.filter((p) => p.name.toLowerCase().startsWith(query.toLowerCase())),
    ...(results?.artists ?? []).slice(0, SHOWN).map((a) => ({
      id: `artist-${a.id}`, group: "Artists", name: a.name, image: <User />, href: libraryHref(a.name),
      about: `${a.albumCount} ${a.albumCount === 1 ? "album" : "albums"}`,
    })),
    ...(results?.albums ?? []).slice(0, SHOWN).map((a) => ({
      id: a.id, group: "Albums", name: a.name, about: a.artist, image: cover(a), href: albumIdHref(a.id),
      menu: { album: true, songs: songsIn(a.id), title: a.name },
    })),
    ...(results?.songs ?? []).slice(0, SHOWN).map((s) => ({
      id: s.id, group: "Songs", name: s.title, about: `${s.artist} · ${s.album}`, image: cover(s), href: albumIdHref(s.albumId),
      menu: { songs: songsIn(s.albumId, s.id), title: s.title },
    })),
    ...(text?.hits ?? []).slice(0, SHOWN).map((h) => ({
      id: h.path, group: "In lyrics and tags", name: h.title, about: h.artist, lyric: h.lyric, image: <Music />, href: pageOf(h.path),
      menu: { songs: songAt(h), title: h.title },
    })),
    {
      id: "all", group: "Library", name: `Search for “${query}”`, image: <Search />, href: "/library", place: true,
      act: () => {
        const { setQuery, setScrollTop } = useLibraryStore.getState();
        setQuery(query);
        setScrollTop(0);
      },
    },
  ];
  const entries = query ? matching() : idle();
  const at = Math.max(0, entries.findIndex((e) => e.id === picked));
  const rowId = (index: number) => `${list}-${index}`;
  const row = (index: number) => document.getElementById(rowId(index));

  const onKeyDown = (e: React.KeyboardEvent) => {
    menuKey.current = e.key === "ContextMenu" || (e.shiftKey && e.key === "F10");
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      // Faster than the search: what is on top was found by an earlier query, so the library is to answer this one
      const outdated = query && !upToDate && picked === null && entries[at].group !== "Places";
      row(outdated ? entries.length - 1 : at)?.click();
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const next = (at + (e.key === "ArrowDown" ? 1 : -1) + entries.length) % entries.length;
    setPicked(entries[next].id);
    // The first one with its heading
    row(next)?.scrollIntoView({ block: next === 0 ? "end" : "nearest" });
  };
  const onContextMenu = (e: React.MouseEvent) => {
    if (!menuKey.current) return;
    menuKey.current = false;
    e.preventDefault();
    const el = row(at);
    if (!el || !entries[at].menu) return;
    const { left, bottom } = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: left, clientY: bottom }));
  };

  return (
    <Rise
      role="dialog"
      label="Search"
      detail="Go to"
      actions={<RiseAction onClick={onClose} aria-label="Close">Esc</RiseAction>}
      // As high whatever is found, or the field would move as one types
      className="left-6 h-[min(33.25rem,calc(100dvh-6.5rem))] w-[min(35rem,calc(100vw-3rem))]"
    >
      <label className="flex h-[50px] shrink-0 items-center gap-3 border-b px-2.5 text-muted-foreground">
        <Search className="size-[18px] shrink-0 stroke-[1.75]" />
        <input
          ref={input}
          value={typed}
          onChange={(e) => { setTyped(e.target.value); setPicked(null); }}
          onKeyDown={onKeyDown}
          onContextMenu={onContextMenu}
          role="combobox"
          aria-label="Search or go to"
          aria-expanded
          aria-controls={list}
          aria-activedescendant={rowId(at)}
          autoComplete="off"
          spellCheck={false}
          placeholder="Search names, lyrics, genres, years, or go to…"
          className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
        />
      </label>
      <div
        id={list}
        role="listbox"
        aria-label="Places and results"
        // A press on an entry leaves the keyboard with the field
        onMouseDown={(e) => e.preventDefault()}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-1 [&_svg]:shrink-0 [&_svg]:stroke-[1.75]"
      >
        {entries.map((entry, i) => (
          <div key={entry.id} role="presentation">
            {entry.group !== entries[i - 1]?.group && <Heading>{entry.group}</Heading>}
            <Row
              id={rowId(i)}
              entry={entry}
              query={query}
              selected={i === at}
              onPoint={() => { if (i !== at) setPicked(entry.id); }}
              onChoose={() => { onClose(); entry.act?.(); }}
            />
          </div>
        ))}
        {!query && !recent.data && !recent.error && (
          <>
            <Heading>Recent</Heading>
            {Array.from({ length: RECENT }, (_, i) => (
              <div key={i} className={ROW}><Skeleton className="-mx-1 size-[26px] rounded-[4px]" /><Skeleton className="h-3 w-40" /></div>
            ))}
          </>
        )}
        <p role="status" className="px-2.5 py-3 text-xs text-muted-foreground empty:hidden">
          {query && (searching ? "Searching…" : text?.indexing ? "Still indexing, so some matches may be missing." : text && !found && !text.hits.length && "Nothing in the library matches.")}
        </p>
      </div>
      <div aria-hidden className={cn(LABEL, "flex shrink-0 items-center gap-5 border-t px-2.5 pt-3 tracking-widest text-muted-foreground")}>
        <span className="flex items-center gap-1.5"><Kbd>↑</Kbd><Kbd>↓</Kbd>Move</span>
        <span className="flex items-center gap-1.5"><Kbd>↵</Kbd>Open</span>
        {!mac && <span className="flex items-center gap-1.5"><Kbd>Shift F10</Kbd>Its menu</span>}
      </div>
    </Rise>
  );
});

function Heading({ children }: { children: React.ReactNode }) {
  return <div role="presentation" className={cn(LABEL, "px-2.5 pt-3 pb-1.5 text-muted-foreground")}>{children}</div>;
}

interface RowProps {
  id: string;
  entry: Entry;
  query: string;
  selected: boolean;
  onPoint: () => void;
  onChoose: () => void;
}

function Row({ id, entry: { image, name, about, lyric, here, href, place, menu }, query, selected, onPoint, onChoose }: RowProps) {
  const props = {
    id,
    role: "option",
    "aria-selected": selected,
    tabIndex: -1,
    onMouseMove: onPoint,
    onClick: onChoose,
    className: cn(ROW, "data-popup-open:bg-accent [&>svg]:size-[17px] [&>svg]:text-muted-foreground", selected && "bg-accent"),
    children: (
      <>
        {here && <span className="absolute inset-y-2.5 left-0 w-0.5 bg-foreground" />}
        {image}
        <span className="max-w-[60%] min-w-[92px] shrink-0 truncate"><Marked text={name} query={query} /></span>
        {lyric
          ? <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground italic">{lyric}</span>
          : <span className="min-w-0 flex-1 truncate font-mono text-[11px] tracking-[0.04em] text-muted-foreground uppercase">{about}</span>}
        {(selected || here) && (
          <span className={cn(LABEL, "flex shrink-0 items-center gap-1.5 text-muted-foreground")}>{selected ? <>Open <Kbd>↵</Kbd></> : "Here"}</span>
        )}
      </>
    ),
  };
  const row = !href ? <button {...props} /> : place ? <PlaceButton href={href} {...props} /> : <Link href={href} {...props} />;
  return menu ? <SongContextMenu {...menu}>{row}</SongContextMenu> : row;
}

/** Text with what was typed set off in it. */
function Marked({ text, query }: { text: string; query: string }) {
  const at = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (at < 0) return text;
  const end = at + query.length;
  return <>{text.slice(0, at)}<b className="font-semibold">{text.slice(at, end)}</b>{text.slice(end)}</>;
}
