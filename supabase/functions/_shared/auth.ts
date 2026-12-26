import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

/** Verifies the caller's session; the public project key has no `sub` and is refused. */
export async function authenticate(req: Request): Promise<{ client: SupabaseClient; userId: string } | null> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !anon) throw new Error("Configuration indisponible");
  const client = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data, error } = await client.auth.getClaims(auth.slice(7));
  const userId = data?.claims?.sub;
  return error || !userId ? null : { client, userId };
}
