import type { SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient;

export type PlanItem = {
  id: string;
  week_start: string;   // Sunday YYYY-MM-DD
  day_of_week: number;  // 0..6, 0=Sun
  course_id: string | null;
  topic_id: string | null;
  title: string;
  done: boolean;
  position: number;
  created_at: string;
  updated_at: string;
};

async function ensureUser(supabase: Client) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  return user;
}

// Local YYYY-MM-DD (no UTC drift)
function localISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// Sunday of the week containing `date` (YYYY-MM-DD)
export function weekStartOf(date: string): string {
  const d = new Date(date + "T00:00:00");
  const dow = d.getDay(); // 0..6 (Sun=0)
  d.setDate(d.getDate() - dow);
  return localISO(d);
}

export function addDaysISO(date: string, days: number): string {
  const d = new Date(date + "T00:00:00");
  d.setDate(d.getDate() + days);
  return localISO(d);
}

export async function getWeeklyPlan(supabase: Client, weekStart: string): Promise<PlanItem[]> {
  const { data, error } = await supabase.from("weekly_plan_items")
    .select("id, week_start, day_of_week, course_id, topic_id, title, done, position, created_at, updated_at")
    .eq("week_start", weekStart)
    .order("day_of_week", { ascending: true })
    .order("position", { ascending: true });
  if (error) throw error;
  return (data ?? []) as PlanItem[];
}

export async function addPlanItem(supabase: Client, input: {
  week_start: string; day_of_week: number; title: string;
  course_id?: string | null; topic_id?: string | null;
}): Promise<PlanItem> {
  const user = await ensureUser(supabase);
  // Get next position for that day
  const { data: existing } = await supabase.from("weekly_plan_items")
    .select("position").eq("week_start", input.week_start).eq("day_of_week", input.day_of_week)
    .order("position", { ascending: false }).limit(1).maybeSingle();
  const nextPos = ((existing?.position as number | undefined) ?? -1) + 1;

  const { data, error } = await supabase.from("weekly_plan_items").insert({
    user_id: user.id,
    week_start: input.week_start,
    day_of_week: input.day_of_week,
    title: input.title,
    course_id: input.course_id ?? null,
    topic_id: input.topic_id ?? null,
    position: nextPos,
  }).select("id, week_start, day_of_week, course_id, topic_id, title, done, position, created_at, updated_at").single();
  if (error) throw error;
  return data as PlanItem;
}

export async function togglePlanItem(supabase: Client, id: string, done: boolean): Promise<void> {
  const { error } = await supabase.from("weekly_plan_items").update({ done }).eq("id", id);
  if (error) throw error;
}

export async function updatePlanItem(supabase: Client, id: string, patch: Partial<{ title: string; day_of_week: number; done: boolean; course_id: string | null; topic_id: string | null }>): Promise<void> {
  const { error } = await supabase.from("weekly_plan_items").update(patch).eq("id", id);
  if (error) throw error;
}

export async function deletePlanItem(supabase: Client, id: string): Promise<void> {
  const { error } = await supabase.from("weekly_plan_items").delete().eq("id", id);
  if (error) throw error;
}

// Convenience: copy last week's incomplete items into this week's plan
export async function carryOverFromLastWeek(supabase: Client, thisWeekStart: string): Promise<number> {
  const lastWeekStart = addDaysISO(thisWeekStart, -7);
  const last = await getWeeklyPlan(supabase, lastWeekStart);
  const carry = last.filter((i) => !i.done);
  if (carry.length === 0) return 0;
  const user = await ensureUser(supabase);
  const rows = carry.map((i, idx) => ({
    user_id: user.id,
    week_start: thisWeekStart,
    day_of_week: i.day_of_week,
    course_id: i.course_id,
    topic_id: i.topic_id,
    title: i.title,
    position: idx,
    done: false,
  }));
  const { error } = await supabase.from("weekly_plan_items").insert(rows);
  if (error) throw error;
  return rows.length;
}
