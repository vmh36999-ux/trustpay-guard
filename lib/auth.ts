import { supabaseAdmin } from "@/lib/supabase/admin";

export type AuthUser = { id: string; role: "user" | "seller" | "admin" };

export async function getUser(req: Request): Promise<AuthUser | null> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const db = supabaseAdmin();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return null;
  const { data: p } = await db.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
  return { id: data.user.id, role: (p?.role as AuthUser["role"]) ?? "user" };
}
