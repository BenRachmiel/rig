"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { preampApi } from "@/lib/preamp-api";
import { relativeTime } from "@/lib/time";
import { reportError } from "@/lib/report-error";
import type { Role, User } from "@/types/api";

const ROLES: Record<Role, string> = { listener: "Listener", admin: "Admin" };

export default function UsersPage() {
  const [users, setUsers] = useState<User[] | null>(null);
  const [removing, setRemoving] = useState<User | null>(null);
  /** Roles picked for accounts not yet approved. */
  const [picked, setPicked] = useState<Record<string, Role>>({});

  const load = useCallback(() => preampApi.listUsers().then(setUsers, reportError("Could not load users")), []);
  useEffect(() => {
    load();
  }, [load]);

  const change = (user: User, to: Parameters<typeof preampApi.updateUser>[1]) =>
    preampApi.updateUser(user.id, to).then(load, reportError(`Could not change ${user.name}`));

  return (
    <div className="max-w-4xl mx-auto px-6 py-6">
      <h1 className="text-xl font-semibold tracking-tight">Users</h1>
      <p className="text-sm text-muted-foreground mb-6">
        Listeners play music and keep their own stars, playlists and keys. Admins can also change the library and manage users.
      </p>

      {users === null ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <ul className="rounded-lg border divide-y">
          {users.map((user) => (
            <li key={user.id} className="flex flex-wrap items-center gap-3 p-4">
              <div className="flex-1 min-w-40">
                <div className="flex items-center gap-2 font-medium">
                  {user.name}
                  {user.status !== "active" && (
                    <Badge variant={user.status === "pending" ? "default" : "outline"}>{user.status}</Badge>
                  )}
                </div>
                <div className="text-xs text-muted-foreground">
                  {[user.email, `joined ${relativeTime(user.createdAt)}`].filter(Boolean).join(" · ")}
                </div>
              </div>

              <Select
                value={user.status === "pending" ? (picked[user.id] ?? user.role) : user.role}
                onValueChange={(role: Role | null) => {
                  if (!role) return;
                  if (user.status === "pending") setPicked((p) => ({ ...p, [user.id]: role }));
                  else change(user, { role });
                }}
                items={ROLES}
                disabled={user.locked}
              >
                <SelectTrigger aria-label={`Role of ${user.name}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(ROLES).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {!user.locked && (
                <div className="flex gap-2">
                  {user.status === "active" ? (
                    <Button variant="secondary" size="sm" onClick={() => change(user, { status: "disabled" })}>
                      Disable
                    </Button>
                  ) : (
                    <Button size="sm" onClick={() => change(user, { status: "active", role: picked[user.id] ?? user.role })}>
                      {user.status === "pending" ? "Approve" : "Enable"}
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setRemoving(user)}>
                    Remove
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Remove ${removing?.name}`}
        description="This deletes their stars, ratings, playlists, play history and keys, for good. To only keep them out, disable them instead."
        confirmLabel="Remove"
        onConfirm={() => {
          if (removing) preampApi.deleteUser(removing.id).then(load, reportError("Could not remove"));
        }}
      />
    </div>
  );
}
