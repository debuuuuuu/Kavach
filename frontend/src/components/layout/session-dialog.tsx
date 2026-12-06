"use client";

import { useEffect, useState } from "react";
import { KeyRound, LogOut, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Field } from "@/components/shared/states";
import { config } from "@/lib/config";
import { clearSession, onOpenSessionDialog, setSession, useSession } from "@/lib/session";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function SessionDialog() {
  const session = useSession();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [businessId, setBusinessId] = useState(session.businessId);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const supabaseReady = Boolean(config.supabaseUrl && config.supabaseAnonKey);

  useEffect(() => onOpenSessionDialog(() => {
    setErr(null);
    setBusinessId(session.businessId);
    setOpen(true);
  }), [session.businessId]);

  const submitPasswordAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const trimmedBiz = businessId.trim();
    if (trimmedBiz && !UUID_RE.test(trimmedBiz)) {
      setErr("Business ID must be a valid UUID.");
      return;
    }
    if (!email.trim() || !password) {
      setErr("Enter both email and password.");
      return;
    }
    setBusy(true);
    try {
      const endpoint = mode === "signin"
        ? `${config.supabaseUrl}/auth/v1/token?grant_type=password`
        : `${config.supabaseUrl}/auth/v1/signup`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          apikey: config.supabaseAnonKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        access_token?: string;
        msg?: string;
        error_description?: string;
        message?: string;
      };
      if (!res.ok) {
        setErr(body.error_description || body.msg || body.message || `Authentication failed (${res.status}).`);
        return;
      }
      if (!body.access_token) {
        toast.success("Account created", { description: "Check confirmation or sign in once email verification completes." });
        setMode("signin");
        return;
      }
      setSession({ accessToken: body.access_token, businessId: trimmedBiz || session.businessId });
      setPassword("");
      setOpen(false);
      toast.success("Signed in to Kavach");
    } catch (ex) {
      setErr((ex as Error).message || "Could not reach Supabase Auth.");
    } finally {
      setBusy(false);
    }
  };

  const submitToken = (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const cleanToken = token.trim();
    const trimmedBiz = businessId.trim();
    if (!cleanToken) {
      setErr("Paste a Supabase Auth JWT access token.");
      return;
    }
    if (cleanToken.startsWith("kav_")) {
      setErr("Use a Supabase Auth user JWT here, not a kav_ MCP business API key.");
      return;
    }
    if (!UUID_RE.test(trimmedBiz)) {
      setErr("Business ID must be a valid UUID.");
      return;
    }
    setSession({ accessToken: cleanToken, businessId: trimmedBiz });
    setToken("");
    setOpen(false);
    toast.success("Session updated");
  };

  const updateBusinessOnly = (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const trimmedBiz = businessId.trim();
    if (!UUID_RE.test(trimmedBiz)) {
      setErr("Business ID must be a valid UUID.");
      return;
    }
    setSession({ businessId: trimmedBiz });
    setOpen(false);
    toast.success("Workspace updated");
  };

  const signOut = () => {
    clearSession();
    setOpen(false);
    toast.success("Signed out");
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md" data-testid="session-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-ink" />
            {session.accessToken ? "Workspace session" : "Sign in to Kavach"}
          </DialogTitle>
          <DialogDescription>
            {session.accessToken
              ? "Authenticated with Supabase JWT. Manage active workspace ID or sign out."
              : "Authenticate with Supabase Auth to load live Business Network, Agent Registry, and API Keys."}
          </DialogDescription>
        </DialogHeader>

        {session.accessToken ? (
          <form onSubmit={updateBusinessOnly} className="flex flex-col gap-4">
            <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>Supabase dashboard session active</span>
            </div>
            <Field label="Active Business ID" htmlFor="session-business-id" error={err ?? undefined}>
              <Input id="session-business-id" value={businessId} onChange={(e) => setBusinessId(e.target.value)} data-testid="session-business-id-input" />
            </Field>
            <div className="flex items-center justify-between gap-2 pt-1">
              <Button type="button" variant="destructive" size="sm" onClick={signOut} data-testid="session-signout-btn">
                <LogOut /> Sign out
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Close</Button>
                <Button type="submit" data-testid="session-save-workspace-btn">Save workspace</Button>
              </div>
            </div>
          </form>
        ) : (
          <Tabs defaultValue={supabaseReady ? "password" : "token"}>
            <TabsList className="w-full">
              {supabaseReady && <TabsTrigger value="password" className="flex-1" data-testid="auth-tab-password">Email &amp; password</TabsTrigger>}
              <TabsTrigger value="token" className="flex-1" data-testid="auth-tab-token">Session JWT</TabsTrigger>
            </TabsList>

            {supabaseReady && (
              <TabsContent value="password">
                <form onSubmit={submitPasswordAuth} className="mt-3 flex flex-col gap-3">
                  <Field label="Email" htmlFor="auth-email">
                    <Input id="auth-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" data-testid="auth-email-input" />
                  </Field>
                  <Field label="Password" htmlFor="auth-password">
                    <Input id="auth-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" data-testid="auth-password-input" />
                  </Field>
                  <Field label="Workspace Business ID" htmlFor="auth-business-id" hint="Used in X-Business-Id header for tenant requests.">
                    <Input id="auth-business-id" value={businessId} onChange={(e) => setBusinessId(e.target.value)} data-testid="auth-business-id-input" />
                  </Field>
                  {err && <p className="text-xs text-red-500" data-testid="session-error">{err}</p>}
                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      className="text-xs font-medium text-slate-500 underline-offset-2 hover:text-ink hover:underline"
                      onClick={() => { setErr(null); setMode((m) => (m === "signin" ? "signup" : "signin")); }}
                    >
                      {mode === "signin" ? "Need an account? Sign up" : "Already have an account? Sign in"}
                    </button>
                    <Button type="submit" disabled={busy} data-testid="auth-submit-btn">
                      {busy ? "Working…" : mode === "signin" ? "Sign in" : "Create account"}
                    </Button>
                  </div>
                </form>
              </TabsContent>
            )}

            <TabsContent value="token">
              <form onSubmit={submitToken} className="mt-3 flex flex-col gap-3">
                <Field label="Supabase Access Token (JWT)" htmlFor="auth-jwt" hint="Paste access_token from Supabase Auth (never a kav_ API key).">
                  <Input id="auth-jwt" type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="eyJhbGciOi..." data-testid="auth-jwt-input" />
                </Field>
                <Field label="Workspace Business ID" htmlFor="auth-token-business-id">
                  <Input id="auth-token-business-id" value={businessId} onChange={(e) => setBusinessId(e.target.value)} data-testid="auth-token-business-id-input" />
                </Field>
                {err && <p className="text-xs text-red-500" data-testid="session-error">{err}</p>}
                <div className="flex justify-end gap-2 pt-1">
                  <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
                  <Button type="submit" data-testid="auth-token-submit-btn">Apply session</Button>
                </div>
              </form>
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}
