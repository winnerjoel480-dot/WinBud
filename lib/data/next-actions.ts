import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database.types";
import { toDateStr } from "@/lib/format";

type Client = SupabaseClient<Database>;

export type NextActionKind =
  | "FIRST_STEP" | "CONTINUE" | "REVIEW" | "START_COURSE" | "HIT_TARGET";
export type NextActionIcon = "start" | "continue" | "review" | "course" | "target";

export interface NextAction {
  kind: NextActionKind;
  priority: number;
  title: string;
  subtitle: string;
  topic_id: string | null;
  course_id: string | null;
  icon_hint: NextActionIcon;
}

/** Ranked "next move" suggestions computed from real user data (spec §12). */
export async function getNextActions(
  supabase: Client,
  today: Date = new Date(),
  max = 4,
): Promise<NextAction[]> {
  const { data, error } = await supabase.rpc("get_next_actions", {
    p_today: toDateStr(today),
    p_max: max,
  });
  if (error) throw error;
  return (data as NextAction[]) ?? [];
}
