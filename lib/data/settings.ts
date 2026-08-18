import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database.types";

type Client = SupabaseClient<Database>;
type SettingsUpdate = Database["public"]["Tables"]["user_settings"]["Update"];

export async function getSettings(supabase: Client) {
  const { data, error } = await supabase
    .from("user_settings")
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updateSettings(supabase: Client, patch: SettingsUpdate) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Not authenticated.");
  const { data, error } = await supabase
    .from("user_settings")
    .update(patch)
    .eq("user_id", auth.user.id)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function getBud(supabase: Client) {
  const { data, error } = await supabase.from("bud").select("*").single();
  if (error) throw error;
  return data;
}

export async function getAchievements(supabase: Client) {
  const [{ data: catalog, error: cErr }, { data: unlocked, error: uErr }] =
    await Promise.all([
      supabase.from("achievements").select("*").order("position"),
      supabase.from("user_achievements").select("achievement_id,unlocked_at"),
    ]);
  if (cErr) throw cErr;
  if (uErr) throw uErr;

  const unlockedAt = new Map((unlocked ?? []).map((u) => [u.achievement_id, u.unlocked_at]));
  return (catalog ?? []).map((a) => ({
    ...a,
    unlocked: unlockedAt.has(a.id),
    unlockedAt: unlockedAt.get(a.id) ?? null,
  }));
}
