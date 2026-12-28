"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { preampApi } from "@/lib/preamp-api";
import type { Credential } from "@/types/api";

/** Expiry choices: the value sent to the API and the label shown. */
const TTLS = [
  ["1h", "1 hour"],
  ["24h", "24 hours"],
  ["168h", "7 days"],
  ["720h", "30 days"],
  ["0", "Never"],
] as const;

const NO_LIMITS = { no_history: false, read_only: false };

/** What a credential can be kept from doing. */
const LIMITS = [
  ["no_history", "Private listening", "Plays are left out of statistics and scrobbling"],
  ["read_only", "Read-only", "Cannot change stars, ratings or playlists"],
] as const;

interface Props {
  onCreated: () => void;
}

export function CreateCredentialDialog({ onCreated }: Props) {
  const [open, setOpen] = useState(false);
  const [clientName, setClientName] = useState("");
  const [legacyAuth, setLegacyAuth] = useState(true);
  const [ttl, setTtl] = useState("168h");
  const [limits, setLimits] = useState(NO_LIMITS);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<Credential | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const cred = await preampApi.createCredential({
        client_name: clientName,
        legacy_auth: legacyAuth,
        ttl,
        ...limits,
      });
      setResult(cred);
      onCreated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = () => {
    if (result?.secret) {
      navigator.clipboard.writeText(result.secret);
      toast.success("Copied to clipboard");
    }
  };

  const handleClose = (isOpen: boolean) => {
    setOpen(isOpen);
    if (!isOpen) {
      setResult(null);
      setClientName("");
      setLegacyAuth(true);
      setTtl("168h");
      setLimits(NO_LIMITS);
    }
  };

  // The secret is shown once, so a stray tap outside must not dismiss it
  return (
    <Dialog open={open} onOpenChange={handleClose} disablePointerDismissal={result !== null}>
      <DialogTrigger render={<Button />}>
        New Credential
      </DialogTrigger>
      <DialogContent>
        {result ? (
          <div className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Credential Created</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              Copy the credentials below. They will not be shown again.
            </p>
            {result.legacy_auth && (
              <div className="flex flex-col gap-1">
                <Label className="text-xs text-muted-foreground">Username</Label>
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded-md bg-muted px-3 py-2 text-sm font-mono break-all select-all">
                    {result.username}
                  </code>
                  <Button
                    size="icon"
                    variant="outline"
                    aria-label="Copy username"
                    onClick={() => {
                      navigator.clipboard.writeText(result.username);
                      toast.success("Username copied");
                    }}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
            <div className="flex flex-col gap-1">
              <Label className="text-xs text-muted-foreground">
                {result.legacy_auth ? "Password" : "API Key"}
              </Label>
              <div className="flex items-center gap-2">
                <code className="flex-1 rounded-md bg-muted px-3 py-2 text-sm font-mono break-all select-all">
                  {result.secret}
                </code>
                <Button size="icon" variant="outline" onClick={handleCopy} aria-label={result.legacy_auth ? "Copy password" : "Copy API key"}>
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="rounded-md bg-amber-500/10 border border-amber-500/20 px-3 py-2 text-xs text-amber-500">
              This secret will not be shown again. Store it securely.
            </div>
            <div className="flex justify-end">
              <Button variant="secondary" onClick={() => handleClose(false)}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>New Credential</DialogTitle>
            </DialogHeader>

            <div className="flex flex-col gap-2">
              <Label htmlFor="client_name">Client Name</Label>
              <Input
                id="client_name"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="e.g. Symfonium, Feishin"
                required
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <Label htmlFor="legacy_auth">Legacy Auth</Label>
                <p className="text-xs text-muted-foreground">
                  Enable for clients using password auth
                </p>
              </div>
              <Checkbox
                id="legacy_auth"
                checked={legacyAuth}
                onCheckedChange={(v) => setLegacyAuth(v === true)}
              />
            </div>

            {LIMITS.map(([key, label, help]) => (
              <div key={key} className="flex items-center justify-between">
                <div>
                  <Label htmlFor={key}>{label}</Label>
                  <p className="text-xs text-muted-foreground">{help}</p>
                </div>
                <Checkbox
                  id={key}
                  checked={limits[key]}
                  onCheckedChange={(v) => setLimits((l) => ({ ...l, [key]: v === true }))}
                />
              </div>
            ))}

            <div className="flex flex-col gap-2">
              <Label htmlFor="ttl">Expires After</Label>
              <Select value={ttl} onValueChange={(v) => v && setTtl(v)} items={Object.fromEntries(TTLS)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TTLS.map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => handleClose(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Creating..." : "Create"}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
