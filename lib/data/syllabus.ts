import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database.types";
import type { Course, Syllabus, Topic } from "@/lib/types/domain";

type Client = SupabaseClient<Database>;

/** The student's whole syllabus, grouped by course with per-topic status. */
export async function getSyllabus(supabase: Client): Promise<Syllabus> {
  const [{ data: courses, error: cErr }, { data: sections, error: sErr }, { data: topics, error: tErr }] =
    await Promise.all([
      supabase.from("courses").select("id,name,position,semester_id").order("position"),
      supabase.from("course_sections").select("id,name,position,course_id").order("position"),
      supabase
        .from("topics")
        .select("id,title,lecturer,course_id,section_id,position,status")
        .order("position"),
    ]);

  if (cErr) throw cErr;
  if (sErr) throw sErr;
  if (tErr) throw tErr;

  const sectionName = new Map((sections ?? []).map((s) => [s.id, s.name]));

  const grouped: Course[] = (courses ?? []).map((c) => {
    const courseTopics: Topic[] = (topics ?? [])
      .filter((t) => t.course_id === c.id)
      .map((t) => ({
        id: t.id,
        title: t.title,
        lecturer: t.lecturer,
        courseId: t.course_id,
        sectionId: t.section_id,
        sectionName: t.section_id ? sectionName.get(t.section_id) ?? null : null,
        position: t.position,
        status: t.status,
      }));
    const completed = courseTopics.filter((t) => t.status === "COMPLETED").length;
    const total = courseTopics.length;
    return {
      id: c.id,
      name: c.name,
      position: c.position,
      topics: courseTopics,
      sections: (sections ?? [])
        .filter((s) => s.course_id === c.id)
        .map((s) => ({ id: s.id, name: s.name, position: s.position })),
      completed,
      total,
      pct: total ? Math.round((completed / total) * 100) : 0,
    };
  });

  const totalTopics = topics?.length ?? 0;
  const completedTopics = (topics ?? []).filter((t) => t.status === "COMPLETED").length;

  return {
    semesterId: courses?.[0]?.semester_id ?? null,
    courses: grouped,
    totalTopics,
    completedTopics,
    pct: totalTopics ? Math.round((completedTopics / totalTopics) * 100) : 0,
  };
}

/** One topic plus its activity history (spec §27). */
export async function getTopicDetail(supabase: Client, topicId: string) {
  const [{ data: topic, error: tErr }, { data: stats }, { data: sessions, error: sErr }] =
    await Promise.all([
      supabase
        .from("topics")
        .select("id,title,lecturer,course_id,section_id,status")
        .eq("id", topicId)
        .single(),
      supabase
        .from("topic_activity_stats")
        .select("session_count,total_minutes,last_studied_on,days_untouched")
        .eq("topic_id", topicId)
        .maybeSingle(),
      supabase
        .from("study_sessions")
        .select("id,date,duration_minutes,notes")
        .eq("topic_id", topicId)
        .order("date", { ascending: false }),
    ]);

  if (tErr) throw tErr;
  if (sErr) throw sErr;

  return {
    topic,
    sessionCount: stats?.session_count ?? 0,
    totalMinutes: stats?.total_minutes ?? 0,
    lastStudiedOn: stats?.last_studied_on ?? null, // null => "No study data recorded"
    daysUntouched: stats?.days_untouched ?? null,
    sessions: sessions ?? [],
  };
}
