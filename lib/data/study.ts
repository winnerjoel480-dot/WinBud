import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database.types";
import type { RecordSessionInput } from "@/lib/types/domain";
import { toDateStr } from "@/lib/format";

type Client = SupabaseClient<Database>;

/** Record a study session. Returns XP gained, new balance and any newly
 *  unlocked achievements — the writes (session + activities + XP + topic
 *  status) all happen atomically in the database. */
export async function recordStudySession(
  supabase: Client,
  input: RecordSessionInput,
  clientId?: string,
) {
  if (!input.durationMinutes || input.durationMinutes <= 0) {
    throw new Error("Duration is required.");
  }
  const { data, error } = await supabase.rpc("record_study_session", {
    p_course_id: input.courseId ?? null,
    p_section_id: input.sectionId ?? null,
    p_topic_id: input.topicId ?? null,
    p_date: input.date ? toDateStr(input.date) : null,
    p_duration_minutes: input.durationMinutes,
    p_notes: input.notes ?? null,
    p_activities: input.activities ?? [],
    p_client_id: clientId ?? null,
  });
  if (error) throw error;
  return data; // { session_id, xp_gained, balance, unlocked }
}

/** Edit an existing session. XP is reconciled with an adjustment — never
 *  double-counted. */
export async function updateStudySession(
  supabase: Client,
  sessionId: string,
  input: RecordSessionInput,
) {
  const { data, error } = await supabase.rpc("update_study_session", {
    p_session_id: sessionId,
    p_course_id: input.courseId ?? null,
    p_section_id: input.sectionId ?? null,
    p_topic_id: input.topicId ?? null,
    p_date: input.date ? toDateStr(input.date) : null,
    p_duration_minutes: input.durationMinutes,
    p_notes: input.notes ?? null,
    p_activities: input.activities ?? [],
  });
  if (error) throw error;
  return data;
}

/** Delete a session and reverse its XP. */
export async function deleteStudySession(supabase: Client, sessionId: string) {
  const { data, error } = await supabase.rpc("delete_study_session", {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data; // { xp_reversed, balance }
}
