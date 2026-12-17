export class ApiFailure extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
}
export class Offline extends Error { constructor() { super("No connection to the server"); } }

export async function api<T>(serverUrl: string, path: string, opts: { method?: string; token?: string; body?: unknown; timeoutMs?: number } = {}): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 15_000);
  let res: Response;
  try {
    res = await fetch(`${serverUrl.replace(/\/$/, "")}/api/v1${path}`, {
      method: opts.method ?? (opts.body ? "POST" : "GET"),
      headers: { ...(opts.body ? { "content-type": "application/json" } : {}), ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: ctrl.signal,
    });
  } catch { throw new Offline(); } finally { clearTimeout(t); }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = (json as { error?: { code: string; message: string; details?: unknown } }).error;
    throw new ApiFailure(res.status, e?.code ?? "HTTP_" + res.status, e?.message ?? res.statusText, e?.details);
  }
  return json as T;
}
