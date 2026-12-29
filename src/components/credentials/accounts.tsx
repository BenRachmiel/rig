"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { preampApi } from "@/lib/preamp-api";
import { CredentialTable } from "@/components/credentials/credential-table";
import { CreateCredentialDialog } from "@/components/credentials/create-dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PublicPages } from "@/components/users/public-pages";
import { UserList } from "@/components/users/user-list";
import { useMe } from "@/hooks/use-me";
import { Skeleton } from "@/components/ui/skeleton";
import type { Credential, User } from "@/types/api";
import { reportError } from "@/lib/report-error";

/** The filter that shows every user's keys; the others are `user:<name>`. */
const EVERYONE = "everyone";

/** Your keys; for admins, also the accounts and everyone's keys. */
export function Accounts() {
  const me = useMe();
  const admin = me?.admin ?? false;
  const [users, setUsers] = useState<User[]>([]);
  /** Whose keys an admin is looking at; their own until they choose. */
  const [filter, setFilter] = useState<string | null>(null);
  const keysHeading = useRef<HTMLDivElement>(null);
  const [credentials, setCredentials] = useState<Credential[]>([]);
  const [loading, setLoading] = useState(true);
  const [revokeId, setRevokeId] = useState<string | null>(null);

  const fetchCredentials = useCallback(async () => {
    // Asking before it is known would race the admin's answer with a listener's
    if (!me) return;
    try {
      const [keys, accounts] = await Promise.all([
        preampApi.listCredentials(admin),
        admin ? preampApi.listUsers() : [],
      ]);
      setCredentials(keys);
      setUsers(accounts);
    } catch (e) {
      reportError("Could not load credentials")(e);
    } finally {
      setLoading(false);
    }
  }, [me, admin]);

  useEffect(() => {
    fetchCredentials();
  }, [fetchCredentials]);

  const handleRenew = async (id: string) => {
    await preampApi.renewCredential(id).then(fetchCredentials, reportError("Could not renew"));
  };

  const handleRevoke = (id: string) => {
    setRevokeId(id);
  };

  const confirmRevoke = async () => {
    if (!revokeId) return;
    setRevokeId(null);
    await preampApi.deleteCredential(revokeId).then(fetchCredentials, reportError("Could not revoke"));
  };

  const mine = `user:${me?.id}`;
  const chosen = filter ?? mine;
  const shown = !admin || chosen === EVERYONE ? credentials : credentials.filter((c) => `user:${c.userId}` === chosen);
  const filters: Record<string, string> = {
    [mine]: "My keys",
    [EVERYONE]: "Everyone's keys",
    ...Object.fromEntries(users.filter((u) => u.id !== me?.id).map((u) => [`user:${u.id}`, u.name])),
  };
  const keyCounts = new Map<string, number>();
  for (const c of credentials) keyCounts.set(c.userId, (keyCounts.get(c.userId) ?? 0) + 1);
  // Alone on the page for listeners
  const KeysHeading = admin ? "h2" : "h1";
  const revoking = credentials.find((c) => c.id === revokeId);

  return (
    <div>
      {admin && (
        <section className="mb-8">
          <h2 className="text-lg font-semibold tracking-tight">Users</h2>
          <p className="text-sm text-muted-foreground mb-4">
            Listeners play music and keep their own stars, playlists and keys. Admins can also change the library and manage listeners.
          </p>
          <UserList
            users={users}
            keys={keyCounts}
            onChange={fetchCredentials}
            onShowKeys={(id) => {
              setFilter(`user:${id}`);
              keysHeading.current?.scrollIntoView({ behavior: "smooth" });
            }}
          />
        </section>
      )}
      {admin && <PublicPages users={users} />}

      <div ref={keysHeading} className="flex items-center justify-between mb-6">
        <div>
          <KeysHeading className="text-lg font-semibold tracking-tight">Keys</KeysHeading>
          <p className="text-sm text-muted-foreground">For Subsonic apps to sign in with</p>
        </div>
        <div className="flex items-center gap-2">
          {admin && (
            <Select value={chosen} onValueChange={(v: string | null) => v && setFilter(v)} items={filters}>
              <SelectTrigger aria-label="Whose keys">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(filters).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <CreateCredentialDialog onCreated={fetchCredentials} />
        </div>
      </div>

      {loading ? (
        <div className="border-y">
          <div className="flex flex-col gap-3 py-4">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="flex items-center justify-between">
                <div className="flex flex-col gap-1.5">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-48" />
                </div>
                <Skeleton className="h-7 w-16" />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <CredentialTable
          credentials={shown}
          owner={me?.id}
          revocable={(c) => c.userId === me?.id || users.some((u) => u.id === c.userId && !u.locked)}
          showOwner={admin && chosen !== mine}
          onRenew={handleRenew}
          onRevoke={handleRevoke}
        />
      )}

      <ConfirmDialog
        open={revokeId !== null}
        onOpenChange={(open) => !open && setRevokeId(null)}
        title="Revoke credential"
        description={
          revoking && revoking.userId !== me?.id
            ? `Revoke ${revoking.username}'s credential "${revoking.client_name}"? Their clients using it will lose access.`
            : "Revoke this credential? Connected clients will lose access."
        }
        confirmLabel="Revoke"
        onConfirm={confirmRevoke}
      />
    </div>
  );
}
