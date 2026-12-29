"use client";

import { redirect } from "next/navigation";
import { Accounts } from "@/components/credentials/accounts";
import { useIsAdmin } from "@/hooks/use-me";

/** A listener's keys. Admins have theirs with everyone's. */
export default function CredentialsPage() {
  if (useIsAdmin()) redirect("/admin");
  return <div className="page"><Accounts /></div>;
}
