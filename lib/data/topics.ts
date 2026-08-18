import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, TopicStatus } from "@/lib/types/database.types";

type Client = SupabaseClient<Database>;

/**
 * Move a topic between NOT_STARTED / IN_PROGRESS / COMPLETED.
 * Completing awards XP, checks course achievements, and returns `milestone`
 * (25/50/75/100) when a syllabus threshold is crossed — that's the Golden
 * Buzzer trigger. Reopening a completed topic reverses its completion XP.
 */
export async function setTopicStatus(
  supabase: Client,
  topicId: string,
  status: TopicStatus,
) {
  const { data, error } = await supabase.rpc("set_topic_status", {
    p_topic_id: topicId,
    p_status: status,
  });
  if (error) throw error;
  return data; // { xp_gained, balance, unlocked, milestone }
}
