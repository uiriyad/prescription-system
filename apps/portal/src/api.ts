export const API = import.meta.env.VITE_API_URL ?? (import.meta.env.VITE_DEMO ? "" : "http://localhost:4000");
export class ApiError extends Error { constructor(public status: number, public code: string, msg: string) { super(msg); } }
export async function api<T>(path: string, opts: { body?: unknown; token?: string | null } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}/api/v1${path}`, {
      method: opts.body ? "POST" : "GET",
      headers: { ...(opts.body ? { "content-type": "application/json" } : {}), ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch { throw new ApiError(0, "OFFLINE", "No internet connection"); }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, json?.error?.code ?? "ERROR", json?.error?.message ?? "Something went wrong");
  return json as T;
}
