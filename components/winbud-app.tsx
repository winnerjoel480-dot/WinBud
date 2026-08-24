"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Home, BookOpen, ListChecks, TrendingUp, Sprout, Plus, Minus, Check,
  ChevronLeft, ChevronRight, Settings as SettingsIcon, X, Zap, ArrowRight, Star, Circle,
  Pencil, Trash2, LogOut, Loader2, PlayCircle, RotateCcw, Compass, Target,
  CalendarDays, GraduationCap, XCircle, CheckCircle2, CalendarClock, Clipboard,
} from "lucide-react";

import { createClient } from "@/lib/supabase/client";
import { getSyllabus, getTopicDetail } from "@/lib/data/syllabus";
import { getDashboard } from "@/lib/data/dashboard";
import { recordStudySession, updateStudySession, deleteStudySession } from "@/lib/data/study";
import { setTopicStatus } from "@/lib/data/topics";
import { getCourseProgress, getActivityBreakdown } from "@/lib/data/progress";
import { getSettings, updateSettings, getAchievements } from "@/lib/data/settings";
import { getSessionsForDate, getActivities, type DaySession } from "@/lib/data/sessions";
import { getNextActions, type NextAction } from "@/lib/data/next-actions";
import {
  listLectures, recordLecture, updateLecture, deleteLecture, getAttendanceStats,
  type LectureRow, type LectureStatus, type AttendanceStats,
} from "@/lib/data/attendance";
import {
  getWeeklyPlan, addPlanItem, togglePlanItem, deletePlanItem, updatePlanItem,
  weekStartOf, addDaysISO, type PlanItem,
} from "@/lib/data/plan";
import { useOnline } from "@/lib/offline/useOnline";
import { enqueue, outboxCount, flushOutbox, saveSnapshot, loadSnapshot } from "@/lib/offline/outbox";
import ReviewSheet from "@/components/review-sheet";
import SyllabusImportSheet from "@/components/syllabus-import-sheet";
import {
  minutesToHM, hmToMinutes, toDateStr, weekStart, DAY_LABELS, levelFromXp, BUD_STAGE_LABEL,
} from "@/lib/format";
import type { Syllabus, Course, RecordSessionInput } from "@/lib/types/domain";
import type { TopicStatus, BudStage } from "@/lib/types/database.types";

/* ---------------------------- Theme tokens ---------------------------- */
const THEMES = {
  dark: {
    bg: "#071426", surface: "#0D1D33", primary: "#4DA3FF", secondary: "#7C6CFF",
    growth: "#5EEAD4", text: "#F4F7FB", muted: "#9AA9BC", success: "#55D68A",
    warning: "#F5C451", celebration: "#FFD166",
    border: "rgba(255,255,255,0.08)", surface2: "rgba(255,255,255,0.04)",
    navBg: "rgba(13,29,51,0.92)",
  },
  light: {
    bg: "#F5EFE3", surface: "#FFF9EF", primary: "#315C8C", secondary: "#6B5CC5",
    growth: "#249F8A", text: "#17212B", muted: "#68717C", success: "#278A58",
    warning: "#C78A1B", celebration: "#D99A18",
    border: "rgba(0,0,0,0.08)", surface2: "rgba(0,0,0,0.03)",
    navBg: "rgba(255,249,239,0.92)",
  },
};
type Theme = (typeof THEMES)["dark"];

const BUD_STAGES: BudStage[] = ["SEED", "SPROUT", "YOUNG_BUD", "GROWING_BUD", "FLOURISHING_BUD"];

type Dash = Awaited<ReturnType<typeof getDashboard>>;
type Settings = Awaited<ReturnType<typeof getSettings>>;
type CourseProgress = Awaited<ReturnType<typeof getCourseProgress>>;
type ActivityBreakdown = Awaited<ReturnType<typeof getActivityBreakdown>>;
type Achievements = Awaited<ReturnType<typeof getAchievements>>;
type Activity = { id: string; label: string; position: number };
type ToastState = { title: string; sub?: string; xp?: number } | null;

export default function WinBudApp({ email }: { email: string }) {
  const supabase = useMemo(() => createClient(), []);

  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"home" | "log" | "plan" | "progress" | "bud">("home");
  const [logSub, setLogSub] = useState<"study" | "attendance">("study");
  const [planSub, setPlanSub] = useState<"week" | "topics">("week");
  const [logDate, setLogDate] = useState<string>(() => toDateStr(new Date()));
  const [planWeekStart, setPlanWeekStart] = useState<string>(() => weekStartOf(toDateStr(new Date())));
  const [themeName, setThemeName] = useState<"dark" | "light">("dark");
  const [reduced, setReduced] = useState(false);

  const [syllabus, setSyllabus] = useState<Syllabus | null>(null);
  const [dash, setDash] = useState<Dash | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [courseProgress, setCourseProgress] = useState<CourseProgress>([]);
  const [activityBreakdown, setActivityBreakdown] = useState<ActivityBreakdown>([]);
  const [achievements, setAchievements] = useState<Achievements>([]);
  const [dateSessions, setDateSessions] = useState<DaySession[]>([]);
  const [dateLectures, setDateLectures] = useState<LectureRow[]>([]);
  const [attendanceStats, setAttendanceStats] = useState<AttendanceStats | null>(null);
  const [weekPlan, setWeekPlan] = useState<PlanItem[]>([]);
  const [nextActions, setNextActions] = useState<NextAction[]>([]);

  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [editing, setEditing] = useState<DaySession | null>(null);
  const [editingLecture, setEditingLecture] = useState<LectureRow | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [toast, setToast] = useState<ToastState>(null);
  const [buzzer, setBuzzer] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const online = useOnline();
  const [pending, setPending] = useState(0);
  const [showReview, setShowReview] = useState(false);

  const t: Theme = THEMES[themeName];
  const anim = !reduced;
  const today = useMemo(() => new Date(), []);
  const todayISO = useMemo(() => toDateStr(new Date()), []);

  const showToast = useCallback((s: ToastState) => {
    setToast(s);
    setTimeout(() => setToast(null), 2600);
  }, []);

  const refresh = useCallback(async () => {
    const wkStart = weekStart(new Date());
    const wkStartISO = toDateStr(wkStart);
    const [syl, d, ts, cp, ab, ac, na, ls, as_, wp] = await Promise.all([
      getSyllabus(supabase),
      getDashboard(supabase),
      getSessionsForDate(supabase, logDate),
      getCourseProgress(supabase),
      getActivityBreakdown(supabase),
      getAchievements(supabase),
      getNextActions(supabase),
      listLectures(supabase, { from: logDate, to: logDate }),
      getAttendanceStats(supabase, { weekStart: wkStartISO, today: todayISO }),
      getWeeklyPlan(supabase, planWeekStart),
    ]);
    setSyllabus(syl);
    setDash(d);
    setDateSessions(ts);
    setCourseProgress(cp);
    setActivityBreakdown(ab);
    setAchievements(ac);
    setNextActions(na);
    setDateLectures(ls);
    setAttendanceStats(as_);
    setWeekPlan(wp);
    void saveSnapshot("core", { syl, d, ts, cp, ab, ac, na, ls, as_, wp });
    setPending(await outboxCount());
  }, [supabase, logDate, planWeekStart, todayISO]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const wkStart = weekStart(new Date());
      const wkStartISO = toDateStr(wkStart);

      // 1) INSTANT PAINT: hydrate from the last cached snapshot before any network call.
      //    If we have a snapshot, drop the splash immediately and refine in the background.
      try {
        const core = await loadSnapshot<{ syl: Syllabus; d: Dash; ts: DaySession[]; cp: CourseProgress; ab: ActivityBreakdown; ac: Achievements; na?: NextAction[]; ls?: LectureRow[]; as_?: AttendanceStats; wp?: PlanItem[] }>("core");
        const meta = await loadSnapshot<{ st: Settings; acts: Activity[] }>("meta");
        if (core && !cancelled) {
          setSyllabus(core.syl); setDash(core.d); setDateSessions(core.ts);
          setCourseProgress(core.cp); setActivityBreakdown(core.ab); setAchievements(core.ac);
          if (core.na) setNextActions(core.na);
          if (core.ls) setDateLectures(core.ls);
          if (core.as_) setAttendanceStats(core.as_);
          if (core.wp) setWeekPlan(core.wp);
        }
        if (meta && !cancelled) {
          setSettings(meta.st); setActivities(meta.acts);
          setThemeName(meta.st.theme === "LIGHT" ? "light" : "dark");
          setReduced(meta.st.motion === "REDUCED");
        }
        if (core && meta && !cancelled) setLoading(false); // we have enough to show the app now
      } catch { /* no snapshot yet — first run */ }

      // 2) ESSENTIALS: the two things Home needs. Await only these before first paint on a cold start.
      try {
        const [d, st] = await Promise.all([
          getDashboard(supabase),
          getSettings(supabase),
        ]);
        if (cancelled) return;
        setDash(d);
        setSettings(st);
        const sysDark = typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;
        setThemeName(st.theme === "LIGHT" ? "light" : st.theme === "DARK" ? "dark" : sysDark ? "dark" : "light");
        setReduced(
          st.motion === "REDUCED" ||
            (typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches),
        );
        setLoading(false); // cold start: show the app as soon as the dashboard is ready
      } catch (e) {
        console.error(e);
        if (!cancelled) setLoading(false); // never leave the user stuck on the splash
      }

      // 3) BACKGROUND: everything else streams in without blocking the UI.
      (async () => {
        try {
          const [syl, acts, ts, cp, ab, ac, na, ls, as_, wp] = await Promise.all([
            getSyllabus(supabase),
            getActivities(supabase),
            getSessionsForDate(supabase, todayISO),
            getCourseProgress(supabase),
            getActivityBreakdown(supabase),
            getAchievements(supabase),
            getNextActions(supabase),
            listLectures(supabase, { from: todayISO, to: todayISO }),
            getAttendanceStats(supabase, { weekStart: wkStartISO, today: todayISO }),
            getWeeklyPlan(supabase, weekStartOf(todayISO)),
          ]);
          if (cancelled) return;
          setSyllabus(syl);
          setActivities(acts);
          setDateSessions(ts);
          setCourseProgress(cp);
          setActivityBreakdown(ab);
          setAchievements(ac);
          setNextActions(na);
          setDateLectures(ls);
          setAttendanceStats(as_);
          setWeekPlan(wp);
          // refresh caches with the freshest data
          const dNow = await getDashboard(supabase);
          const stNow = await getSettings(supabase);
          if (cancelled) return;
          setDash(dNow);
          void saveSnapshot("core", { syl, d: dNow, ts, cp, ab, ac, na, ls, as_, wp });
          void saveSnapshot("meta", { st: stNow, acts });
          setPending(await outboxCount());
        } catch (e) {
          console.error(e);
        }
      })();
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, todayISO]);

  // Reload date-specific data when the selected log date changes
  useEffect(() => {
    if (loading) return;
    let cancelled = false;
    (async () => {
      try {
        const [ts, ls] = await Promise.all([
          getSessionsForDate(supabase, logDate),
          listLectures(supabase, { from: logDate, to: logDate }),
        ]);
        if (cancelled) return;
        setDateSessions(ts);
        setDateLectures(ls);
      } catch (e) { console.error(e); }
    })();
    return () => { cancelled = true; };
  }, [logDate, supabase, loading]);

  // Reload plan when navigating weeks
  useEffect(() => {
    if (loading) return;
    let cancelled = false;
    (async () => {
      try {
        const wp = await getWeeklyPlan(supabase, planWeekStart);
        if (!cancelled) setWeekPlan(wp);
      } catch (e) { console.error(e); }
    })();
    return () => { cancelled = true; };
  }, [planWeekStart, supabase, loading]);

  // Flush queued offline writes when connectivity returns.
  useEffect(() => {
    if (!online) return;
    let cancelled = false;
    (async () => {
      if ((await outboxCount()) === 0) return;
      const r = await flushOutbox(supabase);
      if (cancelled) return;
      if (r.synced > 0) {
        await refresh();
        showToast({ title: `Synced ${r.synced} ${r.synced === 1 ? "entry" : "entries"}` });
      }
      setPending(await outboxCount());
    })();
    return () => { cancelled = true; };
  }, [online, supabase, refresh, showToast]);

  /* ---- lookups ---- */
  const courseName = useCallback(
    (id: string | null) => (id ? syllabus?.courses.find((c) => c.id === id)?.name ?? null : null),
    [syllabus],
  );
  const topicTitle = useCallback(
    (id: string | null) => {
      if (!id || !syllabus) return null;
      for (const c of syllabus.courses) {
        const tp = c.topics.find((x) => x.id === id);
        if (tp) return tp.title;
      }
      return null;
    },
    [syllabus],
  );

  /* ---- actions ---- */
  const optimisticDay = (id: string, input: RecordSessionInput): DaySession => ({
    id, date: input.date ? toDateStr(input.date) : logDate,
    durationMinutes: input.durationMinutes, notes: input.notes ?? null,
    courseId: input.courseId ?? null, sectionId: input.sectionId ?? null,
    topicId: input.topicId ?? null, activities: input.activities ?? [],
  });
  const inputDateMatches = (input: RecordSessionInput, iso: string) =>
    (input.date ? toDateStr(input.date) : toDateStr(new Date())) === iso;

  async function handleRecord(input: RecordSessionInput) {
    setBusy(true);
    const clientId = crypto.randomUUID();
    try {
      if (!online) throw new Error("offline");
      const res = await recordStudySession(supabase, input, clientId);
      await flushOutbox(supabase);
      await refresh();
      showToast({
        title: "Study recorded",
        sub: `${minutesToHM(input.durationMinutes)}${input.courseId ? " · " + courseName(input.courseId) : ""}`,
        xp: res.xp_gained,
      });
    } catch {
      await enqueue({ id: clientId, kind: "record", createdAt: Date.now(), clientId, input });
      if (inputDateMatches(input, logDate)) setDateSessions((prev) => [optimisticDay(clientId, input), ...prev]);
      setPending(await outboxCount());
      showToast({ title: "Saved on this device", sub: "It'll sync when you're back online." });
    } finally {
      setBusy(false);
    }
  }

  async function handleEditSave(sessionId: string, input: RecordSessionInput) {
    setBusy(true);
    try {
      if (!online) throw new Error("offline");
      await updateStudySession(supabase, sessionId, input);
      await flushOutbox(supabase);
      await refresh();
      setEditing(null);
      showToast({ title: "Entry updated", sub: minutesToHM(input.durationMinutes) });
    } catch {
      await enqueue({ id: crypto.randomUUID(), kind: "update", createdAt: Date.now(), sessionId, input });
      setDateSessions((prev) => prev.map((s) => (s.id === sessionId ? optimisticDay(sessionId, input) : s)));
      setPending(await outboxCount());
      setEditing(null);
      showToast({ title: "Saved on this device", sub: "It'll sync when you're back online." });
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(sessionId: string) {
    setBusy(true);
    try {
      if (!online) throw new Error("offline");
      await deleteStudySession(supabase, sessionId);
      await flushOutbox(supabase);
      await refresh();
      setEditing(null);
      showToast({ title: "Entry removed" });
    } catch {
      await enqueue({ id: crypto.randomUUID(), kind: "delete", createdAt: Date.now(), sessionId });
      setDateSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setPending(await outboxCount());
      setEditing(null);
      showToast({ title: "Removed on this device", sub: "It'll sync when you're back online." });
    } finally {
      setBusy(false);
    }
  }

  /* ---- attendance handlers ---- */
  async function handleRecordLecture(input: { course_id: string; status: LectureStatus; topic_ids?: string[]; notes?: string | null }) {
    setBusy(true);
    try {
      await recordLecture(supabase, { course_id: input.course_id, status: input.status, date: logDate, topic_ids: input.topic_ids, notes: input.notes });
      await refresh();
      const topicCount = input.topic_ids?.length ?? 0;
      showToast({
        title: input.status === "attended" ? "Marked attended" : input.status === "missed" ? "Marked missed" : "Marked excused",
        sub: `${courseName(input.course_id) ?? ""}${topicCount > 0 ? ` · ${topicCount} ${topicCount === 1 ? "topic" : "topics"}` : ""}`,
      });
    } catch (e) {
      console.error(e);
      showToast({ title: "Couldn't save lecture", sub: "Please try again." });
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateLecture(id: string, patch: Partial<{ status: LectureStatus; course_id: string; date: string; topic_ids: string[]; notes: string | null }>) {
    setBusy(true);
    try {
      await updateLecture(supabase, id, patch);
      await refresh();
      setEditingLecture(null);
      showToast({ title: "Lecture updated" });
    } catch (e) {
      console.error(e);
      showToast({ title: "Couldn't update lecture", sub: "Please try again." });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteLecture(id: string) {
    setBusy(true);
    try {
      await deleteLecture(supabase, id);
      await refresh();
      setEditingLecture(null);
      showToast({ title: "Lecture removed" });
    } catch (e) {
      console.error(e);
      showToast({ title: "Couldn't remove lecture", sub: "Please try again." });
    } finally {
      setBusy(false);
    }
  }

  /* ---- plan handlers ---- */
  async function handleAddPlanItem(input: { day_of_week: number; title: string; course_id?: string | null; topic_id?: string | null }) {
    setBusy(true);
    try {
      await addPlanItem(supabase, { week_start: planWeekStart, ...input });
      const wp = await getWeeklyPlan(supabase, planWeekStart);
      setWeekPlan(wp);
      showToast({ title: "Added to plan" });
    } catch (e) {
      console.error(e);
      showToast({ title: "Couldn't add item", sub: "Please try again." });
    } finally {
      setBusy(false);
    }
  }

  async function handleTogglePlanItem(id: string, done: boolean) {
    setWeekPlan((prev) => prev.map((p) => p.id === id ? { ...p, done } : p));  // optimistic
    try {
      await togglePlanItem(supabase, id, done);
    } catch (e) {
      console.error(e);
      setWeekPlan((prev) => prev.map((p) => p.id === id ? { ...p, done: !done } : p));
      showToast({ title: "Couldn't update item", sub: "Please try again." });
    }
  }

  async function handleDeletePlanItem(id: string) {
    setWeekPlan((prev) => prev.filter((p) => p.id !== id));
    try {
      await deletePlanItem(supabase, id);
      showToast({ title: "Removed" });
    } catch (e) {
      console.error(e);
      const wp = await getWeeklyPlan(supabase, planWeekStart);
      setWeekPlan(wp);
    }
  }

  async function handleStatus(topicId: string, status: TopicStatus) {
    setBusy(true);
    try {
      const res = await setTopicStatus(supabase, topicId, status);
      await refresh();
      if (res.milestone) setBuzzer(res.milestone);
      else if (status === "COMPLETED") showToast({ title: "Topic completed 🎉", xp: res.xp_gained });
    } catch (e) {
      console.error(e);
      showToast({ title: "Couldn't update topic", sub: "Please try again." });
    } finally {
      setBusy(false);
    }
  }

  async function saveSettings(patch: Partial<Settings>) {
    try {
      const updated = await updateSettings(supabase, patch);
      setSettings(updated);
    } catch (e) {
      console.error(e);
    }
  }

  /* ---- shared styles ---- */
  const card: React.CSSProperties = {
    background: t.surface, border: `1px solid ${t.border}`, borderRadius: 18, padding: 16,
  };
  const label: React.CSSProperties = { color: t.muted, fontSize: 12, letterSpacing: 0.3, fontWeight: 600 };

  if (loading) {
    return (
      <div style={{ background: THEMES.dark.bg, color: THEMES.dark.text, minHeight: "100vh", display: "grid", placeItems: "center", fontFamily: "'Plus Jakarta Sans',sans-serif" }}>
        <div style={{ textAlign: "center" }}>
          <Loader2 size={30} style={{ animation: "wbSpin 1s linear infinite", color: THEMES.dark.growth }} />
          <div style={{ marginTop: 12, color: THEMES.dark.muted }}>Loading your progress…</div>
        </div>
      </div>
    );
  }

  const selectedTopic = selectedTopicId
    ? syllabus?.courses.flatMap((c) => c.topics).find((x) => x.id === selectedTopicId) ?? null
    : null;

  return (
    <div style={{ background: t.bg, color: t.text, minHeight: "100vh", fontFamily: "'Plus Jakarta Sans','Inter',system-ui,sans-serif" }}>
      <div style={{ maxWidth: 480, margin: "0 auto", minHeight: "100vh", position: "relative", paddingBottom: 92 }}>
        {(!online || pending > 0) && (
          <div style={{ background: !online ? `${t.warning}1f` : `${t.growth}1f`, color: !online ? t.warning : t.growth, fontSize: 12, fontWeight: 600, textAlign: "center", padding: "7px 12px", borderBottom: `1px solid ${t.border}` }}>
            {!online
              ? `You're offline — changes are saved on this device${pending > 0 ? ` (${pending} to sync)` : ""}`
              : `Syncing ${pending} ${pending === 1 ? "entry" : "entries"}…`}
          </div>
        )}
        {selectedTopic ? (
          <TopicDetailScreen
            {...{ t, card, label, supabase, topicId: selectedTopic.id, course: courseName(selectedTopic.courseId),
              section: selectedTopic.sectionName, title: selectedTopic.title, lecturer: selectedTopic.lecturer,
              status: selectedTopic.status, busy, onStatus: handleStatus, onBack: () => setSelectedTopicId(null) }}
          />
        ) : (
          <div key={tab} className={anim ? "wb-screen-in" : ""} style={{ padding: 18 }}>
            {tab === "home" && (dash ? (
              <HomeScreen
                {...{ t, card, label, email, dash, settings, anim, attendanceStats, weekPlan,
                  onQuickRecord: () => { setTab("log"); setLogSub("study"); },
                  onQuickAttendance: () => { setTab("log"); setLogSub("attendance"); },
                  onViewTopic: (id) => setSelectedTopicId(id),
                  onOpenPlan: () => { setTab("plan"); setPlanSub("week"); },
                  onSettings: () => setShowSettings(true), onReview: () => setShowReview(true) }}
              />
            ) : (
              <div style={{ textAlign: "center", paddingTop: 60, color: t.muted }}>
                <Loader2 size={24} style={{ animation: "wbSpin 1s linear infinite", color: t.growth, marginBottom: 10 }} />
                <div style={{ fontSize: 14 }}>Loading dashboard…</div>
              </div>
            ))}
            {tab === "log" && (
              <LogScreen
                {...{ t, card, label, sub: logSub, setSub: setLogSub, logDate, setLogDate, todayISO, anim,
                  courses: syllabus?.courses ?? [], activities, busy,
                  daySessions: dateSessions, dayLectures: dateLectures,
                  courseName, topicTitle,
                  onRecord: handleRecord, onEdit: (s) => setEditing(s), onDelete: handleDelete,
                  onRecordLecture: handleRecordLecture,
                  onEditLecture: (l) => setEditingLecture(l), onDeleteLecture: handleDeleteLecture,
                  syllabus, attendanceStats }}
              />
            )}
            {tab === "plan" && (
              <PlanScreen
                {...{ t, card, label, sub: planSub, setSub: setPlanSub, syllabus, anim,
                  weekStart: planWeekStart, setWeekStart: setPlanWeekStart, todayISO,
                  items: weekPlan, courses: syllabus?.courses ?? [],
                  onAdd: handleAddPlanItem, onToggle: handleTogglePlanItem, onDelete: handleDeletePlanItem,
                  onOpenTopic: (id) => setSelectedTopicId(id) }}
              />
            )}
            {tab === "progress" && (dash ? (
              <ProgressScreen {...{ t, card, label, dash, courseProgress, activityBreakdown, attendanceStats, anim, supabase }} />
            ) : (
              <div style={{ textAlign: "center", paddingTop: 60, color: t.muted }}>
                <Loader2 size={24} style={{ animation: "wbSpin 1s linear infinite", color: t.growth, marginBottom: 10 }} />
                <div style={{ fontSize: 14 }}>Loading progress…</div>
              </div>
            ))}
            {tab === "bud" && (dash ? (
              <BudScreen {...{ t, card, label, dash, achievements, anim }} />
            ) : (
              <div style={{ textAlign: "center", paddingTop: 60, color: t.muted }}>
                <Loader2 size={24} style={{ animation: "wbSpin 1s linear infinite", color: t.growth, marginBottom: 10 }} />
                <div style={{ fontSize: 14 }}>Loading…</div>
              </div>
            ))}
          </div>
        )}

        <BottomNav {...{ t, tab, anim, active: !selectedTopic, onSelect: (id) => { setSelectedTopicId(null); setTab(id); } }} />
      </div>

      {toast && <Toast t={t} toast={toast} anim={anim} />}
      {buzzer && <GoldenBuzzer t={t} pct={buzzer} anim={anim} onClose={() => setBuzzer(null)} />}
      {showReview && (
        <ReviewSheet t={t} supabase={supabase} weekStart={weekStart(today)}
          onClose={() => { setShowReview(false); if (online) void refresh(); }} />
      )}
      {editing && (
        <EditSheet
          {...{ t, card, label, session: editing, courses: syllabus?.courses ?? [], activities, busy,
            onClose: () => setEditing(null), onSave: handleEditSave, onDelete: handleDelete }}
        />
      )}
      {editingLecture && (
        <LectureEditSheet
          {...{ t, card, label, lecture: editingLecture, courses: syllabus?.courses ?? [], syllabus, busy,
            onClose: () => setEditingLecture(null), onSave: handleUpdateLecture, onDelete: handleDeleteLecture }}
        />
      )}
      {showSettings && settings && (
        <SettingsSheet
          {...{ t, card, settings, themeName, setThemeName, reduced, setReduced, saveSettings,
            onImportSyllabus: () => { setShowSettings(false); setShowImport(true); },
            onClose: () => setShowSettings(false) }}
        />
      )}
      {showImport && (
        <SyllabusImportSheet
          t={t}
          onClose={() => setShowImport(false)}
          onImported={async () => { setShowImport(false); await refresh(); }}
        />
      )}
    </div>
  );
}

/* ============================ Navigation ============================ */
function BottomNav({ t, tab, anim, active, onSelect }: {
  t: Theme; tab: string; anim: boolean; active: boolean;
  onSelect: (id: "home" | "log" | "plan" | "progress" | "bud") => void;
}) {
  const items = [
    { id: "home", label: "Home", Icon: Home },
    { id: "log", label: "Log", Icon: BookOpen },
    { id: "plan", label: "Plan", Icon: CalendarDays },
    { id: "progress", label: "Progress", Icon: TrendingUp },
    { id: "bud", label: "Bud", Icon: Sprout },
  ] as const;
  return (
    <nav role="navigation" aria-label="Primary" style={{
      position: "fixed", bottom: 0, left: 0, right: 0, maxWidth: 480, margin: "0 auto",
      background: t.navBg, backdropFilter: "blur(12px)", borderTop: `1px solid ${t.border}`,
      display: "grid", gridTemplateColumns: "repeat(5,1fr)", padding: "8px 6px 14px",
    }}>
      {items.map(({ id, label, Icon }) => {
        const on = tab === id && active;
        return (
          <button key={id} onClick={() => onSelect(id)} aria-current={on ? "page" : undefined} aria-label={label}
            className="wb-tap" style={{ background: "none", border: "none", cursor: "pointer",
              display: "flex", flexDirection: "column", alignItems: "center", gap: 4,
              color: on ? t.primary : t.muted, padding: "4px 0" }}>
            <span style={{ display: "grid", placeItems: "center", width: 40, height: 30, borderRadius: 12,
              background: on ? `${t.primary}22` : "transparent", transition: anim ? "background .2s" : "none" }}>
              <Icon size={20} />
            </span>
            <span style={{ fontSize: 11, fontWeight: on ? 700 : 500 }}>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}

/* ============================ Home ============================ */
/* ============================ Home (simplified) ============================ */
function HomeScreen({ t, card, label, email, dash, settings, anim, attendanceStats, weekPlan, onQuickRecord, onQuickAttendance, onViewTopic, onOpenPlan, onSettings, onReview }: {
  t: Theme; card: React.CSSProperties; label: React.CSSProperties; email: string;
  dash: Dash; settings: Settings | null; anim: boolean;
  attendanceStats: AttendanceStats | null; weekPlan: PlanItem[];
  onQuickRecord: () => void; onQuickAttendance: () => void;
  onViewTopic: (id: string) => void; onOpenPlan: () => void;
  onSettings: () => void; onReview: () => void;
}) {
  const dailyTarget = settings?.daily_target_minutes ?? 240;
  const studyPct = Math.min(100, Math.round((dash.today_minutes / dailyTarget) * 100));
  const today = new Date();
  const todayDow = today.getDay();
  const todayPlan = weekPlan.filter((p) => p.day_of_week === todayDow);
  const todayPlanDone = todayPlan.filter((p) => p.done).length;
  const attToday = attendanceStats?.week_series.find((d) => d.date === toDateStr(today));
  const attTodayTotal = (attToday?.attended ?? 0) + (attToday?.missed ?? 0);
  const streakOn = dash.study_days > 0;

  const hour = today.getHours();
  const greet = hour < 5 ? "Late night" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : hour < 21 ? "Good evening" : "Good night";
  const nameBit = (email.split("@")[0] || "Scholar").split(".")[0];

  return (
    <div>
      {/* Header — greeting + level + settings */}
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: -0.3, textTransform: "capitalize" }}>
            {greet}, {nameBit} 👋
          </div>
          <div style={{ color: t.muted, fontSize: 13, marginTop: 2 }}>
            {today.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span title={`Level ${dash.level}`} style={{ fontSize: 12, fontWeight: 700, color: t.celebration, background: `${t.celebration}1e`, padding: "6px 10px", borderRadius: 999 }}>
            <Zap size={12} style={{ verticalAlign: -1 }} /> Lv {dash.level}
          </span>
          <button aria-label="Settings" onClick={onSettings} className="wb-tap"
            style={{ background: t.surface2, border: `1px solid ${t.border}`, color: t.text, borderRadius: 12, padding: 8, cursor: "pointer" }}>
            <SettingsIcon size={18} />
          </button>
        </div>
      </header>

      {/* Card 1: Today at a glance — study ring + attendance chip + streak */}
      <div style={{ ...card, marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <RingProgress t={t} pct={studyPct} size={92} strokeWidth={9} color={t.primary} anim={anim}
            label={<div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: t.text, lineHeight: 1 }}>{dash.today_minutes ? minutesToHM(dash.today_minutes) : "0h"}</div>
              <div style={{ fontSize: 10, color: t.muted, marginTop: 2 }}>of {minutesToHM(dailyTarget)}</div>
            </div>} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ ...label, marginBottom: 6 }}>TODAY</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 13, color: t.muted }}>
                  <GraduationCap size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
                  Lectures
                </span>
                <span style={{ fontSize: 13, fontWeight: 700, color: attTodayTotal > 0 ? t.text : t.muted }}>
                  {attTodayTotal > 0 ? `${attToday?.attended ?? 0}/${attTodayTotal}` : "—"}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 13, color: t.muted }}>
                  <Clipboard size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
                  Planned
                </span>
                <span style={{ fontSize: 13, fontWeight: 700, color: todayPlan.length > 0 ? t.text : t.muted }}>
                  {todayPlan.length > 0 ? `${todayPlanDone}/${todayPlan.length}` : "None"}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 13, color: t.muted }}>
                  <Zap size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
                  Streak
                </span>
                <span style={{ fontSize: 13, fontWeight: 700, color: streakOn ? t.celebration : t.muted }}>
                  {dash.study_days} {dash.study_days === 1 ? "day" : "days"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Card 2: Next action */}
      {dash.next_topic ? (
        <div style={{ ...card, marginBottom: 12, borderColor: `${t.primary}55` }}>
          <div style={{ ...label, color: t.primary, marginBottom: 6 }}>UP NEXT</div>
          <div style={{ fontSize: 17, fontWeight: 700, margin: "4px 0 2px" }}>
            {dash.next_topic.status === "IN_PROGRESS" ? "Continue " : "Start "}{dash.next_topic.title}
          </div>
          <div style={{ color: t.muted, fontSize: 13, marginBottom: 12 }}>
            {dash.next_topic.course}{dash.next_topic.section ? ` · ${dash.next_topic.section}` : ""}
          </div>
          <button className="wb-tap" onClick={() => dash.next_topic && onViewTopic(dash.next_topic.id)} style={ghostBtn(t)}>
            Open topic <ArrowRight size={16} />
          </button>
        </div>
      ) : (
        <div style={{ ...card, marginBottom: 12 }}>
          <div style={{ marginTop: 4, color: t.success, fontWeight: 700 }}>
            <Check size={16} style={{ verticalAlign: -2 }} /> Syllabus complete — outstanding.
          </div>
        </div>
      )}

      {/* Actions */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
        <button className="wb-tap" onClick={onQuickAttendance} style={ghostBtn(t)}>
          <GraduationCap size={16} /> Log lecture
        </button>
        <button className="wb-tap" onClick={onOpenPlan} style={ghostBtn(t)}>
          <CalendarDays size={16} /> Plan week
        </button>
      </div>
      <button className="wb-tap" onClick={onQuickRecord} style={primaryBtn(t)}>
        <Plus size={20} /> Record study
      </button>

      {/* Weekly review — subtle secondary */}
      <button className="wb-tap" onClick={onReview} style={{ ...ghostBtn(t), marginTop: 10, opacity: 0.85 }}>
        <TrendingUp size={16} /> Weekly review
      </button>
    </div>
  );
}

function NextActionRow({ t, action, onClick }: { t: Theme; action: NextAction; onClick: () => void }) {
  const accent =
    action.icon_hint === "continue" ? t.primary
    : action.icon_hint === "review" ? t.secondary
    : action.icon_hint === "course" ? t.growth
    : action.icon_hint === "target" ? t.celebration
    : t.growth; // start
  const Icon =
    action.icon_hint === "continue" ? PlayCircle
    : action.icon_hint === "review" ? RotateCcw
    : action.icon_hint === "course" ? Compass
    : action.icon_hint === "target" ? Target
    : Sprout;
  return (
    <button className="wb-tap" onClick={onClick}
      style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "left", padding: "10px 12px",
        background: `${accent}10`, border: `1px solid ${accent}33`, borderRadius: 12, cursor: "pointer",
        color: t.text, width: "100%", fontFamily: "inherit" }}>
      <div aria-hidden style={{ background: `${accent}22`, color: accent, width: 34, height: 34, borderRadius: 10,
        display: "grid", placeItems: "center", flexShrink: 0 }}>
        <Icon size={18} />
      </div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{action.title}</div>
        <div style={{ fontSize: 11, color: t.muted, marginTop: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{action.subtitle}</div>
      </div>
      <ArrowRight size={16} style={{ color: t.muted, flexShrink: 0 }} />
    </button>
  );
}

/* ============================ Study + form ============================ */
function StudyScreen({ t, card, label, courses, activities, busy, today, courseName, topicTitle, anim, onRecord, onEdit, onDelete, sessionDate }: {
  t: Theme; card: React.CSSProperties; label: React.CSSProperties; courses: Course[];
  activities: Activity[]; busy: boolean; today: DaySession[];
  courseName: (id: string | null) => string | null; topicTitle: (id: string | null) => string | null;
  anim: boolean; onRecord: (i: RecordSessionInput) => void; onEdit: (s: DaySession) => void; onDelete: (id: string) => void;
  sessionDate?: string;
}) {
  const cumulative = today.reduce((sum, s) => sum + s.durationMinutes, 0);
  const isFuture = sessionDate ? sessionDate > toDateStr(new Date()) : false;

  // Group entries by course for the "different courses" clarity
  const grouped = new Map<string, { name: string; minutes: number; count: number; color?: string | null }>();
  for (const s of today) {
    const cid = s.courseId ?? "__none__";
    const name = courseName(s.courseId) ?? "General";
    const color: string | null = null;
    const cur = grouped.get(cid) ?? { name, minutes: 0, count: 0, color };
    cur.minutes += s.durationMinutes;
    cur.count += 1;
    grouped.set(cid, cur);
  }
  const groupList = Array.from(grouped.values()).sort((a, b) => b.minutes - a.minutes);

  return (
    <div>
      {/* Cumulative summary — the "merged daily total" the app promised */}
      {today.length > 0 && (
        <div style={{ ...card, marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: groupList.length > 1 ? 12 : 0 }}>
            <div>
              <div style={label}>DAY TOTAL</div>
              <div style={{ fontSize: 28, fontWeight: 800, color: t.primary, lineHeight: 1.05, marginTop: 2 }}>{minutesToHM(cumulative)}</div>
              <div style={{ fontSize: 12, color: t.muted, marginTop: 2 }}>{today.length} {today.length === 1 ? "entry" : "entries"}</div>
            </div>
          </div>
          {groupList.length > 1 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {groupList.map((g, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 2, background: g.color ?? t.primary }} />
                  <span style={{ flex: 1, fontSize: 12, color: t.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{g.name}</span>
                  <span style={{ fontSize: 12, fontWeight: 700 }}>{minutesToHM(g.minutes)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {!isFuture && (
        <StudyForm t={t} card={card} label={label} courses={courses} activities={activities} busy={busy}
          submitLabel={sessionDate && sessionDate !== toDateStr(new Date()) ? "Add entry for this day" : "Record study session"}
          onSubmit={onRecord} defaultDate={sessionDate} />
      )}
      {isFuture && (
        <div style={{ ...card, textAlign: "center", padding: "20px 14px" }}>
          <CalendarClock size={22} style={{ color: t.muted, marginBottom: 6 }} />
          <div style={{ fontSize: 13, color: t.muted }}>You can&apos;t log study for a future date.</div>
        </div>
      )}

      <div style={{ marginTop: 22 }}>
        <div style={{ ...label, marginBottom: 8 }}>ENTRIES</div>
        {today.length === 0 ? (
          <div style={{ ...card, color: t.muted, fontSize: 14, textAlign: "center", padding: "20px 14px" }}>
            {sessionDate === toDateStr(new Date()) || !sessionDate
              ? "No entries yet today. Your first win starts here. 🌱"
              : "No entries for this day."}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {today.map((s) => (
              <div key={s.id} style={{ ...card, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700 }}>{minutesToHM(s.durationMinutes)}</div>
                  <div style={{ color: t.muted, fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {topicTitle(s.topicId) ?? courseName(s.courseId) ?? "General study"}
                    {s.activities.length ? ` · ${s.activities.length} ${s.activities.length === 1 ? "activity" : "activities"}` : ""}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button aria-label="Edit entry" className="wb-tap" onClick={() => onEdit(s)}
                    style={{ background: t.surface2, border: `1px solid ${t.border}`, color: t.text, borderRadius: 10, padding: 9, cursor: "pointer" }}>
                    <Pencil size={16} />
                  </button>
                  <button aria-label="Delete entry" disabled={busy} className="wb-tap" onClick={() => onDelete(s.id)}
                    style={{ background: t.surface2, border: `1px solid ${t.border}`, color: t.warning, borderRadius: 10, padding: 9, cursor: "pointer" }}>
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function StudyForm({ t, card, label, courses, activities, busy, submitLabel, initial, onSubmit, defaultDate }: {
  t: Theme; card: React.CSSProperties; label: React.CSSProperties; courses: Course[];
  activities: Activity[]; busy: boolean; submitLabel: string;
  initial?: DaySession; onSubmit: (i: RecordSessionInput) => void;
  defaultDate?: string;
}) {
  const [hours, setHours] = useState(initial ? Math.floor(initial.durationMinutes / 60) : 1);
  const [minutes, setMinutes] = useState(initial ? initial.durationMinutes % 60 : 0);
  const [date, setDate] = useState(initial ? initial.date : (defaultDate ?? toDateStr(new Date())));
  useEffect(() => {
    if (!initial && defaultDate) setDate(defaultDate);
  }, [defaultDate, initial]);
  const [courseId, setCourseId] = useState<string>(initial?.courseId ?? "");
  const [sectionId, setSectionId] = useState<string>(initial?.sectionId ?? "");
  const [topicId, setTopicId] = useState<string>(initial?.topicId ?? "");
  const [acts, setActs] = useState<string[]>(initial?.activities ?? []);
  const [notes, setNotes] = useState<string>(initial?.notes ?? "");

  const total = hours * 60 + minutes;
  const course = courses.find((c) => c.id === courseId);
  const hasSections = (course?.sections.length ?? 0) > 0;
  const courseTopics = (course?.topics ?? []).filter((tp) => !sectionId || tp.sectionId === sectionId);

  const toggle = (id: string) => setActs((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));
  const preset = (m: number) => { setHours(Math.floor(m / 60)); setMinutes(m % 60); };

  return (
    <div>
      <div style={{ ...card, marginBottom: 12 }}>
        <div style={label}>DURATION</div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 18, margin: "10px 0" }}>
          <Stepper t={t} label="hours" value={hours} onChange={(v) => setHours(Math.max(0, Math.min(12, v)))} />
          <div style={{ fontSize: 32, fontWeight: 800, color: t.muted }}>:</div>
          <Stepper t={t} label="mins" value={minutes} step={5} onChange={(v) => setMinutes((v + 60) % 60)} />
        </div>
        <div style={{ textAlign: "center", color: t.primary, fontWeight: 700, marginBottom: 10 }}>
          {minutesToHM(total)} · stored as {total} min
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
          {[30, 60, 120, 180].map((m) => (
            <button key={m} className="wb-tap" onClick={() => preset(m)} style={chip(t)}>{minutesToHM(m)}</button>
          ))}
        </div>
      </div>

      <div style={{ ...card, marginBottom: 12 }}>
        <div style={label}>DATE</div>
        <input type="date" value={date} max={toDateStr(new Date())} onChange={(e) => setDate(e.target.value)}
          style={{ marginTop: 8, width: "100%", padding: 12, borderRadius: 12, background: t.surface2, color: t.text, border: `1px solid ${t.border}`, fontSize: 14, colorScheme: t.bg === "#071426" ? "dark" : "light" }} />
      </div>

      <div style={{ ...card, marginBottom: 12 }}>
        <div style={label}>COURSE <span style={{ fontWeight: 500 }}>· optional</span></div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          {courses.map((c) => (
            <button key={c.id} className="wb-tap" onClick={() => { setCourseId(c.id); setSectionId(""); setTopicId(""); }}
              style={selChip(t, courseId === c.id)}>{c.name}</button>
          ))}
        </div>
        {hasSections && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            {course!.sections.map((s) => (
              <button key={s.id} className="wb-tap" onClick={() => { setSectionId(s.id); setTopicId(""); }}
                style={selChip(t, sectionId === s.id, t.secondary)}>{s.name}</button>
            ))}
          </div>
        )}
        {courseId && courseTopics.length > 0 && (
          <select value={topicId} onChange={(e) => setTopicId(e.target.value)}
            style={{ marginTop: 12, width: "100%", padding: 12, borderRadius: 12, background: t.surface2, color: t.text, border: `1px solid ${t.border}`, fontSize: 14 }}>
            <option value="">Topic (optional)…</option>
            {courseTopics.map((tp) => (<option key={tp.id} value={tp.id}>{tp.title}</option>))}
          </select>
        )}
      </div>

      <div style={{ ...card, marginBottom: 12 }}>
        <div style={label}>ACTIVITIES <span style={{ fontWeight: 500 }}>· optional</span></div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          {activities.map((a) => (
            <button key={a.id} className="wb-tap" onClick={() => toggle(a.id)} style={selChip(t, acts.includes(a.id), t.growth)}>
              {acts.includes(a.id) && <Check size={13} style={{ verticalAlign: -2, marginRight: 3 }} />}{a.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ ...card, marginBottom: 16 }}>
        <div style={label}>NOTES <span style={{ fontWeight: 500 }}>· optional</span></div>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Anything worth remembering…"
          style={{ marginTop: 8, width: "100%", padding: 12, borderRadius: 12, resize: "vertical", background: t.surface2, color: t.text, border: `1px solid ${t.border}`, fontSize: 14, fontFamily: "inherit" }} />
      </div>

      <button className="wb-tap" disabled={total <= 0 || busy}
        onClick={() => onSubmit({ courseId: courseId || null, sectionId: sectionId || null, topicId: topicId || null, date: new Date(`${date}T00:00:00`), durationMinutes: total, notes, activities: acts })}
        style={{ ...primaryBtn(t), opacity: total <= 0 || busy ? 0.5 : 1 }}>
        {busy ? <Loader2 size={18} style={{ animation: "wbSpin 1s linear infinite" }} /> : null} {submitLabel}
      </button>
    </div>
  );
}

/* ============================ Topics ============================ */
function TopicsScreen({ t, card, label, syllabus, onOpen }: {
  t: Theme; card: React.CSSProperties; label: React.CSSProperties; syllabus: Syllabus; onOpen: (id: string) => void;
}) {
  const [open, setOpen] = useState<string>(syllabus.courses[0]?.id ?? "");
  return (
    <div>
      <h1 style={{ fontSize: 22, fontWeight: 800, marginBottom: 2 }}>Topics</h1>
      <p style={{ color: t.muted, fontSize: 14, marginBottom: 16 }}>400 Level MBBS · what remains</p>
      {syllabus.courses.map((c) => {
        const isOpen = open === c.id;
        return (
          <div key={c.id} style={{ ...card, marginBottom: 12, padding: 0, overflow: "hidden" }}>
            <button className="wb-tap" onClick={() => setOpen(isOpen ? "" : c.id)}
              style={{ width: "100%", background: "none", border: "none", cursor: "pointer", color: t.text, padding: 16, textAlign: "left" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ fontWeight: 700, fontSize: 16 }}>{c.name}</div>
                <div style={{ fontSize: 13, color: t.growth, fontWeight: 700 }}>{c.completed}/{c.total} · {c.pct}%</div>
              </div>
              <div style={{ marginTop: 10 }}><Progress t={t} pct={c.pct} color={t.growth} anim /></div>
            </button>
            {isOpen && (
              <div style={{ borderTop: `1px solid ${t.border}` }}>
                {c.topics.map((tp) => (
                  <button key={tp.id} className="wb-tap" onClick={() => onOpen(tp.id)}
                    style={{ width: "100%", background: "none", border: "none", cursor: "pointer", color: t.text, padding: "12px 16px", textAlign: "left", borderTop: `1px solid ${t.border}`, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                      <StatusDot t={t} status={tp.status} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tp.title}</div>
                        {tp.sectionName && <div style={{ fontSize: 11, color: t.muted }}>{tp.sectionName}</div>}
                      </div>
                    </div>
                    <StatusPill t={t} status={tp.status} />
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function TopicDetailScreen({ t, card, label, supabase, topicId, course, section, title, lecturer, status, busy, onStatus, onBack }: {
  t: Theme; card: React.CSSProperties; label: React.CSSProperties; supabase: ReturnType<typeof createClient>;
  topicId: string; course: string | null; section: string | null; title: string; lecturer: string | null;
  status: TopicStatus; busy: boolean; onStatus: (id: string, s: TopicStatus) => void; onBack: () => void;
}) {
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof getTopicDetail>> | null>(null);
  useEffect(() => {
    let c = false;
    getTopicDetail(supabase, topicId).then((d) => !c && setDetail(d)).catch(console.error);
    return () => { c = true; };
  }, [supabase, topicId, status]);

  return (
    <div className="wb-screen-in" style={{ padding: 18 }}>
      <button className="wb-tap" onClick={onBack} style={{ ...ghostBtn(t), width: "auto", marginBottom: 14 }}>
        <ChevronLeft size={18} /> Topics
      </button>

      <div style={{ ...card, marginBottom: 12 }}>
        <div style={label}>{course}{section ? ` · ${section}` : ""}</div>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: "6px 0 10px" }}>{title}</h1>
        <StatusPill t={t} status={status} big />
        {lecturer && (
          <div style={{ marginTop: 10, fontSize: 13, color: t.muted }}>
            Lecturer · <span style={{ color: t.text, fontWeight: 600 }}>{lecturer}</span>
          </div>
        )}
      </div>

      <div style={{ ...card, marginBottom: 12 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          <Mini t={t} k="Last studied" v={detail?.lastStudiedOn ? new Date(detail.lastStudiedOn).toLocaleDateString() : "No study data recorded"} />
          <Mini t={t} k="Study sessions" v={`${detail?.sessionCount ?? 0}`} />
          <Mini t={t} k="Total time" v={detail && detail.totalMinutes > 0 ? minutesToHM(detail.totalMinutes) : "No study data recorded"} />
          <Mini t={t} k="Status" v={status.replace("_", " ").toLowerCase()} cap />
        </div>
      </div>

      <div style={{ ...card, marginBottom: 12 }}>
        <div style={label}>SET STATUS</div>
        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          {(["NOT_STARTED", "IN_PROGRESS", "COMPLETED"] as TopicStatus[]).map((s) => (
            <button key={s} className="wb-tap" disabled={busy} onClick={() => onStatus(topicId, s)}
              style={{ ...selChip(t, status === s), flex: 1, justifyContent: "center", textAlign: "center" }}>
              {s === "NOT_STARTED" ? "Not started" : s === "IN_PROGRESS" ? "In progress" : "Completed"}
            </button>
          ))}
        </div>
      </div>

      {status !== "COMPLETED" && (
        <button className="wb-tap" disabled={busy} onClick={() => onStatus(topicId, "COMPLETED")} style={{ ...primaryBtn(t), background: t.success }}>
          <Check size={18} /> Mark complete
        </button>
      )}
    </div>
  );
}

/* ============================ Progress ============================ */
function ProgressScreen({ t, card, label, dash: liveDash, courseProgress, activityBreakdown, attendanceStats: liveAttendance, anim, supabase }: {
  t: Theme; card: React.CSSProperties; label: React.CSSProperties; dash: Dash;
  courseProgress: CourseProgress; activityBreakdown: ActivityBreakdown;
  attendanceStats: AttendanceStats | null; anim: boolean;
  supabase: ReturnType<typeof createClient>;
}) {
  const todayISO = useMemo(() => toDateStr(new Date()), []);
  const thisWeekStart = useMemo(() => weekStartOf(todayISO), [todayISO]);
  const [progressWeekStart, setProgressWeekStart] = useState(thisWeekStart);
  const isCurrentWeek = progressWeekStart === thisWeekStart;

  // For the current week, use the live data already loaded. For other weeks, fetch on demand.
  const [historyDash, setHistoryDash] = useState<Dash | null>(null);
  const [historyAttendance, setHistoryAttendance] = useState<AttendanceStats | null>(null);
  const [loadingWeek, setLoadingWeek] = useState(false);

  useEffect(() => {
    if (isCurrentWeek) { setHistoryDash(null); setHistoryAttendance(null); return; }
    let cancelled = false;
    setLoadingWeek(true);
    (async () => {
      try {
        // Build a Date in the middle of the target week (Wednesday) so getDashboard computes that week
        const midWeek = new Date(progressWeekStart + "T00:00:00");
        midWeek.setDate(midWeek.getDate() + 3);
        const [d, as_] = await Promise.all([
          getDashboard(supabase, midWeek),
          getAttendanceStats(supabase, { weekStart: progressWeekStart, today: todayISO }),
        ]);
        if (!cancelled) { setHistoryDash(d); setHistoryAttendance(as_); }
      } catch (e) { console.error(e); }
      finally { if (!cancelled) setLoadingWeek(false); }
    })();
    return () => { cancelled = true; };
  }, [progressWeekStart, isCurrentWeek, supabase, todayISO]);

  const dash = isCurrentWeek ? liveDash : (historyDash ?? liveDash);
  const attendanceStats = isCurrentWeek ? liveAttendance : (historyAttendance ?? liveAttendance);

  const avg = dash.study_days ? Math.round(dash.week_minutes / dash.study_days) : 0;
  const withData = dash.week_series.filter((d) => !d.future);
  const best = [...withData].sort((a, b) => b.minutes - a.minutes)[0];
  const worst = [...withData].sort((a, b) => a.minutes - b.minutes)[0];
  const maxAct = Math.max(1, ...activityBreakdown.map((a) => a.count));

  const hasAttendance = attendanceStats && attendanceStats.overall.total > 0;

  const goPrev = () => setProgressWeekStart(addDaysISO(progressWeekStart, -7));
  const goNext = () => setProgressWeekStart(addDaysISO(progressWeekStart, 7));
  const goToday = () => setProgressWeekStart(thisWeekStart);

  const weekLabel = (() => {
    const s = new Date(progressWeekStart + "T00:00:00");
    const e = new Date(progressWeekStart + "T00:00:00");
    e.setDate(s.getDate() + 6);
    const sameMonth = s.getMonth() === e.getMonth();
    return sameMonth
      ? `${s.toLocaleDateString(undefined, { month: "short" })} ${s.getDate()}–${e.getDate()}`
      : `${s.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${e.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
  })();

  return (
    <div>
      <h1 style={{ fontSize: 22, fontWeight: 800, marginBottom: 12 }}>Progress</h1>

      {/* Week navigator */}
      <div style={{ ...card, marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <button className="wb-tap" onClick={goPrev} aria-label="Previous week"
            style={{ background: t.surface2, border: `1px solid ${t.border}`, color: t.text, borderRadius: 12, padding: 8, cursor: "pointer" }}>
            <ChevronLeft size={16} />
          </button>
          <div style={{ textAlign: "center", flex: 1 }}>
            <div style={{ fontSize: 15, fontWeight: 800 }}>{weekLabel}</div>
            <div style={{ fontSize: 11, color: isCurrentWeek ? t.growth : t.muted, fontWeight: 600 }}>
              {isCurrentWeek ? "This week" : (progressWeekStart > thisWeekStart ? "Future" : "Past week")}
            </div>
          </div>
          <button className="wb-tap" onClick={goNext} aria-label="Next week"
            disabled={progressWeekStart >= thisWeekStart}
            style={{ background: t.surface2, border: `1px solid ${t.border}`, color: progressWeekStart >= thisWeekStart ? t.muted : t.text, borderRadius: 12, padding: 8, cursor: "pointer", opacity: progressWeekStart >= thisWeekStart ? 0.4 : 1 }}>
            <ChevronRight size={16} />
          </button>
        </div>
        {!isCurrentWeek && (
          <button className="wb-tap" onClick={goToday} style={{ ...ghostBtn(t), marginTop: 10 }}>
            <RotateCcw size={14} /> Back to this week
          </button>
        )}
      </div>

      {loadingWeek && !isCurrentWeek ? (
        <div style={{ textAlign: "center", paddingTop: 40, color: t.muted }}>
          <Loader2 size={24} style={{ animation: "wbSpin 1s linear infinite", color: t.growth, marginBottom: 8 }} />
          <div style={{ fontSize: 13 }}>Loading week…</div>
        </div>
      ) : (
        <>
          <div style={{ ...card, marginBottom: 12 }}>
            <div style={label}>HOURS STUDIED PER DAY</div>
            <div style={{ marginTop: 8 }}><WeekGraph t={t} series={dash.week_series} anim={anim} height={160} showAxis /></div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
            <Stat t={t} card={card} label={label} k="Total this week" v={dash.week_minutes ? minutesToHM(dash.week_minutes) : "—"} c={t.primary} />
            <Stat t={t} card={card} label={label} k="Avg / study day" v={avg ? minutesToHM(avg) : "—"} c={t.secondary} />
            <Stat t={t} card={card} label={label} k="Study days" v={`${dash.study_days}/7`} c={t.growth} />
            <Stat t={t} card={card} label={label} k="Topics completed" v={`${dash.semester.completed}`} c={t.celebration} />
          </div>

          {/* Attendance panel */}
          {hasAttendance && (
            <div style={{ ...card, marginBottom: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <div style={label}>ATTENDANCE</div>
                <div style={{ fontSize: 12, color: t.muted }}>{attendanceStats!.overall.attended + attendanceStats!.overall.missed} lectures logged</div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                <RingProgress t={t} pct={attendanceStats!.overall.pct} size={92} strokeWidth={9}
                  color={attendanceStats!.overall.pct >= 75 ? t.success : t.warning} anim={anim}
                  label={<div style={{ textAlign: "center" }}>
                    <div style={{ fontSize: 22, fontWeight: 800, lineHeight: 1 }}>{attendanceStats!.overall.pct}%</div>
                    <div style={{ fontSize: 10, color: t.muted, marginTop: 2 }}>overall</div>
                  </div>} />
                <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
                  <MiniStat t={t} label="Attended" value={String(attendanceStats!.overall.attended)} color={t.success} Icon={CheckCircle2} />
                  <MiniStat t={t} label="Missed" value={String(attendanceStats!.overall.missed)} color={t.warning} Icon={XCircle} />
                  <MiniStat t={t} label="Excused" value={String(attendanceStats!.overall.excused)} color={t.muted} Icon={Circle} />
                </div>
              </div>
              {attendanceStats!.by_course.length > 0 && (
                <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                  {attendanceStats!.by_course.map((c) => (
                    <div key={c.course_id}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                        <span style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.course_name}</span>
                        <span style={{ color: t.muted, marginLeft: 8, flexShrink: 0 }}>{c.attended}/{c.attended + c.missed} · {c.pct}%</span>
                      </div>
                      <Progress t={t} pct={c.pct} color={c.pct >= 75 ? t.success : t.warning} anim={anim} thin />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Attendance vs Study contrast */}
          {hasAttendance && attendanceStats!.week_series.some((d) => d.attended + d.missed > 0) && (
            <div style={{ ...card, marginBottom: 12 }}>
              <div style={label}>ATTENDANCE vs STUDY</div>
              <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                {dash.week_series.map((studyDay, i) => {
                  const attDay = attendanceStats!.week_series[i];
                  const eligible = (attDay?.attended ?? 0) + (attDay?.missed ?? 0);
                  const attPct = eligible > 0 ? Math.round(((attDay?.attended ?? 0) / eligible) * 100) : 0;
                  return (
                    <div key={i} style={{ display: "grid", gridTemplateColumns: "36px 1fr 1fr", gap: 10, alignItems: "center" }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: studyDay.future ? t.muted : t.text }}>{studyDay.label}</div>
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: t.muted, marginBottom: 3 }}>
                          <span>Study</span><span>{studyDay.minutes > 0 ? minutesToHM(studyDay.minutes) : "—"}</span>
                        </div>
                        <Progress t={t} pct={Math.min(100, Math.round((studyDay.minutes / 240) * 100))} color={t.primary} anim={anim} thin />
                      </div>
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: t.muted, marginBottom: 3 }}>
                          <span>Attend.</span><span>{eligible > 0 ? `${attDay.attended}/${eligible}` : "—"}</span>
                        </div>
                        <Progress t={t} pct={attPct} color={attPct >= 75 ? t.success : t.warning} anim={anim} thin />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {dash.week_minutes > 0 && best && worst && (
            <div style={{ ...card, marginBottom: 12 }}>
              <div style={label}>WEEK SUMMARY</div>
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8 }}>
                <div>
                  <div style={{ fontSize: 12, color: t.muted }}>Strongest day</div>
                  <div style={{ fontWeight: 700, color: t.success }}>{best.label} · {minutesToHM(best.minutes)}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 12, color: t.muted }}>Quietest day</div>
                  <div style={{ fontWeight: 700, color: t.warning }}>{worst.label} · {minutesToHM(worst.minutes)}</div>
                </div>
              </div>
            </div>
          )}

          {/* Course progress and activity breakdown are semester-wide, always shown */}
          <div style={{ ...card, marginBottom: 12 }}>
            <div style={label}>COURSE PROGRESS</div>
            <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 12 }}>
              {courseProgress.map((c) => (
                <div key={c.id}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                    <span style={{ fontWeight: 600 }}>{c.name}</span>
                    <span style={{ color: t.muted }}>{c.completed}/{c.total} · {c.pct}%</span>
                  </div>
                  <Progress t={t} pct={c.pct} color={t.growth} anim={anim} />
                  {c.sections.length > 0 && (
                    <div style={{ marginTop: 8, paddingLeft: 8, borderLeft: `2px solid ${t.border}`, display: "flex", flexDirection: "column", gap: 8 }}>
                      {c.sections.map((s) => (
                        <div key={s.id}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: t.muted, marginBottom: 3 }}>
                            <span>{s.name}</span><span>{s.completed}/{s.total}</span>
                          </div>
                          <Progress t={t} pct={s.pct} color={t.secondary} anim={anim} thin />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div style={card}>
            <div style={label}>HOW YOU STUDIED</div>
            {activityBreakdown.length ? (
              <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 10 }}>
                {activityBreakdown.map((a) => (
                  <div key={a.id}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 3 }}>
                      <span>{a.label}</span><span style={{ color: t.muted }}>{a.count}×</span>
                    </div>
                    <Progress t={t} pct={(a.count / maxAct) * 100} color={t.primary} anim={anim} thin />
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ color: t.muted, fontSize: 13, marginTop: 8 }}>No study data recorded yet.</div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/* ============================ Bud ============================ */
function BudScreen({ t, card, label, dash, achievements, anim }: {
  t: Theme; card: React.CSSProperties; label: React.CSSProperties; dash: Dash; achievements: Achievements; anim: boolean;
}) {
  const idx = BUD_STAGES.indexOf(dash.bud_stage);
  const pct = dash.semester.pct;
  const nextThreshold = [6, 20, 45, 75, 999][idx] ?? 999;
  const encouragement =
    dash.study_days === 0 ? "Welcome back. Your Bud has been waiting — one session gets you growing again."
    : "Steady and consistent. Every session helps your Bud grow.";
  const emoji: Record<string, string> = {
    first_step: "🌱", showing_up: "📅", getting_serious: "🔥",
    quarter_way: "🧭", halfway_there: "⚡", finish_line: "🏁",
  };

  return (
    <div>
      <h1 style={{ fontSize: 22, fontWeight: 800, marginBottom: 4 }}>Bud</h1>
      <p style={{ color: t.muted, fontSize: 14, marginBottom: 16 }}>Your academic companion</p>

      <div style={{ ...card, textAlign: "center", padding: 26, marginBottom: 12, background: `radial-gradient(circle at 50% 30%, ${t.growth}1c, ${t.surface} 70%)` }}>
        <BudArt t={t} stageIndex={idx} anim={anim} />
        <div style={{ fontSize: 20, fontWeight: 800, marginTop: 8, color: t.growth }}>{BUD_STAGE_LABEL[dash.bud_stage]}</div>
        <div style={{ color: t.muted, fontSize: 13, marginTop: 4, maxWidth: 260, marginInline: "auto" }}>{encouragement}</div>
        {nextThreshold < 999 && (
          <div style={{ marginTop: 16 }}>
            <div style={{ fontSize: 11, color: t.muted, marginBottom: 6 }}>{Math.max(0, nextThreshold - pct)}% more syllabus to grow again</div>
            <Progress t={t} pct={Math.min(100, (pct / nextThreshold) * 100)} color={t.growth} anim={anim} />
          </div>
        )}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
        <div style={card}><div style={label}>LEVEL</div><BigStat t={t} value={`Lv ${dash.level}`} accent={t.celebration} /><div style={{ color: t.muted, fontSize: 12 }}>{dash.xp} total XP</div></div>
        <div style={card}><div style={label}>SYLLABUS</div><BigStat t={t} value={`${pct}%`} accent={t.growth} /><div style={{ color: t.muted, fontSize: 12 }}>and growing</div></div>
      </div>

      <div style={card}>
        <div style={label}>ACHIEVEMENTS</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 10 }}>
          {achievements.map((a) => (
            <div key={a.id} style={{ border: `1px solid ${a.unlocked ? t.celebration + "66" : t.border}`, background: a.unlocked ? `${t.celebration}12` : t.surface2, borderRadius: 14, padding: 12, opacity: a.unlocked ? 1 : 0.55 }}>
              <div style={{ fontSize: 22, marginBottom: 4, filter: a.unlocked ? "none" : "grayscale(1)" }}>{emoji[a.id] ?? "⭐"}</div>
              <div style={{ fontWeight: 700, fontSize: 13 }}>{a.name}</div>
              <div style={{ color: t.muted, fontSize: 11 }}>{a.description}</div>
              {a.unlocked && <div style={{ color: t.celebration, fontSize: 11, fontWeight: 700, marginTop: 4 }}>Unlocked</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ============================ Sheets ============================ */
function EditSheet({ t, card, label, session, courses, activities, busy, onClose, onSave, onDelete }: {
  t: Theme; card: React.CSSProperties; label: React.CSSProperties; session: DaySession; courses: Course[];
  activities: Activity[]; busy: boolean; onClose: () => void;
  onSave: (id: string, i: RecordSessionInput) => void; onDelete: (id: string) => void;
}) {
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(0,0,0,.55)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: t.bg, borderTop: `1px solid ${t.border}`, borderTopLeftRadius: 24, borderTopRightRadius: 24, width: "min(480px,100%)", padding: 20, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <h2 style={{ fontSize: 20, fontWeight: 800 }}>Edit entry</h2>
          <button aria-label="Close" className="wb-tap" onClick={onClose} style={{ background: t.surface2, border: `1px solid ${t.border}`, color: t.text, borderRadius: 10, padding: 8, cursor: "pointer" }}><X size={18} /></button>
        </div>
        <StudyForm t={t} card={card} label={label} courses={courses} activities={activities} busy={busy}
          submitLabel="Save changes" initial={session} onSubmit={(i) => onSave(session.id, i)} />
        <button className="wb-tap" disabled={busy} onClick={() => onDelete(session.id)}
          style={{ width: "100%", marginTop: 10, padding: 13, borderRadius: 14, background: "transparent", color: t.warning, border: `1px solid ${t.warning}55`, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
          <Trash2 size={16} /> Delete entry
        </button>
      </div>
    </div>
  );
}

function SettingsSheet({ t, card, settings, themeName, setThemeName, reduced, setReduced, saveSettings, onImportSyllabus, onClose }: {
  t: Theme; card: React.CSSProperties; settings: Settings;
  themeName: "dark" | "light"; setThemeName: (v: "dark" | "light") => void;
  reduced: boolean; setReduced: (v: boolean) => void;
  saveSettings: (p: Partial<Settings>) => void; onImportSyllabus: () => void; onClose: () => void;
}) {
  const [minH, setMinH] = useState(Math.round(settings.daily_minimum_minutes / 60));
  const [tgtH, setTgtH] = useState(Math.round(settings.daily_target_minutes / 60));

  const seg = <V,>(opts: { v: V; l: string }[], val: V, set: (v: V) => void) => (
    <div style={{ display: "flex", gap: 6, background: t.surface2, padding: 4, borderRadius: 12 }}>
      {opts.map((o) => (
        <button key={String(o.v)} className="wb-tap" onClick={() => set(o.v)} style={{ flex: 1, padding: 8, borderRadius: 9, border: "none", cursor: "pointer", fontWeight: 600, fontSize: 13, background: val === o.v ? t.primary : "transparent", color: val === o.v ? "#fff" : t.text }}>{o.l}</button>
      ))}
    </div>
  );

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(0,0,0,.5)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: t.bg, borderTop: `1px solid ${t.border}`, borderTopLeftRadius: 24, borderTopRightRadius: 24, width: "min(480px,100%)", padding: 22, maxHeight: "85vh", overflowY: "auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <h2 style={{ fontSize: 20, fontWeight: 800 }}>Settings</h2>
          <button aria-label="Close" className="wb-tap" onClick={onClose} style={{ background: t.surface2, border: `1px solid ${t.border}`, color: t.text, borderRadius: 10, padding: 8, cursor: "pointer" }}><X size={18} /></button>
        </div>

        <div style={{ ...card, marginBottom: 12 }}>
          <div style={{ fontSize: 12, color: t.muted, fontWeight: 600, marginBottom: 8 }}>APPEARANCE</div>
          {seg([{ v: "dark" as const, l: "Dark" }, { v: "light" as const, l: "Light" }], themeName, (v) => { setThemeName(v); saveSettings({ theme: v === "dark" ? "DARK" : "LIGHT" }); })}
        </div>

        <div style={{ ...card, marginBottom: 12 }}>
          <div style={{ fontSize: 12, color: t.muted, fontWeight: 600, marginBottom: 8 }}>MOTION</div>
          {seg([{ v: false, l: "Normal" }, { v: true, l: "Reduced" }], reduced, (v) => { setReduced(v); saveSettings({ motion: v ? "REDUCED" : "NORMAL" }); })}
        </div>

        <div style={{ ...card, marginBottom: 12 }}>
          <div style={{ fontSize: 12, color: t.muted, fontWeight: 600, marginBottom: 10 }}>DAILY STUDY TARGET</div>
          <TargetRow t={t} label="Minimum" value={minH} onChange={(v) => { const nv = Math.max(1, v); setMinH(nv); saveSettings({ daily_minimum_minutes: nv * 60 }); }} />
          <TargetRow t={t} label="Target" value={tgtH} onChange={(v) => { const nv = Math.max(minH, v); setTgtH(nv); saveSettings({ daily_target_minutes: nv * 60 }); }} />
          <div style={{ fontSize: 12, color: t.muted, marginTop: 8 }}>Weekly: {minH * 7}h minimum · {tgtH * 7}h target</div>
        </div>

        <div style={{ ...card, marginBottom: 12 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: t.muted, letterSpacing: 0.3, marginBottom: 8 }}>SYLLABUS</div>
          <button className="wb-tap" onClick={onImportSyllabus} style={{ width: "100%", padding: 12, borderRadius: 10, background: t.surface2, color: t.text, border: `1px solid ${t.border}`, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 14 }}>
            <span>Import a syllabus</span>
            <ChevronRight size={16} style={{ color: t.muted }} />
          </button>
          <div style={{ fontSize: 12, color: t.muted, marginTop: 8, lineHeight: 1.5 }}>
            Replace the active syllabus with one from a PDF, Word doc, or webpage. Your current syllabus is kept as an archive.
          </div>
        </div>

        <form action="/auth/signout" method="post">
          <button type="submit" className="wb-tap" style={{ width: "100%", padding: 13, borderRadius: 14, background: t.surface2, color: t.text, border: `1px solid ${t.border}`, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
            <LogOut size={16} /> Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
function TargetRow({ t, label, value, onChange }: { t: Theme; label: string; value: number; onChange: (v: number) => void }) {
  const btn: React.CSSProperties = { width: 34, height: 34, borderRadius: 10, background: t.surface2, border: `1px solid ${t.border}`, color: t.text, cursor: "pointer", display: "grid", placeItems: "center" };
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
      <span style={{ fontWeight: 600 }}>{label}</span>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <button className="wb-tap" style={btn} onClick={() => onChange(value - 1)} aria-label={`decrease ${label}`}><Minus size={15} /></button>
        <span style={{ width: 46, textAlign: "center", fontWeight: 800 }}>{value}h</span>
        <button className="wb-tap" style={btn} onClick={() => onChange(value + 1)} aria-label={`increase ${label}`}><Plus size={15} /></button>
      </div>
    </div>
  );
}

/* ============================ Log tab (Study | Attendance) ============================ */
function LogScreen({ t, card, label, sub, setSub, logDate, setLogDate, todayISO, anim, courses, activities, busy, daySessions, dayLectures, courseName, topicTitle, onRecord, onEdit, onDelete, onRecordLecture, onEditLecture, onDeleteLecture, syllabus, attendanceStats }: {
  t: Theme; card: React.CSSProperties; label: React.CSSProperties;
  sub: "study" | "attendance"; setSub: (s: "study" | "attendance") => void;
  logDate: string; setLogDate: (d: string) => void; todayISO: string; anim: boolean;
  courses: Course[]; activities: Activity[]; busy: boolean;
  daySessions: DaySession[]; dayLectures: LectureRow[];
  courseName: (id: string | null) => string | null; topicTitle: (id: string | null) => string | null;
  onRecord: (input: RecordSessionInput) => void;
  onEdit: (s: DaySession) => void; onDelete: (id: string) => void;
  onRecordLecture: (input: { course_id: string; status: LectureStatus; topic_ids?: string[]; notes?: string | null }) => void;
  onEditLecture: (l: LectureRow) => void; onDeleteLecture: (id: string) => void;
  syllabus: Syllabus | null; attendanceStats: AttendanceStats | null;
}) {
  return (
    <div>
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: -0.3 }}>Log</div>
        <div style={{ color: t.muted, fontSize: 13, marginTop: 2 }}>Record what you did.</div>
      </div>

      <SegmentedControl t={t} anim={anim} value={sub} onChange={(v) => setSub(v as "study" | "attendance")}
        options={[
          { value: "study", label: "Study", Icon: BookOpen },
          { value: "attendance", label: "Attendance", Icon: GraduationCap },
        ]} />

      <div style={{ marginTop: 12, marginBottom: 12 }}>
        <DatePillRow t={t} value={logDate} onChange={setLogDate} todayISO={todayISO} anim={anim} />
      </div>

      {sub === "study" ? (
        <StudyScreen {...{ t, card, label, courses, activities, busy, today: daySessions, courseName, topicTitle, anim, onRecord, onEdit, onDelete, sessionDate: logDate }} />
      ) : (
        <AttendanceScreen {...{ t, card, label, courses, busy, logDate, todayISO, dayLectures, courseName, onRecordLecture, onEditLecture, onDeleteLecture, anim, syllabus, attendanceStats }} />
      )}
    </div>
  );
}

function AttendanceScreen({ t, card, label, courses, busy, logDate, todayISO, dayLectures, courseName, onRecordLecture, onEditLecture, onDeleteLecture, anim, syllabus, attendanceStats }: {
  t: Theme; card: React.CSSProperties; label: React.CSSProperties;
  courses: Course[]; busy: boolean; logDate: string; todayISO: string;
  dayLectures: LectureRow[]; courseName: (id: string | null) => string | null;
  onRecordLecture: (input: { course_id: string; status: LectureStatus; topic_ids?: string[]; notes?: string | null }) => void;
  onEditLecture: (l: LectureRow) => void; onDeleteLecture: (id: string) => void;
  anim: boolean; syllabus: Syllabus | null; attendanceStats: AttendanceStats | null;
}) {
  const [selectedCourse, setSelectedCourse] = useState<string>(courses[0]?.id ?? "");
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [showTopicPicker, setShowTopicPicker] = useState(false);
  const [topicQuery, setTopicQuery] = useState("");
  const [busyLog, setBusyLog] = useState<LectureStatus | null>(null);

  useEffect(() => { if (!selectedCourse && courses[0]) setSelectedCourse(courses[0].id); }, [courses, selectedCourse]);
  // Reset topic selection when switching course or date
  useEffect(() => { setSelectedTopics([]); setTopicQuery(""); }, [selectedCourse, logDate]);
  // Clear per-button spinner once parent finishes
  useEffect(() => { if (!busy) setBusyLog(null); }, [busy]);

  if (courses.length === 0) {
    return (
      <div style={{ ...card, textAlign: "center", padding: "28px 18px" }}>
        <GraduationCap size={28} style={{ color: t.muted, marginBottom: 8 }} />
        <div style={{ fontSize: 14, color: t.muted }}>Import a syllabus first to log lectures per course.</div>
      </div>
    );
  }

  const attended = dayLectures.filter((l) => l.status === "attended").length;
  const missed = dayLectures.filter((l) => l.status === "missed").length;
  const excused = dayLectures.filter((l) => l.status === "excused").length;
  const total = dayLectures.length;
  const pct = attended + missed > 0 ? Math.round((attended / (attended + missed)) * 100) : 0;

  const canLog = logDate <= todayISO;

  // Selected course info
  const currentCourse = syllabus?.courses.find((c) => c.id === selectedCourse);
  const allTopics = currentCourse?.topics ?? [];
  const currentCourseStats = attendanceStats?.by_course.find((c) => c.course_id === selectedCourse);
  const coveredTopicIds = new Set<string>();
  if (attendanceStats && selectedCourse) {
    for (const l of (attendanceStats.recent ?? [])) {
      if (l.course_id === selectedCourse && l.status === "attended") {
        for (const tid of (l.topic_ids ?? [])) coveredTopicIds.add(tid);
      }
    }
  }
  const filteredTopics = topicQuery.trim()
    ? allTopics.filter((tp) => tp.title.toLowerCase().includes(topicQuery.toLowerCase().trim()))
    : allTopics;

  const toggleTopic = (id: string) =>
    setSelectedTopics((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const selectAllVisible = () =>
    setSelectedTopics((prev) => Array.from(new Set([...prev, ...filteredTopics.map((tp) => tp.id)])));
  const clearTopics = () => setSelectedTopics([]);

  const submitStatus = (status: LectureStatus) => {
    if (!selectedCourse) return;
    setBusyLog(status);
    onRecordLecture({ course_id: selectedCourse, status, topic_ids: selectedTopics.length > 0 ? selectedTopics : undefined });
    setSelectedTopics([]);
    setShowTopicPicker(false);
  };

  const isPast = logDate < todayISO;
  const humanDate = new Date(logDate + "T00:00:00").toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });

  return (
    <div>
      {/* Retroactive-log banner when a past date is selected */}
      {isPast && (
        <div style={{ ...card, marginBottom: 12, borderColor: `${t.primary}55`, background: `${t.primary}12`, padding: "12px 14px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <CalendarClock size={16} color={t.primary} />
            <div style={{ fontSize: 13, fontWeight: 600, color: t.primary }}>Back-filling for {humanDate}</div>
          </div>
          <div style={{ fontSize: 12, color: t.muted, marginTop: 4 }}>
            Log lectures from any past date. Tap the calendar chip above to jump further back.
          </div>
        </div>
      )}

      {/* Day snapshot */}
      <div style={{ ...card, marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
          <div style={label}>{logDate === todayISO ? "TODAY" : "THIS DAY"}</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: attended + missed > 0 ? t.text : t.muted }}>
            {total > 0 ? `${total} logged` : "None yet"}
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginTop: 8 }}>
          <MiniStat t={t} label="Attended" value={String(attended)} color={t.success} Icon={CheckCircle2} />
          <MiniStat t={t} label="Missed" value={String(missed)} color={t.warning} Icon={XCircle} />
          <MiniStat t={t} label="Excused" value={String(excused)} color={t.muted} Icon={Circle} />
        </div>
        {attended + missed > 0 && (
          <div style={{ marginTop: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
              <span style={{ fontSize: 12, color: t.muted }}>Attendance this day</span>
              <span style={{ fontSize: 12, fontWeight: 700, color: pct >= 75 ? t.success : t.warning }}>{pct}%</span>
            </div>
            <Progress t={t} pct={pct} color={pct >= 75 ? t.success : t.warning} anim={anim} />
          </div>
        )}
      </div>

      {/* Semester progress — new: lectures/topics covered vs. remaining */}
      {attendanceStats && attendanceStats.semester.topics_total > 0 && (
        <div style={{ ...card, marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <div style={label}>SEMESTER PROGRESS</div>
            <div style={{ fontSize: 12, fontWeight: 700, color: t.growth }}>
              {attendanceStats.semester.topics_covered}/{attendanceStats.semester.topics_total}
            </div>
          </div>
          <div style={{ marginBottom: 12 }}>
            <Progress t={t} pct={attendanceStats.semester.coverage_pct} color={t.growth} anim={anim} />
            <div style={{ marginTop: 6, fontSize: 12, color: t.muted, display: "flex", justifyContent: "space-between" }}>
              <span>{attendanceStats.semester.topics_covered} lectures taken</span>
              <span>{attendanceStats.semester.topics_remaining} to go</span>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {attendanceStats.by_course.filter((c) => c.topics_total > 0).map((c) => (
              <div key={c.course_id}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 3 }}>
                  <span style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.course_name}</span>
                  <span style={{ color: t.muted, marginLeft: 8, flexShrink: 0 }}>{c.topics_covered}/{c.topics_total} · {c.topics_remaining} left</span>
                </div>
                <Progress t={t} pct={c.coverage_pct} color={c.course_color ?? t.growth} anim={anim} thin />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quick logger */}
      {canLog && (
        <div style={{ ...card, marginBottom: 12 }}>
          <div style={label}>QUICK LOG</div>

          {/* Course */}
          <div style={{ marginTop: 8, marginBottom: 10 }}>
            <div style={{ fontSize: 12, color: t.muted, marginBottom: 6 }}>Course</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {courses.map((c) => {
                const cStats = attendanceStats?.by_course.find((x) => x.course_id === c.id);
                const active = selectedCourse === c.id;
                return (
                  <button key={c.id} onClick={() => setSelectedCourse(c.id)} className="wb-tap"
                    style={selChip(t, active)}>
                    {c.name}
                    {cStats && cStats.topics_total > 0 && (
                      <span style={{ marginLeft: 6, fontSize: 11, opacity: 0.75, fontWeight: 600 }}>
                        {cStats.topics_covered}/{cStats.topics_total}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Topics covered — collapsible multi-select */}
          {allTopics.length > 0 && (
            <div style={{ marginBottom: 12, background: t.surface2, borderRadius: 12, padding: 10 }}>
              <button onClick={() => setShowTopicPicker((v) => !v)} className="wb-tap"
                style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between",
                  background: "transparent", border: "none", padding: "2px 4px", cursor: "pointer", color: t.text }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: t.muted, letterSpacing: 0.3 }}>
                  TOPICS COVERED {selectedTopics.length > 0 && <span style={{ color: t.primary, marginLeft: 4 }}>· {selectedTopics.length} selected</span>}
                </span>
                <ChevronRight size={16} style={{ transform: showTopicPicker ? "rotate(90deg)" : "none", transition: anim ? "transform .2s" : "none", color: t.muted }} />
              </button>

              {showTopicPicker && (
                <div style={{ marginTop: 10 }}>
                  <div style={{ position: "relative", marginBottom: 8 }}>
                    <input value={topicQuery} onChange={(e) => setTopicQuery(e.target.value)} placeholder="Search topics…"
                      style={{ width: "100%", padding: "8px 12px", borderRadius: 10, background: t.bg,
                        border: `1px solid ${t.border}`, color: t.text, fontSize: 13, boxSizing: "border-box" }} />
                  </div>
                  {filteredTopics.length === 0 ? (
                    <div style={{ padding: 12, textAlign: "center", color: t.muted, fontSize: 12 }}>No topics match.</div>
                  ) : (
                    <div style={{ maxHeight: 240, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4, paddingRight: 2 }}>
                      {filteredTopics.map((tp) => {
                        const on = selectedTopics.includes(tp.id);
                        const alreadyCovered = coveredTopicIds.has(tp.id);
                        return (
                          <button key={tp.id} onClick={() => toggleTopic(tp.id)} className="wb-tap"
                            style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px",
                              background: on ? `${t.primary}22` : "transparent", border: "none",
                              borderRadius: 8, cursor: "pointer", color: t.text, textAlign: "left" }}>
                            <span style={{ width: 18, height: 18, flexShrink: 0, borderRadius: 5,
                              border: `1.5px solid ${on ? t.primary : t.border}`, background: on ? t.primary : "transparent",
                              display: "grid", placeItems: "center" }}>
                              {on && <Check size={12} color={t.bg} strokeWidth={3} />}
                            </span>
                            <span style={{ flex: 1, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{tp.title}</span>
                            {alreadyCovered && !on && (
                              <span title="Already covered in an earlier lecture" style={{ fontSize: 10, color: t.growth, fontWeight: 600, flexShrink: 0 }}>
                                covered
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                    <button onClick={selectAllVisible} className="wb-tap"
                      style={{ flex: 1, padding: "8px 10px", borderRadius: 8, background: "transparent",
                        border: `1px solid ${t.border}`, color: t.text, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                      Select all {topicQuery ? "matches" : ""}
                    </button>
                    <button onClick={clearTopics} className="wb-tap"
                      style={{ flex: 1, padding: "8px 10px", borderRadius: 8, background: "transparent",
                        border: `1px solid ${t.border}`, color: t.text, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                      Clear
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Status buttons */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            <button className="wb-tap" disabled={!selectedCourse || busy}
              onClick={() => submitStatus("attended")}
              style={statusBtn(t, t.success)}>
              {busyLog === "attended" ? <Loader2 size={14} style={{ animation: "wbSpin 1s linear infinite" }} /> : <CheckCircle2 size={16} />} Attended
            </button>
            <button className="wb-tap" disabled={!selectedCourse || busy}
              onClick={() => submitStatus("missed")}
              style={statusBtn(t, t.warning)}>
              {busyLog === "missed" ? <Loader2 size={14} style={{ animation: "wbSpin 1s linear infinite" }} /> : <XCircle size={16} />} Missed
            </button>
            <button className="wb-tap" disabled={!selectedCourse || busy}
              onClick={() => submitStatus("excused")}
              style={statusBtn(t, t.muted)}>
              {busyLog === "excused" ? <Loader2 size={14} style={{ animation: "wbSpin 1s linear infinite" }} /> : <Circle size={16} />} Excused
            </button>
          </div>
          {selectedTopics.length > 0 && (
            <div style={{ marginTop: 8, fontSize: 11, color: t.muted, textAlign: "center" }}>
              These {selectedTopics.length} topic{selectedTopics.length === 1 ? "" : "s"} will be marked covered when you mark this lecture Attended.
            </div>
          )}
        </div>
      )}

      {/* Entries list */}
      <div style={{ ...card }}>
        <div style={label}>ENTRIES</div>
        {dayLectures.length === 0 ? (
          <div style={{ marginTop: 12, color: t.muted, fontSize: 13, textAlign: "center", padding: "16px 0" }}>
            No lectures logged for this day.
          </div>
        ) : (
          <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}>
            {dayLectures.map((l) => (
              <div key={l.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", background: t.surface2, borderRadius: 12 }}>
                <span style={{ width: 28, height: 28, display: "grid", placeItems: "center", borderRadius: 8, background: `${l.status === "attended" ? t.success : l.status === "missed" ? t.warning : t.muted}22`, color: l.status === "attended" ? t.success : l.status === "missed" ? t.warning : t.muted, flexShrink: 0 }}>
                  {l.status === "attended" ? <CheckCircle2 size={16} /> : l.status === "missed" ? <XCircle size={16} /> : <Circle size={16} />}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {courseName(l.course_id) ?? "Course"}
                  </div>
                  <div style={{ fontSize: 11, color: t.muted, textTransform: "capitalize" }}>
                    {l.status}
                    {(l.topic_ids?.length ?? 0) > 0 && (
                      <span style={{ textTransform: "none", marginLeft: 4 }}>
                        · {l.topic_ids.length} {l.topic_ids.length === 1 ? "topic" : "topics"}
                      </span>
                    )}
                  </div>
                </div>
                <button className="wb-tap" onClick={() => onEditLecture(l)} aria-label="Edit"
                  style={{ background: "transparent", border: `1px solid ${t.border}`, borderRadius: 8, color: t.muted, padding: 6, cursor: "pointer", flexShrink: 0 }}>
                  <Pencil size={14} />
                </button>
                <button className="wb-tap" onClick={() => onDeleteLecture(l.id)} aria-label="Delete"
                  style={{ background: "transparent", border: `1px solid ${t.border}`, borderRadius: 8, color: t.muted, padding: 6, cursor: "pointer", flexShrink: 0 }}>
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================ Plan tab (Week | Topics) ============================ */
function PlanScreen({ t, card, label, sub, setSub, syllabus, anim, weekStart, setWeekStart, todayISO, items, courses, onAdd, onToggle, onDelete, onOpenTopic }: {
  t: Theme; card: React.CSSProperties; label: React.CSSProperties;
  sub: "week" | "topics"; setSub: (s: "week" | "topics") => void;
  syllabus: Syllabus | null; anim: boolean;
  weekStart: string; setWeekStart: (d: string) => void; todayISO: string;
  items: PlanItem[]; courses: Course[];
  onAdd: (input: { day_of_week: number; title: string; course_id?: string | null; topic_id?: string | null }) => void;
  onToggle: (id: string, done: boolean) => void; onDelete: (id: string) => void;
  onOpenTopic: (id: string) => void;
}) {
  return (
    <div>
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: -0.3 }}>Plan</div>
        <div style={{ color: t.muted, fontSize: 13, marginTop: 2 }}>Set the week. Follow the plan.</div>
      </div>

      <SegmentedControl t={t} anim={anim} value={sub} onChange={(v) => setSub(v as "week" | "topics")}
        options={[
          { value: "week", label: "This week", Icon: CalendarClock },
          { value: "topics", label: "Topics", Icon: ListChecks },
        ]} />

      <div style={{ height: 12 }} />

      {sub === "week" ? (
        <WeekPlanScreen {...{ t, card, label, weekStart, setWeekStart, todayISO, items, courses, syllabus, onAdd, onToggle, onDelete, anim }} />
      ) : syllabus ? (
        <TopicsScreen {...{ t, card, label, syllabus, onOpen: onOpenTopic }} />
      ) : (
        <div style={{ textAlign: "center", padding: 40, color: t.muted }}>Loading topics…</div>
      )}
    </div>
  );
}

function WeekPlanScreen({ t, card, label, weekStart, setWeekStart, todayISO, items, courses, syllabus, onAdd, onToggle, onDelete, anim }: {
  t: Theme; card: React.CSSProperties; label: React.CSSProperties;
  weekStart: string; setWeekStart: (d: string) => void; todayISO: string;
  items: PlanItem[]; courses: Course[]; syllabus: Syllabus | null;
  onAdd: (input: { day_of_week: number; title: string; course_id?: string | null; topic_id?: string | null }) => void;
  onToggle: (id: string, done: boolean) => void; onDelete: (id: string) => void;
  anim: boolean;
}) {
  const [addingDow, setAddingDow] = useState<number | null>(null);
  const dayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const dayFull = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const todayDow = new Date(todayISO + "T00:00:00").getDay();
  const thisWeekStart = weekStartOf(todayISO);
  const isCurrentWeek = weekStart === thisWeekStart;

  const goPrev = () => setWeekStart(addDaysISO(weekStart, -7));
  const goNext = () => setWeekStart(addDaysISO(weekStart, 7));
  const goToday = () => setWeekStart(thisWeekStart);

  const totalCount = items.length;
  const doneCount = items.filter((i) => i.done).length;
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const weekLabel = (() => {
    const s = new Date(weekStart + "T00:00:00");
    const e = new Date(weekStart + "T00:00:00");
    e.setDate(s.getDate() + 6);
    const sameMonth = s.getMonth() === e.getMonth();
    const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return sameMonth ? `${s.toLocaleDateString(undefined, { month: "short" })} ${s.getDate()}–${e.getDate()}` : `${fmt(s)} – ${fmt(e)}`;
  })();

  return (
    <div>
      {/* Week navigator */}
      <div style={{ ...card, marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <button className="wb-tap" onClick={goPrev} aria-label="Previous week"
            style={{ background: t.surface2, border: `1px solid ${t.border}`, color: t.text, borderRadius: 12, padding: 8, cursor: "pointer" }}>
            <ChevronLeft size={16} />
          </button>
          <div style={{ textAlign: "center", flex: 1 }}>
            <div style={{ fontSize: 15, fontWeight: 800 }}>{weekLabel}</div>
            <div style={{ fontSize: 11, color: isCurrentWeek ? t.growth : t.muted, fontWeight: 600 }}>
              {isCurrentWeek ? "This week" : (weekStart > thisWeekStart ? "Upcoming" : "Past week")}
            </div>
          </div>
          <button className="wb-tap" onClick={goNext} aria-label="Next week"
            style={{ background: t.surface2, border: `1px solid ${t.border}`, color: t.text, borderRadius: 12, padding: 8, cursor: "pointer" }}>
            <ChevronRight size={16} />
          </button>
        </div>
        {totalCount > 0 && (
          <div style={{ marginTop: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
              <span style={{ fontSize: 12, color: t.muted }}>{doneCount} of {totalCount} done</span>
              <span style={{ fontSize: 12, fontWeight: 700, color: t.growth }}>{pct}%</span>
            </div>
            <Progress t={t} pct={pct} color={t.growth} anim={anim} />
          </div>
        )}
        {!isCurrentWeek && (
          <button className="wb-tap" onClick={goToday} style={{ ...ghostBtn(t), marginTop: 10 }}>
            <RotateCcw size={14} /> Back to this week
          </button>
        )}
      </div>

      {/* Empty state */}
      {items.length === 0 && (
        <div style={{ ...card, marginBottom: 12, textAlign: "center", padding: "24px 18px" }}>
          <CalendarClock size={28} style={{ color: t.muted, marginBottom: 8 }} />
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Plan your week</div>
          <div style={{ fontSize: 13, color: t.muted, marginBottom: 12 }}>
            Tap a day below to add topics you plan to study.
          </div>
        </div>
      )}

      {/* Day cards */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {[0, 1, 2, 3, 4, 5, 6].map((dow) => {
          const date = addDaysISO(weekStart, dow);
          const dayItems = items.filter((i) => i.day_of_week === dow);
          const isToday = date === todayISO;
          const isPast = date < todayISO;
          const dayDone = dayItems.filter((i) => i.done).length;

          return (
            <div key={dow} style={{ ...card, padding: 14, borderColor: isToday ? `${t.primary}55` : t.border }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: dayItems.length > 0 || addingDow === dow ? 10 : 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: isToday ? `${t.primary}22` : t.surface2, display: "grid", placeItems: "center" }}>
                    <div style={{ fontSize: 10, color: isToday ? t.primary : t.muted, fontWeight: 700, lineHeight: 1 }}>{dayLabels[dow]}</div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: isToday ? t.primary : t.text, lineHeight: 1, marginTop: 2 }}>{new Date(date + "T00:00:00").getDate()}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{dayFull[dow]}</div>
                    <div style={{ fontSize: 11, color: t.muted }}>
                      {dayItems.length === 0 ? "No plans" : `${dayDone}/${dayItems.length} done`}
                    </div>
                  </div>
                </div>
                <button className="wb-tap" onClick={() => setAddingDow(addingDow === dow ? null : dow)} aria-label="Add plan item"
                  style={{ background: addingDow === dow ? `${t.primary}22` : t.surface2, color: addingDow === dow ? t.primary : t.text, border: `1px solid ${t.border}`, borderRadius: 10, padding: 8, cursor: "pointer" }}>
                  {addingDow === dow ? <X size={16} /> : <Plus size={16} />}
                </button>
              </div>

              {/* Items */}
              {dayItems.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {dayItems.map((i) => (
                    <PlanItemRow key={i.id} t={t} item={i} onToggle={onToggle} onDelete={onDelete} isPast={isPast && !i.done} />
                  ))}
                </div>
              )}

              {/* Add form */}
              {addingDow === dow && (
                <AddPlanItemForm t={t} courses={courses} syllabus={syllabus} onAdd={(input) => { onAdd({ day_of_week: dow, ...input }); setAddingDow(null); }} onCancel={() => setAddingDow(null)} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PlanItemRow({ t, item, onToggle, onDelete, isPast }: {
  t: Theme; item: PlanItem;
  onToggle: (id: string, done: boolean) => void; onDelete: (id: string) => void;
  isPast: boolean;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", background: t.surface2, borderRadius: 10 }}>
      <button className="wb-tap" onClick={() => onToggle(item.id, !item.done)} aria-label={item.done ? "Mark undone" : "Mark done"}
        style={{ width: 22, height: 22, borderRadius: 7, border: `1.5px solid ${item.done ? t.growth : t.border}`, background: item.done ? t.growth : "transparent", display: "grid", placeItems: "center", cursor: "pointer", padding: 0 }}>
        {item.done && <Check size={14} color={t.bg} strokeWidth={3} />}
      </button>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: item.done ? t.muted : t.text, textDecoration: item.done ? "line-through" : "none", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {item.title}
        </div>
        {isPast && !item.done && (
          <div style={{ fontSize: 10, color: t.warning, fontWeight: 600, marginTop: 2 }}>Overdue</div>
        )}
      </div>
      <button className="wb-tap" onClick={() => onDelete(item.id)} aria-label="Remove"
        style={{ background: "transparent", border: "none", color: t.muted, padding: 4, cursor: "pointer" }}>
        <Trash2 size={13} />
      </button>
    </div>
  );
}

function AddPlanItemForm({ t, courses, syllabus, onAdd, onCancel }: {
  t: Theme; courses: Course[]; syllabus: Syllabus | null;
  onAdd: (input: { title: string; course_id?: string | null; topic_id?: string | null }) => void;
  onCancel: () => void;
}) {
  const [mode, setMode] = useState<"topic" | "custom">("topic");
  const [courseId, setCourseId] = useState<string>(courses[0]?.id ?? "");
  const [topicId, setTopicId] = useState<string>("");
  const [custom, setCustom] = useState("");

  useEffect(() => { setTopicId(""); }, [courseId]);

  const topicsForCourse = syllabus?.courses.find((c) => c.id === courseId)?.topics ?? [];
  const inputStyle: React.CSSProperties = {
    width: "100%", padding: "10px 12px", borderRadius: 10, background: t.bg,
    border: `1px solid ${t.border}`, color: t.text, fontSize: 14, boxSizing: "border-box",
  };

  const submit = () => {
    if (mode === "topic" && topicId) {
      const topic = topicsForCourse.find((tp) => tp.id === topicId);
      if (topic) onAdd({ title: topic.title, course_id: courseId, topic_id: topicId });
    } else if (mode === "custom" && custom.trim()) {
      onAdd({ title: custom.trim(), course_id: courseId || null });
    }
  };

  return (
    <div style={{ marginTop: 10, padding: 12, background: t.bg, borderRadius: 12, border: `1px solid ${t.border}` }}>
      <div style={{ display: "flex", gap: 4, marginBottom: 10, background: t.surface2, padding: 3, borderRadius: 10 }}>
        <button className="wb-tap" onClick={() => setMode("topic")} style={{ flex: 1, padding: "6px 10px", background: mode === "topic" ? t.surface : "transparent", border: "none", borderRadius: 8, fontSize: 12, fontWeight: 700, color: mode === "topic" ? t.text : t.muted, cursor: "pointer" }}>From topic</button>
        <button className="wb-tap" onClick={() => setMode("custom")} style={{ flex: 1, padding: "6px 10px", background: mode === "custom" ? t.surface : "transparent", border: "none", borderRadius: 8, fontSize: 12, fontWeight: 700, color: mode === "custom" ? t.text : t.muted, cursor: "pointer" }}>Custom</button>
      </div>

      {courses.length > 0 && (
        <select value={courseId} onChange={(e) => setCourseId(e.target.value)} style={{ ...inputStyle, marginBottom: 8 }}>
          <option value="">— Choose course —</option>
          {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      )}

      {mode === "topic" ? (
        <select value={topicId} onChange={(e) => setTopicId(e.target.value)} style={inputStyle} disabled={!courseId}>
          <option value="">— Choose topic —</option>
          {topicsForCourse.map((tp) => <option key={tp.id} value={tp.id}>{tp.title}</option>)}
        </select>
      ) : (
        <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="e.g. Review antibiotics chapter 5" style={inputStyle} />
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 10 }}>
        <button className="wb-tap" onClick={onCancel} style={ghostBtn(t)}>Cancel</button>
        <button className="wb-tap" onClick={submit} disabled={mode === "topic" ? !topicId : !custom.trim()} style={primaryBtn(t)}>
          <Plus size={16} /> Add
        </button>
      </div>
    </div>
  );
}

/* ============================ Lecture edit sheet ============================ */
function LectureEditSheet({ t, card, label, lecture, courses, syllabus, busy, onClose, onSave, onDelete }: {
  t: Theme; card: React.CSSProperties; label: React.CSSProperties;
  lecture: LectureRow; courses: Course[]; syllabus: Syllabus | null; busy: boolean;
  onClose: () => void;
  onSave: (id: string, patch: Partial<{ status: LectureStatus; course_id: string; date: string; topic_ids: string[]; notes: string | null }>) => void;
  onDelete: (id: string) => void;
}) {
  const [status, setStatus] = useState<LectureStatus>(lecture.status);
  const [courseId, setCourseId] = useState<string>(lecture.course_id);
  const [date, setDate] = useState<string>(lecture.date);
  const [notes, setNotes] = useState<string>(lecture.notes ?? "");
  const [topicIds, setTopicIds] = useState<string[]>(lecture.topic_ids ?? []);
  const [topicQuery, setTopicQuery] = useState("");
  const [showPicker, setShowPicker] = useState((lecture.topic_ids ?? []).length > 0);

  // Reset topics if course changes to a different course than the lecture's
  useEffect(() => {
    if (courseId !== lecture.course_id) setTopicIds([]);
  }, [courseId, lecture.course_id]);

  const inputStyle: React.CSSProperties = {
    width: "100%", padding: "12px 14px", borderRadius: 12, background: t.surface,
    border: `1px solid ${t.border}`, color: t.text, fontSize: 15, boxSizing: "border-box",
  };
  const allTopics = syllabus?.courses.find((c) => c.id === courseId)?.topics ?? [];
  const filteredTopics = topicQuery.trim()
    ? allTopics.filter((tp) => tp.title.toLowerCase().includes(topicQuery.toLowerCase().trim()))
    : allTopics;
  const toggle = (id: string) =>
    setTopicIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.55)", zIndex: 40, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: t.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, width: "100%", maxWidth: 480, padding: 22, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <div style={{ fontSize: 18, fontWeight: 800 }}>Edit lecture</div>
          <button className="wb-tap" onClick={onClose} aria-label="Close"
            style={{ background: t.surface2, border: `1px solid ${t.border}`, color: t.text, borderRadius: 12, padding: 8, cursor: "pointer" }}>
            <X size={18} />
          </button>
        </div>

        <div style={{ marginBottom: 14 }}>
          <div style={{ ...label, marginBottom: 6 }}>COURSE</div>
          <select value={courseId} onChange={(e) => setCourseId(e.target.value)} style={inputStyle}>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>

        <div style={{ marginBottom: 14 }}>
          <div style={{ ...label, marginBottom: 6 }}>DATE</div>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={inputStyle} />
        </div>

        <div style={{ marginBottom: 14 }}>
          <div style={{ ...label, marginBottom: 6 }}>STATUS</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            <button className="wb-tap" onClick={() => setStatus("attended")} style={selChip(t, status === "attended", t.success)}>Attended</button>
            <button className="wb-tap" onClick={() => setStatus("missed")} style={selChip(t, status === "missed", t.warning)}>Missed</button>
            <button className="wb-tap" onClick={() => setStatus("excused")} style={selChip(t, status === "excused", t.muted)}>Excused</button>
          </div>
        </div>

        {/* Topics covered */}
        {allTopics.length > 0 && (
          <div style={{ marginBottom: 14, background: t.surface2, borderRadius: 12, padding: 10 }}>
            <button onClick={() => setShowPicker((v) => !v)} className="wb-tap"
              style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between",
                background: "transparent", border: "none", padding: "2px 4px", cursor: "pointer", color: t.text }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: t.muted, letterSpacing: 0.3 }}>
                TOPICS COVERED {topicIds.length > 0 && <span style={{ color: t.primary, marginLeft: 4 }}>· {topicIds.length}</span>}
              </span>
              <ChevronRight size={16} style={{ transform: showPicker ? "rotate(90deg)" : "none", color: t.muted }} />
            </button>
            {showPicker && (
              <div style={{ marginTop: 10 }}>
                <input value={topicQuery} onChange={(e) => setTopicQuery(e.target.value)} placeholder="Search topics…"
                  style={{ width: "100%", padding: "8px 12px", borderRadius: 10, background: t.bg,
                    border: `1px solid ${t.border}`, color: t.text, fontSize: 13, boxSizing: "border-box", marginBottom: 8 }} />
                <div style={{ maxHeight: 220, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
                  {filteredTopics.map((tp) => {
                    const on = topicIds.includes(tp.id);
                    return (
                      <button key={tp.id} onClick={() => toggle(tp.id)} className="wb-tap"
                        style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px",
                          background: on ? `${t.primary}22` : "transparent", border: "none",
                          borderRadius: 8, cursor: "pointer", color: t.text, textAlign: "left" }}>
                        <span style={{ width: 18, height: 18, flexShrink: 0, borderRadius: 5,
                          border: `1.5px solid ${on ? t.primary : t.border}`, background: on ? t.primary : "transparent",
                          display: "grid", placeItems: "center" }}>
                          {on && <Check size={12} color={t.bg} strokeWidth={3} />}
                        </span>
                        <span style={{ flex: 1, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{tp.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        <div style={{ marginBottom: 20 }}>
          <div style={{ ...label, marginBottom: 6 }}>NOTES · optional</div>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Any details worth remembering"
            style={{ ...inputStyle, minHeight: 72, resize: "vertical" }} />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 10 }}>
          <button className="wb-tap" onClick={() => onDelete(lecture.id)} disabled={busy}
            style={{ ...ghostBtn(t), color: t.warning, borderColor: `${t.warning}55` }}>
            <Trash2 size={16} /> Delete
          </button>
          <button className="wb-tap" onClick={() => onSave(lecture.id, { status, course_id: courseId, date, topic_ids: topicIds, notes: notes.trim() || null })}
            disabled={busy || !courseId} style={primaryBtn(t)}>
            {busy ? <Loader2 size={18} style={{ animation: "wbSpin 1s linear infinite" }} /> : <Check size={18} />} Save
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================ Shared UI ============================ */
function SegmentedControl<T extends string>({ t, anim, value, onChange, options }: {
  t: Theme; anim: boolean; value: T; onChange: (v: T) => void;
  options: { value: T; label: string; Icon?: React.ComponentType<any> }[];
}) {
  return (
    <div role="tablist" style={{ display: "flex", background: t.surface2, padding: 4, borderRadius: 14, gap: 4 }}>
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button key={o.value} role="tab" aria-selected={on} onClick={() => onChange(o.value)} className="wb-tap"
            style={{ flex: 1, padding: "10px 8px", borderRadius: 10, border: "none",
              background: on ? t.surface : "transparent", color: on ? t.text : t.muted,
              fontWeight: on ? 700 : 500, fontSize: 13, cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
              boxShadow: on ? `0 2px 8px ${t.bg}88` : "none",
              transition: anim ? "background .2s, color .2s" : "none" }}>
            {o.Icon && <o.Icon size={14} />} {o.label}
          </button>
        );
      })}
    </div>
  );
}

function DatePillRow({ t, value, onChange, todayISO, anim }: {
  t: Theme; value: string; onChange: (d: string) => void; todayISO: string; anim: boolean;
}) {
  // Show last 5 days + today; picker for older
  const today = new Date(todayISO + "T00:00:00");
  const days: { iso: string; label: string; sub: string }[] = [];
  for (let i = 4; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const iso = toDateStr(d);
    const isToday = iso === todayISO;
    const isYesterday = i === 1;
    days.push({
      iso,
      label: isToday ? "Today" : isYesterday ? "Yest" : d.toLocaleDateString(undefined, { weekday: "short" }),
      sub: String(d.getDate()),
    });
  }
  const isCustom = !days.some((d) => d.iso === value);
  const customLabel = isCustom ? new Date(value + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" }) : null;

  return (
    <div>
      <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 4, scrollbarWidth: "none" }}>
        {days.map((d) => {
          const on = value === d.iso;
          return (
            <button key={d.iso} onClick={() => onChange(d.iso)} className="wb-tap"
              style={{ flexShrink: 0, minWidth: 54, padding: "8px 10px", borderRadius: 12,
                background: on ? `${t.primary}22` : t.surface2, color: on ? t.primary : t.text,
                border: `1px solid ${on ? `${t.primary}55` : t.border}`, cursor: "pointer",
                display: "flex", flexDirection: "column", alignItems: "center", gap: 2,
                transition: anim ? "background .2s, color .2s" : "none" }}>
              <div style={{ fontSize: 11, fontWeight: 600, opacity: 0.8 }}>{d.label}</div>
              <div style={{ fontSize: 15, fontWeight: 800 }}>{d.sub}</div>
            </button>
          );
        })}
        <label style={{ flexShrink: 0, minWidth: 78, padding: "8px 10px", borderRadius: 12,
          background: isCustom ? `${t.primary}22` : `${t.growth}18`, color: isCustom ? t.primary : t.growth,
          border: `1px solid ${isCustom ? `${t.primary}55` : `${t.growth}44`}`, cursor: "pointer",
          display: "flex", flexDirection: "column", alignItems: "center", gap: 2, position: "relative" }}>
          <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.9 }}>{isCustom ? customLabel : "Pick date"}</div>
          <CalendarDays size={17} />
          <input type="date" value={value} max={todayISO} onChange={(e) => onChange(e.target.value)}
            style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer" }} />
        </label>
      </div>
      <div style={{ fontSize: 11, color: t.muted, marginTop: 4, textAlign: "center" }}>
        Tap <b style={{ color: t.growth }}>Pick date</b> to back-fill any past day.
      </div>
    </div>
  );
}

function RingProgress({ t, pct, size, strokeWidth, color, label, anim }: {
  t: Theme; pct: number; size: number; strokeWidth: number; color: string; label: React.ReactNode; anim: boolean;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.max(0, Math.min(100, pct)) / 100) * circumference;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={t.surface2} strokeWidth={strokeWidth} />
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color} strokeWidth={strokeWidth}
          strokeDasharray={circumference} strokeDashoffset={offset} strokeLinecap="round"
          style={{ transition: anim ? "stroke-dashoffset .6s cubic-bezier(.2,.8,.2,1)" : "none" }} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>{label}</div>
    </div>
  );
}

function MiniStat({ t, label, value, color, Icon }: {
  t: Theme; label: string; value: string; color: string; Icon: React.ComponentType<any>;
}) {
  return (
    <div style={{ background: t.surface2, borderRadius: 12, padding: "10px 8px", textAlign: "center" }}>
      <Icon size={16} color={color} />
      <div style={{ fontSize: 18, fontWeight: 800, color, marginTop: 4, lineHeight: 1 }}>{value}</div>
      <div style={{ fontSize: 10, color: t.muted, marginTop: 4, fontWeight: 600 }}>{label}</div>
    </div>
  );
}

function statusBtn(t: Theme, accent: string): React.CSSProperties {
  return {
    padding: "10px 8px", borderRadius: 12, background: `${accent}18`, color: accent,
    border: `1px solid ${accent}44`, fontWeight: 700, fontSize: 12, cursor: "pointer",
    display: "flex", alignItems: "center", justifyContent: "center", gap: 4,
  };
}

/* ============================ Small UI ============================ */
function BigStat({ t, value, accent }: { t: Theme; value: string; accent: string }) {
  return <div style={{ fontSize: 26, fontWeight: 800, color: accent, lineHeight: 1.1, margin: "4px 0 2px" }}>{value}</div>;
}
function Stat({ t, card, label, k, v, c }: { t: Theme; card: React.CSSProperties; label: React.CSSProperties; k: string; v: string; c: string }) {
  return <div style={card}><div style={label}>{k.toUpperCase()}</div><div style={{ fontSize: 22, fontWeight: 800, color: c, marginTop: 4 }}>{v}</div></div>;
}
function Mini({ t, k, v, cap }: { t: Theme; k: string; v: string; cap?: boolean }) {
  return <div><div style={{ fontSize: 11, color: t.muted, fontWeight: 600 }}>{k.toUpperCase()}</div><div style={{ fontSize: 15, fontWeight: 700, marginTop: 2, textTransform: cap ? "capitalize" : "none" }}>{v}</div></div>;
}
function Progress({ t, pct, color, anim, thin }: { t: Theme; pct: number; color: string; anim: boolean; thin?: boolean }) {
  return (
    <div style={{ height: thin ? 5 : 8, background: t.surface2, borderRadius: 999, overflow: "hidden" }}>
      <div style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: "100%", background: color, borderRadius: 999, transition: anim ? "width .6s cubic-bezier(.2,.8,.2,1)" : "none" }} />
    </div>
  );
}
function WeekGraph({ t, series, anim, height = 120, showAxis }: { t: Theme; series: { label: string; minutes: number; future: boolean }[]; anim: boolean; height?: number; showAxis?: boolean }) {
  // Pure CSS/flexbox bars — no layout measurement, so this renders reliably
  // on every device (the previous chart library needed a measured width).
  const maxMinutes = Math.max(60, ...series.map((d) => d.minutes));
  const labelH = 18;
  const valueH = showAxis ? 15 : 0;
  const barsH = Math.max(20, height - labelH - valueH - 4);

  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height, width: "100%" }}>
      {series.map((d, i) => {
        const ratio = maxMinutes > 0 ? d.minutes / maxMinutes : 0;
        const barH = d.minutes > 0 ? Math.max(6, Math.round(ratio * barsH)) : 3;
        const color = d.future ? t.surface2 : d.minutes > 0 ? t.primary : t.border;
        return (
          <div
            key={i}
            title={d.minutes > 0 ? `${d.label}: ${minutesToHM(d.minutes)}` : d.label}
            style={{ flex: 1, minWidth: 0, height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end" }}
          >
            {showAxis && (
              <div style={{ height: valueH, fontSize: 10, fontWeight: 700, color: d.minutes > 0 ? t.text : "transparent", lineHeight: `${valueH}px` }}>
                {d.minutes > 0 ? minutesToHM(d.minutes) : "0"}
              </div>
            )}
            <div
              style={{
                width: "100%", maxWidth: 34, height: barH, background: color,
                borderRadius: "6px 6px 2px 2px",
                transition: anim ? "height .5s cubic-bezier(.2,.8,.2,1)" : "none",
              }}
            />
            <div style={{ height: labelH, fontSize: 11, color: t.muted, lineHeight: `${labelH}px`, fontWeight: 600 }}>{d.label}</div>
          </div>
        );
      })}
    </div>
  );
}
function Stepper({ t, label, value, onChange, step = 1 }: { t: Theme; label: string; value: number; onChange: (v: number) => void; step?: number }) {
  const btn: React.CSSProperties = { width: 38, height: 38, borderRadius: 12, cursor: "pointer", background: t.surface2, border: `1px solid ${t.border}`, color: t.text, display: "grid", placeItems: "center" };
  return (
    <div style={{ textAlign: "center" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button className="wb-tap" aria-label={`decrease ${label}`} style={btn} onClick={() => onChange(value - step)}><Minus size={16} /></button>
        <div style={{ width: 52, fontSize: 30, fontWeight: 800 }}>{String(value).padStart(2, "0")}</div>
        <button className="wb-tap" aria-label={`increase ${label}`} style={btn} onClick={() => onChange(value + step)}><Plus size={16} /></button>
      </div>
      <div style={{ fontSize: 11, color: t.muted, marginTop: 4 }}>{label}</div>
    </div>
  );
}
function StatusDot({ t, status }: { t: Theme; status: TopicStatus }) {
  const c = status === "COMPLETED" ? t.success : status === "IN_PROGRESS" ? t.primary : t.muted;
  return status === "COMPLETED" ? <Check size={16} color={c} /> : <Circle size={12} color={c} fill={status === "IN_PROGRESS" ? c : "none"} />;
}
function StatusPill({ t, status, big }: { t: Theme; status: TopicStatus; big?: boolean }) {
  const map: Record<TopicStatus, { c: string; label: string }> = {
    COMPLETED: { c: t.success, label: "✓ Completed" },
    IN_PROGRESS: { c: t.primary, label: "In progress" },
    NOT_STARTED: { c: t.muted, label: "Not started" },
  };
  const s = map[status];
  return <span style={{ color: s.c, background: `${s.c}1c`, borderRadius: 999, padding: big ? "6px 14px" : "3px 10px", fontSize: big ? 13 : 11, fontWeight: 700, whiteSpace: "nowrap" }}>{s.label}</span>;
}
function BudArt({ t, stageIndex, anim }: { t: Theme; stageIndex: number; anim: boolean }) {
  const leaves = Math.min(4, Math.max(0, stageIndex));
  return (
    <div style={{ position: "relative", width: 120, height: 120, margin: "0 auto", animation: anim ? "wbFloat 4s ease-in-out infinite" : "none" }}>
      <div style={{ position: "absolute", inset: 0, borderRadius: "50%", background: `radial-gradient(circle, ${t.growth}33, transparent 65%)`, animation: anim ? "wbGlow 3.5s ease-in-out infinite" : "none" }} />
      <svg viewBox="0 0 100 100" width="120" height="120">
        <ellipse cx="50" cy="88" rx="26" ry="7" fill={t.border} />
        <path d={`M50 88 C50 ${80 - stageIndex * 10} 50 ${70 - stageIndex * 8} 50 ${Math.max(30, 72 - stageIndex * 12)}`} stroke={t.growth} strokeWidth="4" fill="none" strokeLinecap="round" />
        {leaves >= 1 && <path d="M50 66 C40 60 34 64 36 74 C46 74 50 70 50 66 Z" fill={t.growth} />}
        {leaves >= 2 && <path d="M50 58 C60 52 66 56 64 66 C54 66 50 62 50 58 Z" fill={t.success} />}
        {leaves >= 3 && <path d="M50 48 C40 42 34 46 36 56 C46 56 50 52 50 48 Z" fill={t.growth} />}
        {stageIndex >= 4 && (
          <g>
            {[0, 72, 144, 216, 288].map((deg) => (<ellipse key={deg} cx="50" cy="30" rx="6" ry="11" fill={t.celebration} transform={`rotate(${deg} 50 40)`} />))}
            <circle cx="50" cy="40" r="6" fill={t.warning} />
          </g>
        )}
        {stageIndex < 4 && stageIndex >= 1 && <circle cx="50" cy={Math.max(30, 72 - stageIndex * 12)} r="5" fill={t.growth} />}
        {stageIndex === 0 && <ellipse cx="50" cy="80" rx="9" ry="6" fill={t.growth} />}
      </svg>
    </div>
  );
}
function Toast({ t, toast, anim }: { t: Theme; toast: NonNullable<ToastState>; anim: boolean }) {
  return (
    <div style={{ position: "fixed", bottom: 104, left: "50%", zIndex: 50, transform: "translateX(-50%)", width: "min(420px, 90vw)", background: t.surface, border: `1px solid ${t.growth}55`, borderRadius: 16, padding: 14, boxShadow: "0 12px 40px rgba(0,0,0,.4)", animation: anim ? "wbToast .3s ease both" : "none", display: "flex", alignItems: "center", gap: 12 }}>
      <div style={{ width: 40, height: 40, borderRadius: 12, background: `${t.success}22`, display: "grid", placeItems: "center" }}><Check size={22} color={t.success} /></div>
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 800, color: t.text }}>{toast.title}</div>
        {toast.sub && <div style={{ fontSize: 13, color: t.muted }}>{toast.sub}</div>}
      </div>
      {typeof toast.xp === "number" && toast.xp !== 0 && <div style={{ color: t.celebration, fontWeight: 800, fontSize: 15 }}>+{toast.xp} XP</div>}
    </div>
  );
}
function GoldenBuzzer({ t, pct, anim, onClose }: { t: Theme; pct: number; anim: boolean; onClose: () => void }) {
  return (
    <div role="dialog" aria-modal="true" onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 100, display: "grid", placeItems: "center", background: "rgba(0,0,0,.55)", backdropFilter: "blur(3px)", padding: 24 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: t.surface, border: `1px solid ${t.celebration}`, borderRadius: 24, padding: 30, textAlign: "center", maxWidth: 340, width: "100%", boxShadow: `0 0 60px ${t.celebration}55`, animation: anim ? "wbPop .5s cubic-bezier(.2,.9,.3,1.2) both" : "none" }}>
        <div style={{ width: 92, height: 92, margin: "0 auto 14px", borderRadius: "50%", background: `radial-gradient(circle, ${t.celebration}, ${t.warning})`, display: "grid", placeItems: "center", animation: anim ? "wbGlow 1.4s ease-in-out infinite" : "none" }}>
          <Star size={44} color="#fff" fill="#fff" />
        </div>
        <div style={{ fontSize: 22, fontWeight: 800, color: t.celebration }}>{pct}% of your syllabus!</div>
        <div style={{ color: t.muted, fontSize: 14, marginTop: 6 }}>A real milestone. Your Bud just grew — and you earned +100 XP.</div>
        <button className="wb-tap" onClick={onClose} style={{ ...primaryBtn(t), background: t.celebration, color: "#20160a", marginTop: 18 }}>Keep going</button>
      </div>
    </div>
  );
}

/* ============================ Style factories ============================ */
function primaryBtn(t: Theme): React.CSSProperties {
  return { width: "100%", padding: 15, borderRadius: 14, border: "none", cursor: "pointer", background: t.primary, color: "#fff", fontWeight: 800, fontSize: 15, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 };
}
function ghostBtn(t: Theme): React.CSSProperties {
  return { width: "100%", padding: 12, borderRadius: 12, cursor: "pointer", background: t.surface2, color: t.text, border: `1px solid ${t.border}`, fontWeight: 700, fontSize: 14, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 };
}
function chip(t: Theme): React.CSSProperties {
  return { background: t.surface2, border: `1px solid ${t.border}`, color: t.text, borderRadius: 999, padding: "6px 12px", fontSize: 13, fontWeight: 600, cursor: "pointer" };
}
function selChip(t: Theme, active: boolean, accent?: string): React.CSSProperties {
  const c = accent || t.primary;
  return { background: active ? `${c}26` : t.surface2, color: active ? c : t.text, border: `1px solid ${active ? c : t.border}`, borderRadius: 999, padding: "8px 14px", fontSize: 13, fontWeight: active ? 700 : 500, cursor: "pointer", display: "inline-flex", alignItems: "center" };
}
