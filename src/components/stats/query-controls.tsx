"use client";

import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { DEFAULT_QUERY, GROUPS, MEASURES, PLAYED, VIEWS, type Query } from "@/lib/stats/query";

const RATINGS = { "": "Any rating", "1": "1 star or more", "2": "2 stars or more", "3": "3 stars or more", "4": "4 stars or more", "5": "5 stars" };
const FAVORITES = { "": "All songs", true: "Favorites only" };

function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function Choose({ label, value, options, onChange }: {
  label: string; value: string; options: Record<string, string>; onChange: (value: string) => void;
}) {
  return (
    <Field label={label}>
      <Select value={value} onValueChange={(v) => v !== null && onChange(String(v))} items={options}>
        <SelectTrigger aria-label={label} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(options).map(([key, text]) => (
            <SelectItem key={key} value={key}>{text}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

function Range({ label, type, from, to, onFrom, onTo }: {
  label: string; type: "date" | "number"; from: string; to: string; onFrom: (v: string) => void; onTo: (v: string) => void;
}) {
  return (
    // Two dates need twice the room of anything else
    <Field label={label} className={type === "date" ? "lg:col-span-2" : undefined}>
      <div className="flex items-center gap-1">
        <Input className="dark:scheme-dark" type={type} aria-label={`${label} from`} placeholder="from" value={from} onChange={(e) => onFrom(e.target.value)} />
        <span className="text-muted-foreground">–</span>
        <Input className="dark:scheme-dark" type={type} aria-label={`${label} to`} placeholder="to" value={to} onChange={(e) => onTo(e.target.value)} />
      </div>
    </Field>
  );
}

const FILTERS = [
  ["genre"], ["artist"], ["format"], ["yearFrom", "yearTo"], ["addedFrom", "addedTo"], ["playsFrom", "playsTo"], ["played"], ["rating"], ["favorites"],
] as const;

/** How many filters narrow the question; a range counts once. */
export const activeFilters = (query: Query) =>
  FILTERS.filter((keys) => keys.some((key) => query[key] !== DEFAULT_QUERY[key])).length;

const anyOf = (label: string, values: string[]) => Object.fromEntries([["", label], ...values.map((v) => [v, v])]);

export function QueryControls({ query, genres, formats, onChange }: {
  query: Query; genres: string[]; formats: string[]; onChange: (change: Partial<Query>) => void;
}) {
  const listing = query.view === "songs";
  // Closed to begin with, so that the answer is on the screen
  const [open, setOpen] = useState(false);
  const active = activeFilters(query);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Choose label="Show as" value={query.view} options={VIEWS} onChange={(view) => onChange({ view: view as Query["view"] })} />
        {!listing && (
          <>
            <Choose label="Count" value={query.measure} options={MEASURES} onChange={(measure) => onChange({ measure: measure as Query["measure"] })} />
            <Choose label="By" value={query.group} options={GROUPS} onChange={(group) => onChange({ group: group as Query["group"] })} />
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <Button variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
          <SlidersHorizontal />
          Filters{active > 0 && ` · ${active}`}
        </Button>
        {query.view === "line" && (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={query.total} onCheckedChange={(total) => onChange({ total })} />
            Running total
          </label>
        )}
      </div>
      {open && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Choose label="Genre" value={query.genre} options={anyOf("Any genre", genres)} onChange={(genre) => onChange({ genre })} />
        <Field label="Artist">
          <Input aria-label="Artist" placeholder="Any artist" value={query.artist} onChange={(e) => onChange({ artist: e.target.value })} />
        </Field>
        <Choose label="Format" value={query.format} options={anyOf("Any format", formats)} onChange={(format) => onChange({ format })} />
        <Range label="Release year" type="number" from={query.yearFrom} to={query.yearTo}
          onFrom={(yearFrom) => onChange({ yearFrom })} onTo={(yearTo) => onChange({ yearTo })} />
        <Range label="Added" type="date" from={query.addedFrom} to={query.addedTo}
          onFrom={(addedFrom) => onChange({ addedFrom })} onTo={(addedTo) => onChange({ addedTo })} />
        <Range label="Plays between" type="date" from={query.playsFrom} to={query.playsTo}
          onFrom={(playsFrom) => onChange({ playsFrom })} onTo={(playsTo) => onChange({ playsTo })} />
        <Choose label="Played" value={query.played} options={PLAYED} onChange={(played) => onChange({ played: played as Query["played"] })} />
        <Choose label="Your rating" value={query.rating} options={RATINGS} onChange={(rating) => onChange({ rating })} />
        <Choose label="Your favorites" value={query.favorites ? "true" : ""} options={FAVORITES} onChange={(v) => onChange({ favorites: v === "true" })} />
      </div>}
    </div>
  );
}
