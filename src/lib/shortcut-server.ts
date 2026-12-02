import "server-only";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/env";
import type { BriefingData } from "./briefing";

export function shortcutBearer(request: Request) {
  const value = request.headers.get("authorization");
  if (!value) return null;
  const token = value.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!token) throw new Error("Ligação da Siri inválida. Cria uma nova nas definições do Stash.");
  return token;
}

export async function shortcutRequest(token: string, action: "capture" | "snapshot", payload: Record<string, unknown> = {}) {
  const db = createSupabaseClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.rpc("shortcut_request", { secret_token: token, action, payload });
  if (error) throw new Error(error.code === "42501" ? "A ligação da Siri expirou ou foi removida. Volta a ligá-la nas definições." : error.message);
  return data;
}

async function pages<T>(db: SupabaseClient, table: string, columns: string, userId: string): Promise<T[]> {
  const output: T[] = [];
  for (let offset = 0; ; offset += 500) {
    let query = db.from(table).select(columns).eq("user_id", userId).order("id").range(offset, offset + 499);
    query = table === "entries" ? query.eq("is_archived", false) : query.is("completed_at", null);
    const { data, error } = await query;
    if (error) throw error;
    output.push(...data as unknown as T[]);
    if (data.length < 500) return output;
  }
}

export async function briefingData(request: Request): Promise<BriefingData> {
  const token = shortcutBearer(request);
  if (token) return shortcutRequest(token, "snapshot");
  const db = await createClient();
  const { data, error } = await db.auth.getClaims();
  if (error || !data?.claims?.sub) throw new Error("Inicia sessão no Stash.");
  const userId = data.claims.sub;
  const [notes, reminders] = await Promise.all([
    pages<BriefingData["notes"][number]>(db, "entries", "id,title,body,url,is_pinned,is_favorite,updated_at", userId),
    pages<BriefingData["reminders"][number]>(db, "reminders", "*", userId),
  ]);
  return { notes, reminders };
}
