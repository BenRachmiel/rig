"use client";

import { useEffect, useState } from "react";
import { ChevronRight, File, Folder, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ingestApi } from "@/lib/ingest-api";
import { reportError } from "@/lib/report-error";
import { cn } from "@/lib/utils";
import type { InboxEntry } from "@/lib/ingest/types";

interface Props {
  /** Folders are read again when this changes. */
  revision: number;
  disabled: boolean;
  onDelete: (path: string) => void;
}

/** Everything in the inbox, scanned or not, one folder at a time. */
export function InboxFiles(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <section className="rounded-xl border p-4">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex items-center gap-1 text-sm font-medium">
        <ChevronRight className={cn("size-4 transition-transform", open && "rotate-90")} />
        Files in the inbox
      </button>
      {open && <Listing dir="" {...props} />}
    </section>
  );
}

function Listing({ dir, ...props }: Props & { dir: string }) {
  const [entries, setEntries] = useState<InboxEntry[] | null>(null);
  useEffect(() => {
    let current = true;
    ingestApi.files(dir).then((found) => current && setEntries(found), reportError("Could not read the inbox"));
    return () => {
      current = false;
    };
  }, [dir, props.revision]);

  if (!entries) return null;
  if (!entries.length) return <p className="py-1 text-xs text-muted-foreground">Empty</p>;
  return (
    <ul className="mt-1 flex flex-col text-sm">
      {entries.map((entry) => (
        <Entry key={entry.path} entry={entry} {...props} />
      ))}
    </ul>
  );
}

function Entry({ entry, ...props }: Props & { entry: InboxEntry }) {
  const [open, setOpen] = useState(false);
  const Icon = entry.dir ? Folder : File;
  return (
    <li>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={!entry.dir}
          aria-expanded={entry.dir ? open : undefined}
          onClick={() => setOpen(!open)}
          className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left enabled:hover:text-foreground"
        >
          <Icon className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="break-all">{entry.name}</span>
        </button>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={"Delete " + entry.path}
          title="Delete"
          disabled={props.disabled}
          onClick={() => props.onDelete(entry.path)}
        >
          <Trash2 />
        </Button>
      </div>
      {open && (
        <div className="pl-5">
          <Listing dir={entry.path} {...props} />
        </div>
      )}
    </li>
  );
}
