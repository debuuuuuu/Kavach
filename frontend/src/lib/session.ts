"use client";

import { useEffect, useState } from "react";
import { config } from "./config";

// Dashboard session (contract §1.2): Supabase JWT + X-Business-Id.
export type Session = { accessToken: string | null; businessId: string };

const STORAGE_KEY = "kavach.session";
const SESSION_EVENT = "kavach:session";
const OPEN_AUTH_EVENT = "kavach:open-auth";
const MOCK_BUSINESS_ID = "b1000000-0000-4000-8000-000000000001";

function fallbackSession(): Session {
  return { accessToken: null, businessId: config.defaultBusinessId || MOCK_BUSINESS_ID };
}

export function getSession(): Session {
  const fallback = fallbackSession();
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Session>;
        return {
          accessToken: parsed.accessToken ?? null,
          businessId: parsed.businessId || fallback.businessId,
        };
      }
    } catch {
      // ignore malformed session
    }
  }
  return fallback;
}

export function setSession(next: { accessToken?: string | null; businessId?: string }) {
  if (typeof window === "undefined") return;
  const current = getSession();
  const merged: Session = {
    accessToken: next.accessToken !== undefined ? next.accessToken : current.accessToken,
    businessId: (next.businessId ?? current.businessId).trim() || fallbackSession().businessId,
  };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  window.dispatchEvent(new CustomEvent(SESSION_EVENT));
}

export function clearSession() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new CustomEvent(SESSION_EVENT));
}

export function openSessionDialog() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_AUTH_EVENT));
}

export function onOpenSessionDialog(handler: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(OPEN_AUTH_EVENT, handler);
  return () => window.removeEventListener(OPEN_AUTH_EVENT, handler);
}

export function useSession(): Session {
  const [session, setState] = useState<Session>(fallbackSession);

  useEffect(() => {
    const sync = () => setState(getSession());
    sync();
    window.addEventListener(SESSION_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SESSION_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return session;
}
