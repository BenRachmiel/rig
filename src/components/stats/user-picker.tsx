"use client";

import { useEffect, useState } from "react";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox";
import { useMe } from "@/hooks/use-me";
import { preampApi } from "@/lib/preamp-api";
import { reportError } from "@/lib/report-error";
import type { User } from "@/types/api";

export interface Choice {
  value: string;
  label: string;
}

/** Everybody first, then yourself, then the others by name. */
export function choices(users: Pick<User, "id" | "name">[], myId: string): Choice[] {
  const rank = (u: Pick<User, "id">) => (u.id === myId ? 0 : 1);
  return [
    { value: "all", label: "Everybody" },
    ...[...users]
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
      .map((u) => ({ value: u.id, label: u.id === myId ? `${u.name} (you)` : u.name })),
  ];
}

/** Whose plays to show, for admins; others only ever see their own. */
export function UserPicker({ value, onChange }: { value: string; onChange: (user: string) => void }) {
  const me = useMe();
  const [users, setUsers] = useState<User[] | null>(null);
  const admin = me?.admin ?? false;

  useEffect(() => {
    if (admin) preampApi.listUsers().then(setUsers).catch(reportError("Could not list users"));
  }, [admin]);

  if (!me || !users) return null;
  const items = choices(users, me.id);
  const selected = items.find((c) => c.value === (value || me.id)) ?? null;
  return (
    <Combobox items={items} value={selected} onValueChange={(c: Choice | null) => c && onChange(c.value === me.id ? "" : c.value)}>
      <ComboboxInput aria-label="Whose plays" placeholder="Search users" className="w-52" />
      <ComboboxContent>
        <ComboboxEmpty>No such user</ComboboxEmpty>
        <ComboboxList>
          {(c: Choice) => (
            <ComboboxItem key={c.value} value={c}>
              {c.label}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
