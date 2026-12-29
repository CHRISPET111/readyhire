// Tiny in-memory counters per visitor per UTC day. Good enough for one server process.
// On Vercel (serverless) each instance has its own memory, so use Upstash Redis or Supabase
// for real enforcement before opening the live mode to the public.

const hits = new Map<string, number>();

function key(kind: string, id: string) {
  return `${new Date().toISOString().slice(0, 10)}|${kind}|${id}`;
}

export function take(kind: string, id: string, max: number): { ok: boolean; used: number; max: number } {
  const k = key(kind, id);
  const used = hits.get(k) ?? 0;
  if (used >= max) return { ok: false, used, max };
  hits.set(k, used + 1);
  if (hits.size > 5000) for (const old of [...hits.keys()].slice(0, 2500)) hits.delete(old);
  return { ok: true, used: used + 1, max };
}

export function visitorId(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || req.headers.get("x-real-ip") || "local";
}

export const num = (v: string | undefined, d: number) => (v && Number.isFinite(+v) ? +v : d);
