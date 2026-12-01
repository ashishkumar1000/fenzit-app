/**
 * services/resources/appModules.ts
 * ─────────────────────────────────
 * The signed-in person's employee-app components (SPEC-employee-app-
 * visibility). `GET /app-modules/me` answers `{ modules: { [key]: boolean } }`
 * — the server has already resolved override → company → catalog default, so
 * the app never re-derives a value.
 *
 * This module OWNS the key vocabulary and the catalog defaults: the store, the
 * route guards and every hidden entry point import from here, so the strings
 * cannot drift from the database's `app_modules.key` (the backend's
 * `APP_MODULE_KEYS` is the same list).
 *
 * An older backend answers 404. `/users/me` carries the same map under
 * `appModules` and seeds the store at boot, so the fallback is the profile
 * mirror, then these defaults — today's behaviour, never a blank app.
 */
import { apiClient } from '../api/apiClient';

/** The seven fixed components. */
export const APP_MODULE_KEYS = [
  'apply_leave',
  'shift_location_policy',
  'my_month',
  'leave_history',
  'payslips',
  'your_team',
  'create_jobs',
] as const;

export type AppModuleKey = (typeof APP_MODULE_KEYS)[number];

export type AppModuleMap = Record<AppModuleKey, boolean>;

/** Mirrors the backend catalog seed. `create_jobs` is off because it is off
 *  today; every other component is on because every employee sees it today. */
export const APP_MODULE_DEFAULT: Readonly<AppModuleMap> = {
  apply_leave: true,
  shift_location_policy: true,
  my_month: true,
  leave_history: true,
  payslips: true,
  your_team: true,
  create_jobs: false,
};

export function isAppModuleKey(value: string): value is AppModuleKey {
  return (APP_MODULE_KEYS as readonly string[]).includes(value);
}

/** A complete map: known keys from the wire, catalog defaults for the rest. */
export function normalizeModules(
  wire: Partial<Record<string, unknown>> | null | undefined,
): AppModuleMap {
  const modules: AppModuleMap = { ...APP_MODULE_DEFAULT };
  if (wire == null) return modules;
  for (const key of APP_MODULE_KEYS) {
    if (wire[key] === true) modules[key] = true;
    else if (wire[key] === false) modules[key] = false;
  }
  return modules;
}

/** `GET /app-modules/me` — the lean refresh the app calls on foreground. */
async function getMine(): Promise<AppModuleMap> {
  const res = await apiClient.get<{ modules?: Record<string, unknown> }>(
    '/app-modules/me',
  );
  return normalizeModules(res.data?.modules);
}

export const appModulesService = { getMine };
