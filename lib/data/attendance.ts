import type { SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient;

export type LectureStatus = "attended" | "missed" | "excused";

export type LectureRow = {
  id: string;
  course_id: string;
  date: string;         // YYYY-MM-DD
  status: LectureStatus;
  topic_ids: string[];  // topics covered in this lecture (may be empty)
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
  let q = supabase.from("lectures").select("id, course_id, date, status, topic_ids, notes, created_at, updated_at").order("date", { ascending: false }).order("created_at", { ascending: false });
  if (opts.from) q = q.gte("date", opts.from);
  if (opts.to) q = q.lte("date", opts.to);
  if (opts.courseId) q = q.eq("course_id", opts.courseId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as LectureRow[];
}

export async function recordLecture(supabase: Client, input: { course_id: string; date: string; status: LectureStatus; topic_ids?: string[]; notes?: string | null }) {
  const user = await ensureUser(supabase);
  const { data, error } = await supabase.from("lectures").insert({
    user_id: user.id,
    course_id: input.course_id,
    date: input.date,
    status: input.status,
    topic_ids: input.topic_ids ?? [],
    notes: input.notes ?? null,
  }).select("id, course_id, date, status, topic_ids, notes, created_at, updated_at").single();
  if (error) throw error;
  return data as LectureRow;
}

export async function updateLecture(supabase: Client, id: string, patch: Partial<{ course_id: string; date: string; status: LectureStatus; topic_ids: string[]; notes: string | null }>) {
  const { data, error } = await supabase.from("lectures").update(patch).eq("id", id)
    .select("id, course_id, date, status, topic_ids, notes, created_at, updated_at").single();
  if (error) throw error;
  return data as LectureRow;
}

export async function deleteLecture(supabase: Client, id: string) {
  const { error } = await supabase.from("lectures").delete().eq("id", id);
  if (error) throw error;
}

export type CourseAttendance = {
  course_id: string; course_name: string; course_color: string | null;
  attended: number; missed: number; excused: number; total: number; pct: number;
  topics_total: number; topics_covered: number; topics_remaining: number; coverage_pct: number;
};

export type AttendanceStats = {
  overall: { attended: number; missed: number; excused: number; total: number; pct: number };
  by_course: CourseAttendance[];
  week_series: { label: string; date: string; attended: number; missed: number; excused: number; future: boolean }[];
  recent: LectureRow[];
  semester: { topics_total: number; topics_covered: number; topics_remaining: number; coverage_pct: number };
};

// Build attendance stats without RPC — small dataset, done in-app for portability
export async function getAttendanceStats(supabase: Client, opts: { weekStart: string; today: string }): Promise<AttendanceStats> {
  const { data: lecturesRaw, error } = await supabase
    .from("lectures")
    .select("id, course_id, date, status, topic_ids, notes, created_at, updated_at")
    .order("date", { ascending: false });
  if (error) throw error;
  const lectures = (lecturesRaw ?? []) as LectureRow[];

  const { data: coursesRaw } = await supabase.from("courses").select("id, name");
  const courseMap = new Map((coursesRaw ?? []).map((c: any) => [c.id, { name: c.name as string, color: null as string | null }]));

  // Topic counts per course, and per-course covered topic IDs
  const { data: topicsRaw } = await supabase.from("topics").select("id, course_id");
  const topicsByCourse = new Map<string, string[]>();
  for (const tp of (topicsRaw ?? []) as { id: string; course_id: string }[]) {
    const arr = topicsByCourse.get(tp.course_id) ?? [];
    arr.push(tp.id);
    topicsByCourse.set(tp.course_id, arr);
  }
  const coveredByCourse = new Map<string, Set<string>>();
  for (const l of lectures) {
    if (l.status !== "attended") continue;
    const set = coveredByCourse.get(l.course_id) ?? new Set<string>();
    for (const tid of (l.topic_ids ?? [])) set.add(tid);
    coveredByCourse.set(l.course_id, set);
  }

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

  // By course — include every course that has topics, not just those with lectures
  const allCourseIds = new Set<string>([
    ...Array.from(courseMap.keys()),
    ...lectures.map((l) => l.course_id),
  ]);
  const by_course: CourseAttendance[] = Array.from(allCourseIds).map((cid) => {
    const meta = courseMap.get(cid);
    const cLectures = lectures.filter((l) => l.course_id === cid);
    const attended = cLectures.filter((l) => l.status === "attended").length;
    const missed = cLectures.filter((l) => l.status === "missed").length;
    const excused = cLectures.filter((l) => l.status === "excused").length;
    const eligible = attended + missed;
    const pct = eligible > 0 ? Math.round((attended / eligible) * 100) : 0;
    const topics_total = topicsByCourse.get(cid)?.length ?? 0;
    const topics_covered = coveredByCourse.get(cid)?.size ?? 0;
    const topics_remaining = Math.max(0, topics_total - topics_covered);
    const coverage_pct = topics_total > 0 ? Math.round((topics_covered / topics_total) * 100) : 0;
    return {
      course_id: cid, course_name: meta?.name ?? "Course", course_color: meta?.color ?? null,
      attended, missed, excused, total: cLectures.length, pct,
      topics_total, topics_covered, topics_remaining, coverage_pct,
    };
  }).sort((a, b) => (b.total - a.total) || (b.topics_covered - a.topics_covered));

  // Week series (Sun..Sat)
  const weekStart = new Date(opts.weekStart + "T00:00:00");
  const today = opts.today;
  const days: AttendanceStats["week_series"] = [];
  const dayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const toLocalISO = (dt: Date) => {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const day = String(dt.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };
  for (let i = 0; i < 7; i++) {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    const iso = toLocalISO(d);
    const dayLectures = lectures.filter((l) => l.date === iso);
    days.push({
      label: dayLabels[i], date: iso,
      attended: dayLectures.filter((l) => l.status === "attended").length,
      missed: dayLectures.filter((l) => l.status === "missed").length,
      excused: dayLectures.filter((l) => l.status === "excused").length,
      future: iso > today,
    });
  }

  // Semester totals across all courses
  const semTotal = by_course.reduce((s, c) => s + c.topics_total, 0);
  const semCovered = by_course.reduce((s, c) => s + c.topics_covered, 0);
  const semester = {
    topics_total: semTotal,
    topics_covered: semCovered,
    topics_remaining: Math.max(0, semTotal - semCovered),
    coverage_pct: semTotal > 0 ? Math.round((semCovered / semTotal) * 100) : 0,
  };

  return { overall, by_course, week_series: days, recent: lectures.slice(0, 10), semester };
}

// Helper for the (rare) case a user has no active semester when logging: we still allow insert since lectures don't require semester
export async function getActiveSemesterId(supabase: Client) {
  const user = await ensureUser(supabase);
  return ensureSemester(supabase, user.id);
}
