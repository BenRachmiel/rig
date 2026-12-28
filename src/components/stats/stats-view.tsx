"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ListeningView } from "@/components/listening/listening-view";
import { LibraryTab } from "./library-tab";
import { UserPicker } from "./user-picker";

export function StatsView() {
  const tab = useSearchParams().get("tab") === "library" ? "library" : "listening";
  // Whose plays: "" is your own
  const [user, setUser] = useState("");
  return (
    <div className="page">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <h1 className="text-xl font-semibold tracking-tight">Stats</h1>
          <Tabs value={tab} onValueChange={(v) => window.history.replaceState(null, "", v === "library" ? "?tab=library" : window.location.pathname)}>
            <TabsList>
              <TabsTrigger value="listening">Listening</TabsTrigger>
              <TabsTrigger value="library">Library</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <UserPicker value={user} onChange={setUser} />
      </div>
      {tab === "library" ? <LibraryTab user={user} /> : <ListeningView user={user} />}
    </div>
  );
}
