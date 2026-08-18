import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database.types";
import { toDateStr } from "@/lib/format";

type Client = SupabaseClient<Database>;

/** Completion by course, and by Microbiology section — all-time. */
export async function getCourseProgress(supabase: Client) {
  const [{ data: courses, error: cErr }, { data: sections }, { data: topics, error: tErr }] =
    await Promise.all([
      supabase.from("courses").select("id,name,position").order("position"),
      supabase.from("course_sections").select("id,name,course_id,position").order("position"),
      supabase.from("topics").select("id,course_id,section_id,status"),
    ]);
  if (cErr) throw cErr;
  if (tErr) throw tErr;

  const done = (rows: { status: string }[]) =>
    rows.filter((r) => r.status === "COMPLETED").length;

  return (courses ?? []).map((c) => {
    const ct = (topics ?? []).filter((t) => t.course_id === c.id);
    return {
      id: c.id,
      name: c.name,
      completed: done(ct),
      total: ct.length,
      pct: ct.length ? Math.round((done(ct) / ct.length) * 100) : 0,
      sections: (sections ?? [])
        .filter((s) => s.course_id === c.id)
        .map((s) => {
          const st = ct.filter((t) => t.section_id === s.id);
          return {
            id: s.id,
            name: s.name,
            completed: done(st),
            total: st.length,
            pct: st.length ? Math.round((done(st) / st.length) * 100) : 0,
          };
        }),
    };
  });
}

/** How the student studied — activity frequency from real stored data only
 *  (spec §12: never fabricate statistics). Returns [] when nothing recorded. */
export async function getActivityBreakdown(supabase: Client) {
  const [{ data: rows, error }, { data: catalog }] = await Promise.all([
    supabase.from("study_session_activities").select("activity_id"),
    supabase.from("study_activities").select("id,label,position").order("position"),
  ]);
  if (error) throw error;

  const counts = new Map<string, number>();
  for (const r of rows ?? []) counts.set(r.activity_id, (counts.get(r.activity_id) ?? 0) + 1);

  return (catalog ?? [])
    .map((a) => ({ id: a.id, label: a.label, count: counts.get(a.id) ?? 0 }))
    .filter((a) => a.count > 0);
}

/** Daily minutes between two dates (inclusive `from`, exclusive `to`). */
export async function getStudySeries(supabase: Client, from: Date, to: Date) {
  const { data, error } = await supabase
    .from("study_sessions")
    .select("date,duration_minutes")
    .gte("date", toDateStr(from))
    .lt("date", toDateStr(to));
  if (error) throw error;

  const byDay = new Map<string, number>();
  for (const s of data ?? [])
    byDay.set(s.date, (byDay.get(s.date) ?? 0) + s.duration_minutes);

  const out: { date: string; minutes: number }[] = [];
  for (const d = new Date(from); d < to; d.setDate(d.getDate() + 1)) {
    const key = toDateStr(d);
    out.push({ date: key, minutes: byDay.get(key) ?? 0 });
  }
  return out;
}
