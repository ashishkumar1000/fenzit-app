/**
 * Display/search helpers for the profile roster (`ProfileTechnician`). Kept
 * out of the components so the picker tiles and the Select screen's rows
 * share one definition of "phone" and one search filter — the same
 * separation `customers/format.ts` gives its surfaces.
 */
import type { ProfileTechnician } from "../../services";

/** `+91 6765644658` — dial code and number, single space between. Mirrors
 *  `customerPhone`; both sides store digits without the dial code. */
export function technicianPhone(
  technician: Pick<ProfileTechnician, "countryCode" | "phoneNumber">
): string {
  return `${technician.countryCode} ${technician.phoneNumber}`;
}

/** Name as a string even if a malformed row slips through (null/undefined). */
function safeName(t: { name?: string | null }): string {
  return typeof t.name === "string" ? t.name : "";
}

/**
 * A pick list reads alphabetically by name, whatever order the roster was
 * created in (R-23). Locale-aware and case/accent-insensitive at the base
 * level (numbers by value, "Tech 2" before "Tech 10"), so "bala" sits between "Asha" and "Chitra" and "Éla" before "Zoya".
 * Returns a new array; equal names keep their roster order (stable sort).
 */
export function sortTechniciansByName<T extends { name?: string | null }>(
  technicians: T[]
): T[] {
  return [...technicians].sort((a, b) => {
    // Defensive: a malformed row with no name must not throw; it sorts last.
    const an = safeName(a);
    const bn = safeName(b);
    if (!an && !bn) return 0;
    if (!an) return 1;
    if (!bn) return -1;
    return an.localeCompare(bn, undefined, {
      sensitivity: "base",
      numeric: true,
    });
  });
}

/**
 * Group a roster into alphabet sections for the compact directory:
 * A–Z in order, then `#` for anything that does not start with a letter.
 * The input is sorted first, so each group's rows stay alphabetical.
 */
export function groupTechniciansByLetter<T extends { name?: string | null }>(
  technicians: T[]
): { title: string; data: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const technician of sortTechniciansByName(technicians)) {
    const first = safeName(technician).trim().charAt(0).toUpperCase();
    const key = /^[A-Z]$/.test(first) ? first : "#";
    const rows = groups.get(key);
    if (rows) {
      rows.push(technician);
    } else {
      groups.set(key, [technician]);
    }
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === "#" ? 1 : b === "#" ? -1 : a.localeCompare(b)))
    .map(([title, data]) => ({ title, data }));
}

/**
 * Client-side search over the profile roster. Small list, so client-side is
 * free — but the semantics mirror `filterCustomers` (name OR phone digits)
 * so a later server-side switch is invisible to the user.
 *
 * Phone and employee-code matching use only the digits of the query, so a
 * partial number typed with stray punctuation still matches the stored
 * digits-only number, and every spelling of a code ("104", "EMP-104",
 * "emp104") reduces to the same digits. A query with no digits ("emp")
 * never matches codes — it would otherwise match every technician at once.
 */
export function filterTechnicians(
  technicians: ProfileTechnician[],
  query: string
): ProfileTechnician[] {
  if (!query.trim()) return technicians;
  return technicians.filter((t) =>
    matchesTechnicianQuery(
      {
        name: t.name,
        phoneNumber: t.phoneNumber,
        employeeCode: t.employeeCode,
      },
      query
    )
  );
}

/**
 * The one match rule for a person against a search query. Exported so any
 * screen that shows its own roster (the Team screen) uses the same rule.
 */
export function matchesTechnicianQuery(
  fields: {
    name: string | null | undefined;
    phoneNumber: string | null | undefined;
    employeeCode: string | null | undefined;
  },
  query: string
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/\D/g, "");
  const name = typeof fields.name === "string" ? fields.name : "";
  return (
    name.toLowerCase().includes(q) ||
    (digits.length > 0 &&
      ((fields.phoneNumber ?? "").includes(digits) ||
        (fields.employeeCode ?? "").toLowerCase().includes(digits)))
  );
}
