import { getProvider } from "../modules/company-intelligence/index.ts";

export const provider = () => getProvider(process.env as Record<string, string | undefined>);

export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}

export const LIMITS = { ad: 20_000, cv: 30_000, note: 2_000, chat: 2_000 };
