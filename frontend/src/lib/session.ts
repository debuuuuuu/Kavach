import { config } from "./config";

// Dashboard session (contract §1.2): Supabase JWT + X-Business-Id.
// Auth UI is not built yet; values can be set in localStorage under "kavach.session".
export type Session = { accessToken: string | null; businessId: string };

const MOCK_BUSINESS_ID = "b1000000-0000-4000-8000-000000000001";

export function getSession(): Session {
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem("kavach.session");
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Session>;
        if (parsed.businessId) return { accessToken: parsed.accessToken ?? null, businessId: parsed.businessId };
      }
    } catch {
      // ignore malformed session
    }
  }
  return { accessToken: null, businessId: config.defaultBusinessId || MOCK_BUSINESS_ID };
}
