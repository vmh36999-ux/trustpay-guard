"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let _c: SupabaseClient | null = null;
export function supabaseBrowser(): SupabaseClient {
  _c ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  return _c;
}

export async function authHeader(): Promise<Record<string, string>> {
  const { data } = await supabaseBrowser().auth.getSession();
  const t = data.session?.access_token;
  return t ? { Authorization: `Bearer ${t}` } : {};
}
