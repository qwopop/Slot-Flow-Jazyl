"use client";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

/** Fetch helper for the admin API: the secret token goes in a header, never in the API URL. */
export function makeAdminApi(token: string) {
  async function call<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
    const isForm = typeof FormData !== "undefined" && body instanceof FormData;
    const res = await fetch(`/api/admin/${path}`, {
      method,
      headers: { "X-Admin-Token": token, ...(body && !isForm ? { "Content-Type": "application/json" } : {}) },
      body: body ? (isForm ? (body as FormData) : JSON.stringify(body)) : undefined,
      cache: "no-store",
    });
    if (!res.ok) {
      let data: { error?: string; message?: string } = {};
      try {
        data = await res.json();
      } catch {
        /* ignore */
      }
      throw new ApiError(res.status, data.error || "error", data.message || res.statusText);
    }
    const type = res.headers.get("content-type") || "";
    return (type.includes("application/json") ? res.json() : res.text()) as Promise<T>;
  }
  return {
    get: <T = unknown>(p: string) => call<T>("GET", p),
    post: <T = unknown>(p: string, b?: unknown) => call<T>("POST", p, b ?? {}),
    put: <T = unknown>(p: string, b: unknown) => call<T>("PUT", p, b),
    patch: <T = unknown>(p: string, b: unknown) => call<T>("PATCH", p, b),
    del: <T = unknown>(p: string) => call<T>("DELETE", p),
    async download(p: string, filename: string) {
      const res = await fetch(`/api/admin/${p}`, { headers: { "X-Admin-Token": token } });
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      URL.revokeObjectURL(a.href);
    },
  };
}

export type AdminApi = ReturnType<typeof makeAdminApi>;
