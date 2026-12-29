import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Asks for a playlist's name. */
export function NameForm({ label, initial = "", action, busy, onSubmit }: {
  label: string;
  initial?: string;
  action: string;
  busy?: boolean;
  onSubmit: (name: string) => void;
}) {
  const [name, setName] = useState(initial);
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onSubmit(name.trim());
      }}
    >
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={label} aria-label={label} className="pointer-coarse:h-11" />
      <Button type="submit" className="pointer-coarse:h-11" disabled={busy || !name.trim()}>{action}</Button>
    </form>
  );
}
