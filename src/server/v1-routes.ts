/**
 * Public owner REST API (/api/v1): the documented subset of the admin API.
 * Patterns use ":id" for a UUID segment. docs/specs/openapi.yaml must list exactly these routes
 * (tests/openapi.test.ts fails otherwise).
 */
export const V1_ROUTES: readonly (readonly [method: string, pattern: string])[] = [
  ["GET", "project"],
  ["GET", "conversations"],
  ["GET", "conversations/:id"],
  ["GET", "leads"],
  ["GET", "leads/export.csv"],
  ["PATCH", "leads/:id"],
  ["GET", "bookings"],
  ["GET", "analytics"],
  ["GET", "usage"],
];

const UUID = /^[0-9a-f-]{36}$/;

export function isV1Route(method: string, segments: string[]): boolean {
  return V1_ROUTES.some(([m, pattern]) => {
    if (m !== method) return false;
    const parts = pattern.split("/");
    return parts.length === segments.length && parts.every((part, i) => (part.startsWith(":") ? UUID.test(segments[i]) : part === segments[i]));
  });
}
