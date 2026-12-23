"use client";

import { useRef, useState } from "react";
import { EyeOff, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { atLinkageFloor, deleteCluster, nameTaken, nextLinkage, saveCluster } from "@/components/discover/helpers";
import { discoverApi, type Clusters } from "@/lib/discover-api";
import type { Suggestion } from "@/lib/discover/suggest";

const NEW = "";

interface Props {
  library: string[];
  clusters: Clusters;
  onSaved: (clusters: Clusters) => void;
}

/** Create, edit or delete named sets of library artists to recommend from, with suggestions to start from. */
export function ClusterDialog({ library, clusters, onSaved }: Props) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(NEW);
  const [name, setName] = useState("");
  const [members, setMembers] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState("");
  const [saving, setSaving] = useState(false);

  // Suggestions live only as long as this dialog does: hiding one is temporary.
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [hidden, setHidden] = useState<Suggestion[]>([]);
  const [linkage, setLinkage] = useState<number | null>(null);
  const [using, setUsing] = useState<Suggestion | null>(null);
  const [finding, setFinding] = useState(false);
  const editor = useRef<HTMLDivElement>(null);

  const pick = (key: string) => {
    setEditing(key);
    setName(key);
    setMembers(new Set(clusters[key] ?? []));
  };

  /** Artists already in a saved cluster are never suggested again. */
  const clustered = () => Object.values(clusters).flat();

  const find = async () => {
    setFinding(true);
    try {
      const result = await discoverApi.suggestions({ skip: clustered() });
      setSuggestions(result.suggestions);
      setHidden([]);
      setLinkage(result.linkage);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not find clusters");
    } finally {
      setFinding(false);
    }
  };

  /** Look for looser groups among the artists that are in no saved, shown or hidden cluster. */
  const findMore = async () => {
    if (!suggestions || linkage === null) return;
    setFinding(true);
    try {
      const taken = [...clustered(), ...[...suggestions, ...hidden].flatMap((s) => s.members)];
      const result = await discoverApi.suggestions({ linkage: nextLinkage(linkage), skip: taken });
      setLinkage(result.linkage);
      if (result.suggestions.length === 0) {
        toast.info(atLinkageFloor(result.linkage) ? "No more groups to find" : "Nothing new yet; try again for a looser search");
      } else {
        setSuggestions([...suggestions, ...result.suggestions]);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not find more clusters");
    } finally {
      setFinding(false);
    }
  };

  /** Load a suggestion into the editor as a new cluster, to adjust and save. */
  const use = (s: Suggestion) => {
    setEditing(NEW);
    setName(s.name);
    setMembers(new Set(s.members));
    setUsing(s);
    editor.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const hide = (s: Suggestion) => {
    setSuggestions((list) => list && list.filter((x) => x !== s));
    setHidden((list) => [...list, s]);
  };

  const showHidden = () => {
    setSuggestions((list) => [...(list ?? []), ...hidden]);
    setHidden([]);
  };

  const toggle = (artist: string, on: boolean) =>
    setMembers((prev) => {
      const next = new Set(prev);
      if (on) next.add(artist);
      else next.delete(artist);
      return next;
    });

  const submit = async (next: Clusters) => {
    setSaving(true);
    try {
      const saved = await discoverApi.saveClusters(next);
      onSaved(saved.clusters);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save clusters");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const save = async () => {
    if (await submit(saveCluster(clusters, editing === NEW ? null : editing, name, [...members]))) {
      toast.success(`Saved "${name.trim()}"`);
      if (using) setSuggestions((list) => list && list.filter((x) => x !== using));
      setUsing(null);
      // Not pick(): `clusters` still lacks this one, and `members` already matches it
      setEditing(name.trim());
      setName(name.trim());
    }
  };

  const remove = async () => {
    if (await submit(deleteCluster(clusters, editing))) {
      toast.success(`Deleted "${editing}"`);
      pick(NEW);
    }
  };

  const taken = nameTaken(clusters, editing === NEW ? null : editing, name);

  // Members whose folder has gone are listed too, so they can be unticked.
  const known = new Set(library);
  const gone = [...members].filter((a) => !known.has(a));
  const shown = [...gone, ...library].filter((a) => a.toLowerCase().includes(filter.toLowerCase()));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="secondary" size="sm" />}>Clusters</DialogTrigger>
      {/* One column pinned to the card's width, or long names stretch the grid past the card's edge. */}
      <DialogContent className="max-h-[85vh] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Clusters</DialogTitle>
        </DialogHeader>

        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant={editing === NEW ? "default" : "secondary"} onClick={() => pick(NEW)}>
            New
          </Button>
          {Object.keys(clusters).map((key) => (
            <Button key={key} size="sm" variant={editing === key ? "default" : "secondary"} onClick={() => pick(key)}>
              {key}
            </Button>
          ))}
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <Label>Suggestions</Label>
            <div className="flex gap-1.5">
              {suggestions && (
                <Button size="sm" variant="ghost" onClick={find} disabled={finding}>
                  Start over
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                onClick={suggestions ? findMore : find}
                disabled={finding || (suggestions !== null && linkage !== null && atLinkageFloor(linkage))}
              >
                <Sparkles className="size-3.5" />
                {finding ? "Finding..." : suggestions ? "Find more" : "Find clusters"}
              </Button>
            </div>
          </div>

          {suggestions &&
            (suggestions.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {hidden.length > 0
                  ? "All suggestions are hidden."
                  : "Nothing found. Refresh the library first, or try Find more."}
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {suggestions.map((s) => (
                  <li key={s.name} className="rounded-md border px-2.5 py-1.5 flex items-center gap-1.5">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm truncate">{s.name}</div>
                      <div className="text-xs text-muted-foreground truncate">
                        {s.members.length} artists: {s.members.slice(3, 9).join(", ")}
                        {s.members.length > 9 && "…"}
                      </div>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => use(s)}>
                      Use
                    </Button>
                    <Button size="icon-sm" variant="ghost" aria-label={`Hide ${s.name}`} onClick={() => hide(s)}>
                      <X className="size-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            ))}

          {hidden.length > 0 && (
            <button
              type="button"
              onClick={showHidden}
              className="flex items-center gap-1.5 self-start text-xs text-muted-foreground hover:text-foreground"
            >
              <EyeOff className="size-3.5" />
              {hidden.length} hidden. Show again
            </button>
          )}
        </div>

        <div ref={editor} className="flex scroll-mt-2 flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="cluster-name">Name</Label>
            <Input id="cluster-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Emo" aria-invalid={taken} />
            {taken && <p className="text-xs text-destructive">A cluster with this name already exists.</p>}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="cluster-filter">Artists ({members.size} selected)</Label>
            <Input id="cluster-filter" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter" />
            <div className="max-h-56 overflow-y-auto rounded-md border p-2 grid grid-cols-1 sm:grid-cols-2 gap-1">
              {shown.map((artist) => (
                <label key={artist} className="flex items-center gap-2 text-sm py-1 min-w-0">
                  <Checkbox checked={members.has(artist)} onCheckedChange={(v) => toggle(artist, v === true)} />
                  <span className="truncate">{artist}</span>
                  {!known.has(artist) && <span className="shrink-0 text-xs text-muted-foreground">not in library</span>}
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="flex justify-between gap-2 pt-2">
          <Button variant="destructive" disabled={editing === NEW || saving} onClick={remove}>
            Delete
          </Button>
          <Button disabled={!name.trim() || taken || members.size === 0 || saving} onClick={save}>
            {saving ? "Saving..." : "Save"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
