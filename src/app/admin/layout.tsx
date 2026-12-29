import type { Metadata } from "next";
import { AdminTabs } from "@/components/admin/admin-tabs";

export const metadata: Metadata = { title: "Admin" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="page flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">Admin</h1>
        <AdminTabs />
      </div>
      {children}
    </div>
  );
}
