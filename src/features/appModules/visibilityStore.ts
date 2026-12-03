/**
 * visibilityStore.ts — the single source of the employee's app components
 * (SPEC-employee-app-visibility).
 *
 * One module-level store, any number of subscribers via
 * `useSyncExternalStore` (the attendanceAccessStore pattern: no new state
 * library). Every hidden row, banner and guarded route reads THIS snapshot, so
 * two surfaces can never disagree about whether `payslips` is on.
 *
 * Lifecycle:
 *   - `status: 'unknown'` → the catalog defaults are what render, because a
 *     cold offline start already behaves that way (the map is never
 *     persisted). A GUARDED ROUTE waits for the truth rather than opening on
 *     a guess — see `ModuleGate`.
 *   - Seeded from `/users/me`'s `appModules` mirror inside the profile store's
 *     success path, so the first render after the profile lands is already
 *     correct — no flash. An older backend that omits the mirror seeds the
 *     catalog defaults (plus `canCreateJobs` for `create_jobs`), which is
 *     today's behaviour.
 *   - Refreshed ONLY by `GET /app-modules/me` on a foreground transition
 *     (mounted once per role tree by the navigators). A change the owner makes
 *     reaches the phone on the next foreground, as the console copy promises.
 *   - Never persisted: a cold offline start uses the catalog defaults. A
 *     component is never shown because a read failed — a failed refresh keeps
 *     the last snapshot standing.
 *   - 401 / epoch reset clears everything back to unknown.
 */
import { AppState, type AppStateStatus } from "react-native";
import { useEffect, useSyncExternalStore } from "react";
import {
  appModulesService,
  APP_MODULE_DEFAULT,
  normalizeModules,
  type AppModuleKey,
  type AppModuleMap,
} from "../../services/resources/appModules";
import { registerReset } from "../../services/resetRegistry";

/** Min-gap between foreground refreshes. */
export const MODULES_REFRESH_MIN_GAP_MS = 30_000;

export interface AppModulesSnapshot {
  status: "unknown" | "ready";
  modules: AppModuleMap;
}

const INITIAL: AppModulesSnapshot = {
  status: "unknown",
  modules: { ...APP_MODULE_DEFAULT },
};

const subscribers = new Set<() => void>();
let state: AppModulesSnapshot = INITIAL;
let inFlight: Promise<void> | null = null;
let lastLoadedAt = 0;
let initialised = false;
/** Bumped by the reset; a response that started in the previous session is
 *  dropped on arrival rather than repainting the next person's tree. */
let generation = 0;
let unregisterReset: (() => void) | null = null;

function setState(next: AppModulesSnapshot) {
  state = next;
  subscribers.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  subscribers.add(notify);
  return () => subscribers.delete(notify);
}

function getSnapshot(): AppModulesSnapshot {
  return state;
}

/**
 * Seeds the store from the `/users/me` mirror. Only the first seed counts —
 * after that `GET /app-modules/me` is the only refresher, so a stale profile
 * refresh can never undo a fresher module read.
 */
export function seedModulesFromProfile(
  profile:
    | {
        appModules?: Partial<Record<string, unknown>> | null;
        canCreateJobs?: boolean;
      }
    | null
    | undefined
): void {
  if (state.status === "ready" || profile == null) return;
  const wire = profile.appModules;
  // The same normalisation the wire read uses: known keys only, catalog
  // defaults for the rest.
  const modules = normalizeModules(wire ?? null);
  if (wire == null && typeof profile.canCreateJobs === "boolean") {
    // Pre-visibility backend: the one component it already knew about keeps
    // the person's existing ability instead of resetting everyone to off.
    modules.create_jobs = profile.canCreateJobs;
  }
  setState({ status: "ready", modules });
}

async function fetchModules(): Promise<void> {
  const gen = generation;
  const modules = await appModulesService.getMine();
  if (gen !== generation) return;
  setState({ status: "ready", modules });
}

/** One read, shared by every caller; the min-gap keeps foreground flips cheap. */
function refresh(force = false): Promise<void> {
  if (inFlight) return inFlight;
  if (!force && Date.now() - lastLoadedAt < MODULES_REFRESH_MIN_GAP_MS) {
    return Promise.resolve();
  }
  const gen = generation;
  const request: Promise<void> = fetchModules()
    .then(() => {
      if (gen === generation) lastLoadedAt = Date.now();
    })
    .catch(() => {
      // Keep the last snapshot (never hide or show a component because a read
      // failed). The next foreground retries.
    })
    .finally(() => {
      if (inFlight === request) inFlight = null;
    });
  inFlight = request;
  return request;
}

/** Registers the 401/epoch reset. Idempotent. */
export function ensureAppModulesInitialised(): void {
  if (initialised) return;
  initialised = true;
  unregisterReset = registerReset(() => {
    generation += 1;
    inFlight = null;
    lastLoadedAt = 0;
    setState(INITIAL);
  });
}

/**
 * The role tree's lifecycle: mount once (TechnicianTabs and RootNavigator).
 * The boot map comes from the profile seed, so this only listens for the next
 * foreground.
 */
export function useAppModulesLifecycle(): void {
  useEffect(() => {
    ensureAppModulesInitialised();
    const onAppStateChange = (next: AppStateStatus) => {
      if (next === "active") void refresh();
    };
    const subscription = AppState.addEventListener("change", onAppStateChange);
    return () => subscription.remove();
  }, []);
}

/** The snapshot for components that need `status` as well as the map. */
export function useAppModules(): AppModulesSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Whether one component is visible right now. Until the profile seeds the
 *  store this answers the catalog default — the same map a cold offline start
 *  renders — so a surface can never sit hidden waiting for a read. */
export function useModuleVisible(key: AppModuleKey): boolean {
  return useAppModules().modules[key];
}

/** The non-hook read for pure helpers and notification guards. */
export function isModuleVisibleNow(key: AppModuleKey): boolean {
  return state.modules[key];
}

/** Teardown for tests. */
export function resetAppModulesStoreForTests(): void {
  unregisterReset?.();
  unregisterReset = null;
  initialised = false;
  inFlight = null;
  lastLoadedAt = 0;
  generation = 0;
  setState(INITIAL);
}
