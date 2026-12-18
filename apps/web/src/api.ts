export type User = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: string;
  approved: boolean;
  reviewStatus: "PENDING" | "APPROVED" | "REJECTED";
  /** Set when an administrator is limited by a staff role. */
  staffRole: { id: string; name: string } | null;
  /** null: unrestricted; a list: the staff role's permission keys. */
  permissions: string[] | null;
};

/** True for the school owner: an administrator not limited by a staff role. */
export const isBoss = (u: User) => u.role === "ADMIN" && !u.permissions;

/**
 * Mirrors the API check: "x.view" is met by any action on resource x, "finance.*" by any
 * finance permission, "boss" only by the owner. Users without a permission list pass.
 */
export function can(u: User, need: string) {
  if (need === "boss") return isBoss(u);
  if (!u.permissions) return true;
  return u.permissions.some(
    (p) =>
      p === need ||
      (need.endsWith(".*") && p.startsWith(need.slice(0, -1))) ||
      (need.endsWith(".view") && p.startsWith(need.slice(0, -4))),
  );
}
export async function api(path: string, options: RequestInit = {}) {
  const r = await fetch("/api/" + path, {
    credentials: "same-origin",
    ...options,
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok)
    throw new Error(
      typeof body.message === "string"
        ? body.message
        : "Xizmat bilan ulanishda xato. Qayta urinib ko‘ring.",
    );
  return body;
}
export const post = (path: string, data: unknown) =>
  api(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
