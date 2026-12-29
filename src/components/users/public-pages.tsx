"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { reportError } from "@/lib/report-error";
import { shareApi } from "@/lib/share-api";
import type { User } from "@/types/api";
import type { ListedPage } from "@/types/public-stats";
import { longDate } from "@/lib/listening-format";
import { pagePath } from "@/lib/public-path";

/** Every public listening page, for admins to see and remove. `users` changing asks again. */
export function PublicPages({ users }: { users: User[] }) {
  const [pages, setPages] = useState<ListedPage[]>([]);
  const [removing, setRemoving] = useState<ListedPage | null>(null);

  useEffect(() => {
    shareApi.list().then((r) => setPages(r.pages), reportError("Could not list public pages"));
  }, [users]);

  if (pages.length === 0) return null;
  const owner = (page: ListedPage) => users.find((u) => u.id === page.userId)?.name ?? "a removed user";

  return (
    <section className="mb-8">
      <h2 className="text-xl font-semibold tracking-tight">Public pages</h2>
      <p className="text-sm text-muted-foreground mb-4">Listening stats that anyone with the link can see.</p>
      <ul className="border-y divide-y">
        {pages.map((page) => (
          <li key={page.token} className="flex flex-wrap items-center gap-3 py-4">
            <div className="flex-1 min-w-40">
              <a href={pagePath(page.token)} target="_blank" className="font-medium break-words underline underline-offset-3">
                {page.name}
              </a>
              <div className="text-xs text-muted-foreground">{owner(page)} · as of {longDate(page.asOf)}</div>
            </div>
            <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setRemoving(page)}>
              Remove
            </Button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Remove the page "${removing?.name}"`}
        description="Its link stops working. The account and its plays are not touched."
        confirmLabel="Remove"
        onConfirm={() => {
          if (!removing) return;
          shareApi.remove(removing.token).then(
            () => setPages((all) => all.filter((p) => p.token !== removing.token)),
            reportError("Could not remove"),
          );
        }}
      />
    </section>
  );
}
