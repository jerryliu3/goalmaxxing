"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { deleteJson, getJson, postJson } from "@/lib/api/client";
import type { ExternalApiKeySummary } from "@/lib/external-tools/api-keys";
import { reportError } from "@/lib/observability/report-error";

type ExpiryOption = "never" | "30" | "90" | "365";

function formatKeyDate(value: string | null) {
  if (!value) return null;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return null;
  return new Date(parsed).toLocaleDateString();
}

export function ExternalApiKeys() {
  const [keys, setKeys] = useState<ExternalApiKeySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [expiry, setExpiry] = useState<ExpiryOption>("90");
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getJson<{ keys: ExternalApiKeySummary[] }>("/api/integrations/external-api-keys")
      .then((response) => {
        if (active) setKeys(response.keys ?? []);
      })
      .catch((cause) => {
        reportError(cause);
        if (active) setError("Personal API keys could not be loaded.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter a name for this API key.");
      return;
    }

    setCreating(true);
    setError(null);
    setCopied(false);
    try {
      const expiresInDays = expiry === "never" ? null : Number(expiry);
      const created = await postJson<{ key: ExternalApiKeySummary; token: string }>(
        "/api/integrations/external-api-keys",
        { name: trimmed, expiresInDays }
      );
      setKeys((previous) => [created.key, ...previous]);
      setRevealedToken(created.token);
      setName("");
    } catch (cause) {
      reportError(cause);
      setError(cause instanceof Error ? cause.message : "Personal API key could not be created.");
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (keyId: string) => {
    setRevokingId(keyId);
    setError(null);
    try {
      await deleteJson<{ revoked: true; keyId: string }>(
        `/api/integrations/external-api-keys/${keyId}`
      );
      setKeys((previous) => previous.filter((item) => item.id !== keyId));
    } catch (cause) {
      reportError(cause);
      setError(cause instanceof Error ? cause.message : "Personal API key could not be revoked.");
    } finally {
      setRevokingId(null);
    }
  };

  const handleCopy = async () => {
    if (!revealedToken || typeof navigator === "undefined" || !navigator.clipboard) return;
    await navigator.clipboard.writeText(revealedToken);
    setCopied(true);
  };

  return (
    <section className="space-y-4 rounded-xl border p-5">
      <div>
        <h3 className="type-heading">Personal API keys</h3>
        <p className="text-sm text-muted-foreground">
          Use a static bearer token for assistants and scripts (such as Instinct, Antigravity CLI, or custom OpenAPI tools) that cannot complete browser OAuth. Keys work only on <code>/api/v1</code> and <code>/api/mcp</code>.
        </p>
      </div>

      <form onSubmit={(event) => void handleCreate(event)} className="flex flex-col gap-2 sm:flex-row">
        <Input
          aria-label="API key name"
          placeholder="e.g., Instinct"
          value={name}
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
          disabled={creating}
        />
        <Select value={expiry} onValueChange={(value) => setExpiry(value as ExpiryOption)}>
          <SelectTrigger aria-label="API key expiration" className="sm:w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="30">30 days</SelectItem>
            <SelectItem value="90">90 days</SelectItem>
            <SelectItem value="365">1 year</SelectItem>
            <SelectItem value="never">No expiry</SelectItem>
          </SelectContent>
        </Select>
        <Button type="submit" disabled={creating}>
          {creating ? "Creating…" : "Create API key"}
        </Button>
      </form>

      {revealedToken ? (
        <div role="status" className="space-y-2 rounded-lg border bg-muted/40 p-3 text-sm">
          <p className="font-medium">Copy your personal API key now — it won&apos;t be shown again.</p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <code className="break-all text-xs">{revealedToken}</code>
            <Button type="button" variant="outline" size="sm" onClick={() => void handleCopy()}>
              {copied ? "Copied" : "Copy key"}
            </Button>
          </div>
        </div>
      ) : null}

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading personal API keys…</p>
      ) : keys.length ? (
        <div className="space-y-2">
          {keys.map((key) => {
            const lastUsed = formatKeyDate(key.lastUsedAt);
            const expires = formatKeyDate(key.expiresAt);
            return (
              <div
                key={key.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm"
              >
                <div className="space-y-0.5">
                  <div className="font-medium">{key.name}</div>
                  <div className="text-xs text-muted-foreground">
                    <code>{key.keyPrefix}…</code>
                    {lastUsed ? ` · Last used ${lastUsed}` : " · Never used"}
                    {expires ? ` · Expires ${expires}` : " · No expiry"}
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={revokingId !== null}
                  onClick={() => void handleRevoke(key.id)}
                >
                  {revokingId === key.id ? "Revoking…" : "Revoke"}
                </Button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No personal API keys yet.</p>
      )}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  );
}
