import type { SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient;

export type LectureStatus = "attended" | "missed" | "excused";

export type LectureRow = {
  id: string;
  course_id: string;
  date: string;         // YYYY-MM-DD
  status: LectureStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

async function ensureUser(supabase: Client) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  return user;
}

async function ensureSemester(supabase: Client, userId: string) {
  const { data } = await supabase.from("semesters").select("id").eq("user_id", userId).eq("is_active", true).limit(1).maybeSingle();
  return data?.id as string | undefined;
}

export async function listLectures(supabase: Client, opts: { from?: string; to?: string; courseId?: string } = {}) {
  let q = supabase.from("lectures").select("id, course_id, date, status, notes, created_at, updated_at").order("date", { ascending: false }).order("created_at", { ascending: false });
  if (opts.from) q = q.gte("date", opts.from);
  if (opts.to) q = q.lte("date", opts.to);
  if (opts.courseId) q = q.eq("course_id", opts.courseId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as LectureRow[];
}

export async function recordLecture(supabase: Client, input: { course_id: string; date: string; status: LectureStatus; notes?: string | null }) {
  const user = await ensureUser(supabase);
  const { data, error } = await supabase.from("lectures").insert({
    user_id: user.id,
    course_id: input.course_id,
    date: input.date,
    status: input.status,
    notes: input.notes ?? null,
  }).select("id, course_id, date, status, notes, created_at, updated_at").single();
  if (error) throw error;
  return data as LectureRow;
}

export async function updateLecture(supabase: Client, id: string, patch: Partial<{ course_id: string; date: string; status: LectureStatus; notes: string | null }>) {
  const { data, error } = await supabase.from("lectures").update(patch).eq("id", id)
    .select("id, course_id, date, status, notes, created_at, updated_at").single();
  if (error) throw error;
  return data as LectureRow;
}

export async function deleteLecture(supabase: Client, id: string) {
  const { error } = await supabase.from("lectures").delete().eq("id", id);
  if (error) throw error;
}

export type AttendanceStats = {
  overall: { attended: number; missed: number; excused: number; total: number; pct: number };
  by_course: { course_id: string; course_name: string; course_color: string | null; attended: number; missed: number; excused: number; total: number; pct: number }[];
  week_series: { label: string; date: string; attended: number; missed: number; excused: number; future: boolean }[];
  recent: LectureRow[];
};

// Build attendance stats without RPC — small dataset, done in-app for portability
export async function getAttendanceStats(supabase: Client, opts: { weekStart: string; today: string }): Promise<AttendanceStats> {
  const { data: lecturesRaw, error } = await supabase
    .from("lectures")
    .select("id, course_id, date, status, notes, created_at, updated_at")
    .order("date", { ascending: false });
  if (error) throw error;
  const lectures = (lecturesRaw ?? []) as LectureRow[];

  const { data: coursesRaw } = await supabase.from("courses").select("id, name, color");
  const courseMap = new Map((coursesRaw ?? []).map((c: any) => [c.id, { name: c.name as string, color: (c.color as string | null) ?? null }]));

  // Overall
  const overall = { attended: 0, missed: 0, excused: 0, total: 0, pct: 0 };
  for (const l of lectures) {
    if (l.status === "attended") overall.attended++;
    else if (l.status === "missed") overall.missed++;
    else overall.excused++;
    overall.total++;
  }
  const overallEligible = overall.attended + overall.missed;
  overall.pct = overallEligible > 0 ? Math.round((overall.attended / overallEligible) * 100) : 0;

  // By course
  const byCourseMap = new Map<string, { attended: number; missed: number; excused: number; total: number }>();
  for (const l of lectures) {
    const b = byCourseMap.get(l.course_id) ?? { attended: 0, missed: 0, excused: 0, total: 0 };
    if (l.status === "attended") b.attended++;
    else if (l.status === "missed") b.missed++;
    else b.excused++;
    b.total++;
    byCourseMap.set(l.course_id, b);
  }
  const by_course = Array.from(byCourseMap.entries()).map(([cid, b]) => {
    const eligible = b.attended + b.missed;
    const pct = eligible > 0 ? Math.round((b.attended / eligible) * 100) : 0;
    const meta = courseMap.get(cid);
    return {
      course_id: cid, course_name: meta?.name ?? "Course", course_color: meta?.color ?? null,
      ...b, pct,
    };
  }).sort((a, b) => b.total - a.total);

  // Week series (Sun..Sat)
  const weekStart = new Date(opts.weekStart + "T00:00:00");
  const today = opts.today;
  const days: AttendanceStats["week_series"] = [];
  const dayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  for (let i = 0; i < 7; i++) {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    const iso = d.toISOString().slice(0, 10);
    const dayLectures = lectures.filter((l) => l.date === iso);
    days.push({
      label: dayLabels[i], date: iso,
      attended: dayLectures.filter((l) => l.status === "attended").length,
      missed: dayLectures.filter((l) => l.status === "missed").length,
      excused: dayLectures.filter((l) => l.status === "excused").length,
      future: iso > today,
    });
  }

  return { overall, by_course, week_series: days, recent: lectures.slice(0, 10) };
}

// Helper for the (rare) case a user has no active semester when logging: we still allow insert since lectures don't require semester
export async function getActiveSemesterId(supabase: Client) {
  const user = await ensureUser(supabase);
  return ensureSemester(supabase, user.id);
}
