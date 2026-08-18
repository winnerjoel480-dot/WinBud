"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Home, BookOpen, ListChecks, TrendingUp, Sprout, Plus, Minus, Check,
  ChevronLeft, ChevronRight, Settings as SettingsIcon, X, Zap, ArrowRight, Star, Circle,
  Pencil, Trash2, LogOut, Loader2, PlayCircle, RotateCcw, Compass, Target,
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
  const [tab, setTab] = useState<"home" | "study" | "topics" | "progress" | "bud">("home");
  const [themeName, setThemeName] = useState<"dark" | "light">("dark");
  const [reduced, setReduced] = useState(false);

  const [syllabus, setSyllabus] = useState<Syllabus | null>(null);
  const [dash, setDash] = useState<Dash | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [courseProgress, setCourseProgress] = useState<CourseProgress>([]);
  const [activityBreakdown, setActivityBreakdown] = useState<ActivityBreakdown>([]);
  const [achievements, setAchievements] = useState<Achievements>([]);
  const [todaySessions, setTodaySessions] = useState<DaySession[]>([]);
  const [nextActions, setNextActions] = useState<NextAction[]>([]);

  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [editing, setEditing] = useState<DaySession | null>(null);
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

  const showToast = useCallback((s: ToastState) => {
    setToast(s);
    setTimeout(() => setToast(null), 2600);
  }, []);

  const refresh = useCallback(async () => {
    const [syl, d, ts, cp, ab, ac, na] = await Promise.all([
      getSyllabus(supabase),
      getDashboard(supabase),
      getSessionsForDate(supabase, toDateStr(new Date())),
      getCourseProgress(supabase),
      getActivityBreakdown(supabase),
      getAchievements(supabase),
      getNextActions(supabase),
    ]);
    setSyllabus(syl);
    setDash(d);
    setTodaySessions(ts);
    setCourseProgress(cp);
    setActivityBreakdown(ab);
    setAchievements(ac);
    setNextActions(na);
    void saveSnapshot("core", { syl, d, ts, cp, ab, ac, na });
    setPending(await outboxCount());
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [syl, d, st, acts, ts, cp, ab, ac, na] = await Promise.all([
          getSyllabus(supabase),
          getDashboard(supabase),
          getSettings(supabase),
          getActivities(supabase),
          getSessionsForDate(supabase, toDateStr(new Date())),
          getCourseProgress(supabase),
          getActivityBreakdown(supabase),
          getAchievements(supabase),
          getNextActions(supabase),
        ]);
        if (cancelled) return;
        setSyllabus(syl);
        setDash(d);
        setSettings(st);
        setActivities(acts);
        setTodaySessions(ts);
        setCourseProgress(cp);
        setActivityBreakdown(ab);
        setAchievements(ac);
        setNextActions(na);
        // apply saved preferences
        const sysDark =
          typeof window !== "undefined" &&
          window.matchMedia?.("(prefers-color-scheme: dark)").matches;
        setThemeName(st.theme === "LIGHT" ? "light" : st.theme === "DARK" ? "dark" : sysDark ? "dark" : "light");
        setReduced(
          st.motion === "REDUCED" ||
            (typeof window !== "undefined" &&
              !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches),
        );
        void saveSnapshot("core", { syl, d, ts, cp, ab, ac, na });
        void saveSnapshot("meta", { st, acts });
        setPending(await outboxCount());
      } catch (e) {
        console.error(e);
        // offline / network failure — render from the last cached snapshot
        try {
          const core = await loadSnapshot<{ syl: Syllabus; d: Dash; ts: DaySession[]; cp: CourseProgress; ab: ActivityBreakdown; ac: Achievements; na?: NextAction[] }>("core");
          const meta = await loadSnapshot<{ st: Settings; acts: Activity[] }>("meta");
          if (core && !cancelled) {
            setSyllabus(core.syl); setDash(core.d); setTodaySessions(core.ts);
            setCourseProgress(core.cp); setActivityBreakdown(core.ab); setAchievements(core.ac);
            if (core.na) setNextActions(core.na);
          }
          if (meta && !cancelled) {
            setSettings(meta.st); setActivities(meta.acts);
            setThemeName(meta.st.theme === "LIGHT" ? "light" : "dark");
          }
          if (!cancelled) setPending(await outboxCount());
        } catch (e2) {
          console.error(e2);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase]);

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
  const optimisticToday = (id: string, input: RecordSessionInput): DaySession => ({
    id, date: input.date ? toDateStr(input.date) : toDateStr(new Date()),
    durationMinutes: input.durationMinutes, notes: input.notes ?? null,
    courseId: input.courseId ?? null, sectionId: input.sectionId ?? null,
    topicId: input.topicId ?? null, activities: input.activities ?? [],
  });
  const isToday = (input: RecordSessionInput) =>
    (input.date ? toDateStr(input.date) : toDateStr(new Date())) === toDateStr(new Date());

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
      setTab("home");
    } catch {
      await enqueue({ id: clientId, kind: "record", createdAt: Date.now(), clientId, input });
      if (isToday(input)) setTodaySessions((prev) => [optimisticToday(clientId, input), ...prev]);
      setPending(await outboxCount());
      showToast({ title: "Saved on this device", sub: "It'll sync when you're back online." });
      setTab("home");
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
      setTodaySessions((prev) => prev.map((s) => (s.id === sessionId ? optimisticToday(sessionId, input) : s)));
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
      setTodaySessions((prev) => prev.filter((s) => s.id !== sessionId));
      setPending(await outboxCount());
      setEditing(null);
      showToast({ title: "Removed on this device", sub: "It'll sync when you're back online." });
    } finally {
      setBusy(false);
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
                {...{ t, card, label, email, dash, settings, anim, nextActions,
                  onQuickRecord: () => setTab("study"), onViewTopic: (id) => setSelectedTopicId(id),
                  onOpenCourse: () => setTab("topics"),
                  onSettings: () => setShowSettings(true), onReview: () => setShowReview(true) }}
              />
            ) : (
              <div style={{ textAlign: "center", paddingTop: 60, color: t.muted }}>
                <Loader2 size={24} style={{ animation: "wbSpin 1s linear infinite", color: t.growth, marginBottom: 10 }} />
                <div style={{ fontSize: 14 }}>Loading dashboard…</div>
              </div>
            ))}
            {tab === "study" && (
              <StudyScreen
                {...{ t, card, label, courses: syllabus?.courses ?? [], activities, busy,
                  today: todaySessions, courseName, topicTitle, anim,
                  onRecord: handleRecord, onEdit: (s) => setEditing(s), onDelete: handleDelete }}
              />
            )}
            {tab === "topics" && (syllabus ? (
              <TopicsScreen {...{ t, card, label, syllabus, onOpen: (id) => setSelectedTopicId(id) }} />
            ) : (
              <div style={{ textAlign: "center", paddingTop: 60, color: t.muted }}>
                <Loader2 size={24} style={{ animation: "wbSpin 1s linear infinite", color: t.growth, marginBottom: 10 }} />
                <div style={{ fontSize: 14 }}>Loading topics…</div>
              </div>
            ))}
            {tab === "progress" && (dash ? (
              <ProgressScreen {...{ t, card, label, dash, courseProgress, activityBreakdown, anim }} />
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
  onSelect: (id: "home" | "study" | "topics" | "progress" | "bud") => void;
}) {
  const items = [
    { id: "home", label: "Home", Icon: Home },
    { id: "study", label: "Study", Icon: BookOpen },
    { id: "topics", label: "Topics", Icon: ListChecks },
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
function HomeScreen({ t, card, label, email, dash, settings, anim, nextActions, onQuickRecord, onViewTopic, onOpenCourse, onSettings, onReview }: {
  t: Theme; card: React.CSSProperties; label: React.CSSProperties; email: string;
  dash: Dash; settings: Settings | null; anim: boolean; nextActions: NextAction[];
  onQuickRecord: () => void; onViewTopic: (id: string) => void; onOpenCourse: (id: string) => void;
  onSettings: () => void; onReview: () => void;
}) {
  const targetWeek = (settings?.daily_target_minutes ?? 240) * 7;
  const minWeek = (settings?.daily_minimum_minutes ?? 180) * 7;
  const weekState =
    dash.week_minutes >= targetWeek ? { txt: "Target achieved", c: t.success }
    : dash.week_minutes >= minWeek ? { txt: "Minimum achieved", c: t.growth }
    : { txt: "Below your weekly target", c: t.warning };

  return (
    <div>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: -0.3 }}>Hello, Scholar 👋</div>
          <div style={{ color: t.muted, fontSize: 14 }}>Welcome to WinBud</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: t.celebration, background: `${t.celebration}1e`, padding: "6px 10px", borderRadius: 999 }}>
            <Zap size={12} style={{ verticalAlign: -1 }} /> Lv {dash.level} · {dash.xp} XP
          </span>
          <button aria-label="Settings" onClick={onSettings} className="wb-tap"
            style={{ background: t.surface2, border: `1px solid ${t.border}`, color: t.text, borderRadius: 12, padding: 8, cursor: "pointer" }}>
            <SettingsIcon size={18} />
          </button>
        </div>
      </header>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
        <div style={card}>
          <div style={label}>TODAY</div>
          <BigStat t={t} value={dash.today_minutes ? minutesToHM(dash.today_minutes) : "—"} accent={t.primary} />
          <div style={{ color: t.muted, fontSize: 12 }}>{dash.today_minutes ? "studied so far" : "No study recorded yet"}</div>
        </div>
        <div style={card}>
          <div style={label}>THIS WEEK</div>
          <BigStat t={t} value={dash.week_minutes ? minutesToHM(dash.week_minutes) : "—"} accent={t.secondary} />
          <div style={{ color: weekState.c, fontSize: 12, fontWeight: 600 }}>{weekState.txt}</div>
        </div>
      </div>

      <div style={{ ...card, marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <div style={label}>THIS WEEK&apos;S STUDY</div>
          <div style={{ fontSize: 12, color: t.muted }}>{dash.study_days}/7 days</div>
        </div>
        <WeekGraph t={t} series={dash.week_series} anim={anim} height={120} />
      </div>

      <div style={{ ...card, marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={label}>SEMESTER SYLLABUS</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: t.growth }}>{dash.semester.pct}%</div>
        </div>
        <div style={{ fontSize: 15, fontWeight: 700, margin: "4px 0 10px" }}>
          {dash.semester.completed}/{dash.semester.total} topics completed
        </div>
        <Progress t={t} pct={dash.semester.pct} color={t.growth} anim={anim} />
      </div>

      <div style={{ ...card, marginBottom: 12, borderColor: `${t.primary}55` }}>
        <div style={label}>NEXT ACADEMIC ACTION</div>
        {dash.next_topic ? (
          <>
            <div style={{ fontSize: 17, fontWeight: 700, margin: "6px 0 2px" }}>
              {dash.next_topic.status === "IN_PROGRESS" ? "Continue " : "Start "}{dash.next_topic.title}
            </div>
            <div style={{ color: t.muted, fontSize: 13, marginBottom: 12 }}>
              {dash.next_topic.course}{dash.next_topic.section ? ` · ${dash.next_topic.section}` : ""}
            </div>
            <button className="wb-tap" onClick={() => dash.next_topic && onViewTopic(dash.next_topic.id)} style={ghostBtn(t)}>
              View topic <ArrowRight size={16} />
            </button>
          </>
        ) : (
          <div style={{ marginTop: 8, color: t.success, fontWeight: 700 }}>
            <Check size={16} style={{ verticalAlign: -2 }} /> Syllabus complete — outstanding.
          </div>
        )}
      </div>

      {dash.recent.length > 0 && (
        <div style={{ ...card, marginBottom: 12 }}>
          <div style={label}>RECENT</div>
          <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}>
            {dash.recent.map((r) => (
              <div key={r.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: t.muted }}>{r.topic ?? r.course ?? "Study"}</span>
                <span style={{ fontWeight: 700 }}>{minutesToHM(r.minutes)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {nextActions.length > 0 && (
        <div style={{ ...card, marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <div style={{ ...label }}>NEXT MOVES</div>
            <div style={{ fontSize: 11, color: t.muted }}>Based on your progress</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {nextActions.map((a, i) => (
              <NextActionRow key={`${a.kind}-${i}`} t={t} action={a}
                onClick={() => {
                  if (a.topic_id) onViewTopic(a.topic_id);
                  else if (a.course_id) onOpenCourse(a.course_id);
                  else onQuickRecord();
                }} />
            ))}
          </div>
        </div>
      )}

      <button className="wb-tap" onClick={onReview} style={{ ...ghostBtn(t), marginBottom: 12 }}>
        <TrendingUp size={16} /> Weekly review
      </button>
      <button className="wb-tap" onClick={onQuickRecord} style={primaryBtn(t)}>
        <Plus size={20} /> Record study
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
function StudyScreen({ t, card, label, courses, activities, busy, today, courseName, topicTitle, anim, onRecord, onEdit, onDelete }: {
  t: Theme; card: React.CSSProperties; label: React.CSSProperties; courses: Course[];
  activities: Activity[]; busy: boolean; today: DaySession[];
  courseName: (id: string | null) => string | null; topicTitle: (id: string | null) => string | null;
  anim: boolean; onRecord: (i: RecordSessionInput) => void; onEdit: (s: DaySession) => void; onDelete: (id: string) => void;
}) {
  return (
    <div>
      <h1 style={{ fontSize: 22, fontWeight: 800, marginBottom: 2 }}>Record study</h1>
      <p style={{ color: t.muted, fontSize: 14, marginBottom: 16 }}>Only duration is required. Everything else is optional.</p>

      <StudyForm t={t} card={card} label={label} courses={courses} activities={activities} busy={busy}
        submitLabel="Record study session" onSubmit={onRecord} />

      <div style={{ marginTop: 22 }}>
        <div style={{ ...label, marginBottom: 8 }}>TODAY&apos;S ENTRIES</div>
        {today.length === 0 ? (
          <div style={{ ...card, color: t.muted, fontSize: 14 }}>No entries yet today. Your first win starts here. 🌱</div>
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

function StudyForm({ t, card, label, courses, activities, busy, submitLabel, initial, onSubmit }: {
  t: Theme; card: React.CSSProperties; label: React.CSSProperties; courses: Course[];
  activities: Activity[]; busy: boolean; submitLabel: string;
  initial?: DaySession; onSubmit: (i: RecordSessionInput) => void;
}) {
  const [hours, setHours] = useState(initial ? Math.floor(initial.durationMinutes / 60) : 1);
  const [minutes, setMinutes] = useState(initial ? initial.durationMinutes % 60 : 0);
  const [date, setDate] = useState(initial ? initial.date : toDateStr(new Date()));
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
function ProgressScreen({ t, card, label, dash, courseProgress, activityBreakdown, anim }: {
  t: Theme; card: React.CSSProperties; label: React.CSSProperties; dash: Dash;
  courseProgress: CourseProgress; activityBreakdown: ActivityBreakdown; anim: boolean;
}) {
  const avg = dash.study_days ? Math.round(dash.week_minutes / dash.study_days) : 0;
  const withData = dash.week_series.filter((d) => !d.future);
  const best = [...withData].sort((a, b) => b.minutes - a.minutes)[0];
  const worst = [...withData].sort((a, b) => a.minutes - b.minutes)[0];
  const maxAct = Math.max(1, ...activityBreakdown.map((a) => a.count));

  return (
    <div>
      <h1 style={{ fontSize: 22, fontWeight: 800, marginBottom: 12 }}>Progress</h1>

      <div style={{ ...card, marginBottom: 12 }}>
        <div style={label}>HOURS STUDIED PER DAY · THIS WEEK</div>
        <div style={{ marginTop: 8 }}><WeekGraph t={t} series={dash.week_series} anim={anim} height={160} showAxis /></div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
        <Stat t={t} card={card} label={label} k="Total this week" v={dash.week_minutes ? minutesToHM(dash.week_minutes) : "—"} c={t.primary} />
        <Stat t={t} card={card} label={label} k="Avg / study day" v={avg ? minutesToHM(avg) : "—"} c={t.secondary} />
        <Stat t={t} card={card} label={label} k="Study days" v={`${dash.study_days}/7`} c={t.growth} />
        <Stat t={t} card={card} label={label} k="Topics completed" v={`${dash.semester.completed}`} c={t.celebration} />
      </div>

      {dash.week_minutes > 0 && best && worst && (
        <div style={{ ...card, marginBottom: 12 }}>
          <div style={label}>THIS WEEK</div>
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
