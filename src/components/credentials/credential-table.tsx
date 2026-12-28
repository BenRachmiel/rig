"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { relativeTime } from "@/lib/time";
import type { Credential } from "@/types/api";

interface Props {
  credentials: Credential[];
  /** The id of who is looking. Only their own keys can be renewed. */
  owner?: string;
  showOwner?: boolean;
  revocable: (c: Credential) => boolean;
  onRenew: (id: string) => void;
  onRevoke: (id: string) => void;
}

export function CredentialTable({ credentials, owner, showOwner, revocable, onRenew, onRevoke }: Props) {
  if (credentials.length === 0) {
    return (
      <div className="rounded-lg border p-8 text-center text-muted-foreground">
        No credentials here. A Subsonic client needs one to connect.
      </div>
    );
  }

  return (
    <div className="rounded-lg border overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Client</TableHead>
            {showOwner && <TableHead>User</TableHead>}
            <TableHead>Type</TableHead>
            <TableHead>Created</TableHead>
            <TableHead>Expires</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {credentials.map((c) => (
            <TableRow key={c.id}>
              <TableCell className="font-medium">{c.client_name}</TableCell>
              {showOwner && <TableCell>{c.username}</TableCell>}
              <TableCell>
                <Badge variant={c.legacy_auth ? "secondary" : "outline"}>
                  {c.legacy_auth ? "Legacy" : "API Key"}
                </Badge>
                {c.no_history && <Badge variant="outline" className="ml-1">Private</Badge>}
                {c.read_only && <Badge variant="outline" className="ml-1">Read-only</Badge>}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {relativeTime(c.created_at)}
              </TableCell>
              <TableCell>
                {c.expires_at ? (
                  <span
                    className={
                      c.expired
                        ? "text-destructive font-medium"
                        : "text-muted-foreground"
                    }
                  >
                    {c.expired ? "Expired" : relativeTime(c.expires_at)}
                  </span>
                ) : (
                  <span className="text-muted-foreground">Never</span>
                )}
              </TableCell>
              <TableCell className="text-right">
                <div className="inline-flex gap-2">
                  {c.expires_at && c.userId === owner && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onRenew(c.id)}
                    >
                      Renew
                    </Button>
                  )}
                  {revocable(c) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      onClick={() => onRevoke(c.id)}
                    >
                      Revoke
                    </Button>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
