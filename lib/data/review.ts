import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database.types";
import { toDateStr } from "@/lib/format";

type Client = SupabaseClient<Database>;

export interface SaveReviewInput {
  strongestDay: string | null;
  weakestDay: string | null;
  strongestReasons: string[];
  strongestOther?: string;
  weakestReasons: string[];
  weakestOther?: string;
  couldHaveHelped: string[];
  couldHaveHelpedOther?: string;
}

/** Computed summary for a week (stats from real data) plus any saved answers. */
export async function getWeekReview(supabase: Client, weekStart: Date) {
  const { data, error } = await supabase.rpc("get_week_review", {
    p_week_start: toDateStr(weekStart),
  });
  if (error) throw error;
  return data;
}

export async function saveWeekReview(supabase: Client, weekStart: Date, input: SaveReviewInput) {
  const { data, error } = await supabase.rpc("save_week_review", {
    p_week_start: toDateStr(weekStart),
    p_strongest_day: input.strongestDay,
    p_weakest_day: input.weakestDay,
    p_strongest_reasons: input.strongestReasons,
    p_strongest_other: input.strongestOther ?? null,
    p_weakest_reasons: input.weakestReasons,
    p_weakest_other: input.weakestOther ?? null,
    p_helped: input.couldHaveHelped,
    p_helped_other: input.couldHaveHelpedOther ?? null,
  });
  if (error) throw error;
  return data;
}
