"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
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
import { deleteCluster, saveCluster } from "@/components/discover/helpers";
import { discoverApi, type Clusters } from "@/lib/discover-api";
import type { Suggestion } from "@/lib/discover/suggest";

const NEW = "";

interface Props {
  library: string[];
  clusters: Clusters;
  onSaved: (clusters: Clusters) => void;
}

/** Create, edit or delete named sets of library artists to recommend from. */
export function ClusterDialog({ library, clusters, onSaved }: Props) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(NEW);
  const [name, setName] = useState("");
  const [members, setMembers] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState("");
  const [saving, setSaving] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [finding, setFinding] = useState(false);

  const pick = (key: string) => {
    setEditing(key);
    setName(key);
    setMembers(new Set(clusters[key] ?? []));
  };

  const find = async () => {
    setFinding(true);
    try {
      setSuggestions(await discoverApi.suggestions());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not find clusters");
    } finally {
      setFinding(false);
    }
  };

  /** Load a suggestion into the editor as a new cluster, to adjust and save. */
  const use = (s: Suggestion) => {
    setEditing(NEW);
    setName(s.name);
    setMembers(new Set(s.members));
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
      pick(name.trim());
    }
  };

  const remove = async () => {
    if (await submit(deleteCluster(clusters, editing))) {
      toast.success(`Deleted "${editing}"`);
      pick(NEW);
    }
  };

  const shown = library.filter((a) => a.toLowerCase().includes(filter.toLowerCase()));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="secondary" size="sm" />}>Clusters</DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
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
          <div className="flex items-center justify-between">
            <Label>Suggestions</Label>
            <Button size="sm" variant="secondary" onClick={find} disabled={finding}>
              <Sparkles className="size-3.5" />
              {finding ? "Finding..." : suggestions ? "Find again" : "Find clusters"}
            </Button>
          </div>
          {suggestions &&
            (suggestions.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nothing found yet. Refresh the library first.</p>
            ) : (
              <ul className="max-h-44 overflow-y-auto flex flex-col gap-1.5">
                {suggestions.map((s) => (
                  <li key={s.name} className="rounded-md border px-2.5 py-1.5 flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm truncate">{s.name}</div>
                      <div className="text-xs text-muted-foreground truncate">
                        {s.members.length} artists: {s.members.slice(3, 8).join(", ")}
                        {s.members.length > 8 && "…"}
                      </div>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => use(s)}>
                      Use
                    </Button>
                  </li>
                ))}
              </ul>
            ))}
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="cluster-name">Name</Label>
          <Input id="cluster-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Emo" />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="cluster-filter">Artists ({members.size} selected)</Label>
          <Input id="cluster-filter" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter" />
          <div className="max-h-56 overflow-y-auto rounded-md border p-2 grid grid-cols-1 sm:grid-cols-2 gap-1">
            {shown.map((artist) => (
              <label key={artist} className="flex items-center gap-2 text-sm py-1 min-w-0">
                <Checkbox checked={members.has(artist)} onCheckedChange={(v) => toggle(artist, v === true)} />
                <span className="truncate">{artist}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex justify-between gap-2 pt-2">
          <Button variant="destructive" disabled={editing === NEW || saving} onClick={remove}>
            Delete
          </Button>
          <Button disabled={!name.trim() || members.size === 0 || saving} onClick={save}>
            {saving ? "Saving..." : "Save"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
