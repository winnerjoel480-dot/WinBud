import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database.types";

type Client = SupabaseClient<Database>;

export interface DaySession {
  id: string;
  date: string;
  durationMinutes: number;
  notes: string | null;
  courseId: string | null;
  sectionId: string | null;
  topicId: string | null;
  activities: string[];
}

/** All study sessions recorded on a given date (YYYY-MM-DD), newest first,
 *  with their activity ids — this powers the daily "edit your entries" list. */
export async function getSessionsForDate(
  supabase: Client,
  dateStr: string,
): Promise<DaySession[]> {
  const { data: sessions, error } = await supabase
    .from("study_sessions")
    .select("id,date,duration_minutes,notes,course_id,section_id,topic_id,created_at")
    .eq("date", dateStr)
    .order("created_at", { ascending: false });
  if (error) throw error;

  const ids = (sessions ?? []).map((s) => s.id);
  let actRows: { session_id: string; activity_id: string }[] = [];
  if (ids.length) {
    const { data, error: aErr } = await supabase
      .from("study_session_activities")
      .select("session_id,activity_id")
      .in("session_id", ids);
    if (aErr) throw aErr;
    actRows = data ?? [];
  }

  return (sessions ?? []).map((s) => ({
    id: s.id,
    date: s.date,
    durationMinutes: s.duration_minutes,
    notes: s.notes,
    courseId: s.course_id,
    sectionId: s.section_id,
    topicId: s.topic_id,
    activities: actRows.filter((a) => a.session_id === s.id).map((a) => a.activity_id),
  }));
}

/** The activity/resource catalog (Slides, Jottings, …). */
export async function getActivities(supabase: Client) {
  const { data, error } = await supabase
    .from("study_activities")
    .select("id,label,position")
    .order("position");
  if (error) throw error;
  return data ?? [];
}
