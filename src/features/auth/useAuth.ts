/**
 * Tracks whether the user has finished account setup, so the auth flow only
 * shows until they have an account — and, once signed in, WHO they are
 * (`session.role`), so `App.tsx` can route company admins, viewers and
 * employees to their own side of the app (and everyone else to a plain
 * "no access" screen). Backed by MMKV — the read is synchronous, so there
 * is no loading state and no first-frame flash.
 *
 * Multiple components call `useAuth()` (App.tsx's gate, the More/Profile
 * screens' Log out). Rather than each holding its own private `useState` —
 * which would go out of sync the moment one instance calls `reset()` —
 * every call shares a single module-level store via `useSyncExternalStore`.
 * One source of truth, all instances re-render together.
 *
 * SCOPE: gating only. This holds the two things routing decisions need —
 * role and tenantId — and nothing that gets rendered. Anything displayed
 * (name, phone, company name) belongs to `useMyProfile` (`GET /users/me`),
 * which is authoritative and refetchable. Duplicating display fields here
 * would let them go stale the moment the user edits their profile.
 *
 * NOTE: the token itself lives in `services/authToken.ts`, not here.
 */
import { useCallback, useSyncExternalStore } from "react";
import { storage } from "../../services/storage";
import type { UserRole } from "../../services";
import { isUserRole } from "./roles";

const KEY = "fenzit.session";

/**
 * Whether THIS device has ever completed a login. Persisted (MMKV) and kept
 * on logout — someone who signed out is still returning. The Login screen
 * reads it to greet the person: "Welcome back" vs the neutral
 * "Login/Signup". Deliberately not synced to the backend: it answers a
 * device-local question ("have I been here before?"), and a fresh install
 * of a real account saying "Login/Signup" is fine.
 */
const RETURNING_KEY = "fenzit.auth.returning";

export function markReturningUser(): void {
  storage.set(RETURNING_KEY, true);
}

export function isReturningUser(): boolean {
  return storage.getBoolean(RETURNING_KEY) ?? false;
}

export type AuthStatus = "pending" | "done";

/** The gating bits — set once, by `AuthFlow`, on `complete()`. Nothing here is rendered. */
export interface Session {
  /** `null` for a person with no company, a removed person, or Fenzit staff. */
  role: UserRole | null;
  /** `null` when the person belongs to no company. */
  tenantId: string | null;
  /** Fenzit staff — they use the web admin, never the company screens. */
  platformAdmin: boolean;
  /**
   * The company owner is out of attendance, leave and payroll; every other
   * member is tracked. `null` = not known yet (login does not carry it, or an
   * older stored session) — treated as "not tracked" until the next access sync.
   */
  isOwner: boolean | null;
}

/**
 * A stored session is trusted only if its shape still matches. A session
 * saved by an older build (`role: 'owner' | 'technician'`) is dropped, which
 * simply sends the person back to log in once.
 */
export function parseSession(value: unknown): Session | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  const roleOk = v.role === null || isUserRole(v.role);
  const tenantOk = v.tenantId === null || typeof v.tenantId === "string";
  if (!roleOk || !tenantOk || typeof v.platformAdmin !== "boolean") return null;
  return {
    role: v.role as UserRole | null,
    tenantId: v.tenantId as string | null,
    platformAdmin: v.platformAdmin,
    isOwner: typeof v.isOwner === "boolean" ? v.isOwner : null,
  };
}

function load(): Session | null {
  const raw = storage.getString(KEY);
  if (!raw) return null;
  try {
    return parseSession(JSON.parse(raw));
  } catch {
    return null;
  }
}

// --- Shared store: one value, any number of subscribers -------------------
const subscribers = new Set<() => void>();

let session: Session | null = load();

function setSession(next: Session | null) {
  session = next;
  if (next) {
    storage.set(KEY, JSON.stringify(next));
  } else {
    storage.remove(KEY);
  }
  subscribers.forEach((notify) => notify());
}

function subscribe(callback: () => void) {
  subscribers.add(callback);
  return () => subscribers.delete(callback);
}

function getSnapshot() {
  return session;
}

// --- Session expiry (story 5.3) --------------------------------------------
// True when the global 401 handler just force-logged the user out, so the
// login screen can explain WHY the person is back at step 1 ("Session
// expired — please log in again."). In-memory only, deliberately NOT
// persisted: restarting the app is a fresh page, not an expiry event.
//
// Shares `subscribers` with the session store — any auth change notifies
// both hooks, each reading only its own snapshot via useSyncExternalStore.
let sessionExpired = false;

/**
 * Forces the user back to the login screen, remembering that the logout was
 * an *expiry* — called by the global 401 handler in `App.tsx`.
 *
 * Order inside the 401 flow (App.tsx) is: data-store resets first, this
 * second — the gate flips into a clean world.
 */
export function expireSession(): void {
  sessionExpired = true;
  // `setSession` notifies every subscriber unconditionally — session readers
  // re-render on the gate flip, and any mounted `useSessionExpired()` picks
  // up the flag from the same notification. No extra notify needed.
  setSession(null);
}

/**
 * Ends the person's company access but keeps their login, so the app shows
 * the no-access screen. Used when a removed person's next call is refused.
 */
export function revokeCompanyAccess(): void {
  const current = getSnapshot();
  if (!current) return;
  setSession({
    role: null,
    tenantId: null,
    platformAdmin: current.platformAdmin,
    isOwner: null,
  });
}

/** Current session, or `null` when signed out. Read outside React (session sync). */
export function getSession(): Session | null {
  return getSnapshot();
}

/**
 * Replaces the session only when a gating field actually changed, so a
 * foreground re-sync that finds nothing new causes no re-render. Returns
 * `false` (and changes nothing) when the person is signed out.
 */
export function updateSessionIfChanged(next: Session): boolean {
  const current = getSnapshot();
  if (!current) return false;
  if (
    current.role === next.role &&
    current.tenantId === next.tenantId &&
    current.platformAdmin === next.platformAdmin &&
    current.isOwner === next.isOwner
  ) {
    return false;
  }
  setSession(next);
  return true;
}

/**
 * Clears the expiry notice: on the user dismissing the banner, or on the
 * next successful login (`complete` below) — either way the person has seen
 * it or is past it.
 */
export function clearSessionExpired(): void {
  if (!sessionExpired) return;
  sessionExpired = false;
  subscribers.forEach((notify) => notify());
}

/** Reads the expiry flag — the login screen's banner is the only consumer. */
export function useSessionExpired(): boolean {
  return useSyncExternalStore(subscribe, () => sessionExpired);
}

export function useAuth() {
  const currentSession = useSyncExternalStore(subscribe, getSnapshot);
  const status: AuthStatus = currentSession ? "done" : "pending";

  const complete = useCallback((next: Session) => {
    // A fresh login also closes out any lingering expiry notice — even a
    // re-login triggered by an expiry is a new, explained-none session.
    clearSessionExpired();
    markReturningUser();
    setSession(next);
  }, []);

  /** Clears the gate — useful for a future "sign out". */
  const reset = useCallback(() => {
    setSession(null);
  }, []);

  return { status, session: currentSession, complete, reset };
}
