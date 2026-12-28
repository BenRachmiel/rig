"use client";

import { Button, buttonVariants } from "@/components/ui/button";
import type { Me } from "@/types/api";

/** All that someone without an active account gets to see. */
export function AccountNotice({ me }: { me: Me }) {
  return (
    <main className="flex-1 flex flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-xl font-semibold tracking-tight">
        {me.status === "pending" ? "Waiting for approval" : "Account disabled"}
      </h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        You are signed in as {me.username}.{" "}
        {me.status === "pending" ? "An admin has to approve your account before you can use Rig." : "Ask an admin if this is a mistake."}
      </p>
      <div className="flex gap-2">
        <Button onClick={() => location.reload()}>Check again</Button>
        <a className={buttonVariants({ variant: "secondary" })} href="/oauth2/sign_out">Sign out</a>
      </div>
    </main>
  );
}
