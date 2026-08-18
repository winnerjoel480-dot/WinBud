"use client";

import React, { useEffect, useState } from "react";
import { X, Check, Loader2, TrendingUp, TrendingDown, Sparkles } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database.types";
import { getWeekReview, saveWeekReview } from "@/lib/data/review";
import { minutesToHM } from "@/lib/format";

interface ReviewTheme {
  bg: string; surface: string; surface2: string; border: string;
  text: string; muted: string; primary: string; secondary: string;
  growth: string; success: string; warning: string; celebration: string;
}
type WeekReview = Awaited<ReturnType<typeof getWeekReview>>;

const STRONG_OPTS = ["Planned ahead", "Started early", "Good focus", "Enough energy", "Fewer distractions", "Clear goal"];
const WEAK_OPTS = ["I was tired", "I was distracted", "Other commitments", "I didn't plan", "Low motivation", "Unexpected event"];
const HELP_OPTS = ["Plan ahead", "Start earlier", "Shorter focused blocks", "Remove distractions", "Set a clear goal", "Rest earlier"];

export default function ReviewSheet({
  t, supabase, weekStart, onClose,
}: {
  t: ReviewTheme;
  supabase: SupabaseClient<Database>;
  weekStart: Date;
  onClose: () => void;
}) {
  const [data, setData] = useState<WeekReview | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const [strong, setStrong] = useState<string[]>([]);
  const [strongOther, setStrongOther] = useState("");
  const [weak, setWeak] = useState<string[]>([]);
  const [weakOther, setWeakOther] = useState("");
  const [help, setHelp] = useState<string[]>([]);
  const [helpOther, setHelpOther] = useState("");
  const [insight, setInsight] = useState<string | null>(null);
  const [insightLoading, setInsightLoading] = useState(false);
  const [insightError, setInsightError] = useState<string | null>(null);
  const aiEnabled = process.env.NEXT_PUBLIC_AI_INSIGHTS === "true";

  useEffect(() => {
    let cancelled = false;
    getWeekReview(supabase, weekStart)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        if (d.ai_insight) setInsight(d.ai_insight);
        if (d.saved) {
          setStrong(d.saved.strongest_reasons ?? []);
          setStrongOther(d.saved.strongest_reason_other ?? "");
          setWeak(d.saved.weakest_reasons ?? []);
          setWeakOther(d.saved.weakest_reason_other ?? "");
          setHelp(d.saved.could_have_helped ?? []);
          setHelpOther(d.saved.could_have_helped_other ?? "");
        }
      })
      .catch(console.error)
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [supabase, weekStart]);

  async function generateInsight() {
    if (!data) return;
    setInsightLoading(true);
    setInsightError(null);
    try {
      const resp = await fetch("/api/insights", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ weekStart: data.week_start.slice(0, 10) }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setInsightError(json.error || "Couldn't get an insight this time.");
      } else if (json.insight) {
        setInsight(json.insight);
      }
    } catch {
      setInsightError("Couldn't reach the AI right now.");
    } finally {
      setInsightLoading(false);
    }
  }

  const toggle = (arr: string[], set: (v: string[]) => void, v: string) =>
    set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  async function save() {
    if (!data) return;
    setSaving(true);
    try {
      await saveWeekReview(supabase, weekStart, {
        strongestDay: data.strongest_day,
        weakestDay: data.weakest_day,
        strongestReasons: strong, strongestOther: strongOther,
        weakestReasons: weak, weakestOther: weakOther,
        couldHaveHelped: help, couldHaveHelpedOther: helpOther,
      });
      setSaved(true);
      setTimeout(onClose, 900);
    } catch (e) {
      console.error(e);
    } finally {
      setSaving(false);
    }
  }

  const card: React.CSSProperties = { background: t.surface, border: `1px solid ${t.border}`, borderRadius: 16, padding: 16 };
  const chip = (on: boolean, accent: string): React.CSSProperties => ({
    background: on ? `${accent}26` : t.surface2, color: on ? accent : t.text,
    border: `1px solid ${on ? accent : t.border}`, borderRadius: 999,
    padding: "8px 13px", fontSize: 13, fontWeight: on ? 700 : 500, cursor: "pointer",
  });
  const textarea: React.CSSProperties = {
    marginTop: 8, width: "100%", padding: 10, borderRadius: 10, resize: "vertical",
    background: t.surface2, color: t.text, border: `1px solid ${t.border}`, fontSize: 14, fontFamily: "inherit",
  };

  const deltaMin = data ? data.total_minutes - data.prev_total_minutes : 0;
  const fmtDay = (d: string | null) =>
    d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, { weekday: "long" }) : "—";

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 95, background: "rgba(0,0,0,.55)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: t.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTop: `1px solid ${t.border}`, width: "min(480px,100%)", maxHeight: "92vh", overflowY: "auto", padding: 20, color: t.text, fontFamily: "'Plus Jakarta Sans','Inter',sans-serif" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
          <h2 style={{ fontSize: 20, fontWeight: 800 }}>Weekly review</h2>
          <button aria-label="Close" onClick={onClose} className="wb-tap" style={{ background: t.surface2, border: `1px solid ${t.border}`, color: t.text, borderRadius: 10, padding: 8, cursor: "pointer" }}><X size={18} /></button>
        </div>
        <p style={{ color: t.muted, fontSize: 13, marginBottom: 16 }}>A look back — no pressure, just what helps you next week.</p>

        {loading ? (
          <div style={{ textAlign: "center", padding: 30 }}><Loader2 size={26} style={{ animation: "wbSpin 1s linear infinite", color: t.growth }} /></div>
        ) : !data ? (
          <div style={{ color: t.muted }}>Couldn&apos;t load this week.</div>
        ) : (
          <>
            <div style={{ ...card, marginBottom: 12 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                <Stat t={t} k="Total study" v={data.total_minutes ? minutesToHM(data.total_minutes) : "No study recorded"} c={t.primary} />
                <Stat t={t} k="Study days" v={`${data.study_days}/7`} c={t.growth} />
                <Stat t={t} k="Topics completed" v={`${data.topics_completed}`} c={t.celebration} />
                <Stat t={t} k="Syllabus" v={`${data.syllabus_pct}%`} c={t.secondary} />
              </div>
              {(data.total_minutes > 0 || data.prev_total_minutes > 0) && (
                <div style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: deltaMin >= 0 ? t.success : t.warning }}>
                  {deltaMin >= 0 ? <TrendingUp size={15} /> : <TrendingDown size={15} />}
                  {deltaMin >= 0
                    ? `Up ${minutesToHM(Math.abs(deltaMin))} vs last week`
                    : `Down ${minutesToHM(Math.abs(deltaMin))} vs last week — still time to build momentum`}
                </div>
              )}
            </div>

            {aiEnabled && data.has_data && (
              <div style={{ ...card, marginBottom: 12, background: `${t.secondary}0F`, border: `1px solid ${t.secondary}33` }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: insight ? 10 : 0 }}>
                  <Sparkles size={16} style={{ color: t.secondary }} />
                  <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.3, color: t.secondary }}>YOUR COACH THIS WEEK</div>
                </div>
                {insight ? (
                  <div style={{ fontSize: 14, lineHeight: 1.55, whiteSpace: "pre-wrap" }}>{insight}</div>
                ) : (
                  <>
                    <button className="wb-tap" disabled={insightLoading} onClick={generateInsight}
                      style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 14px", borderRadius: 10,
                        background: t.secondary, color: "#fff", border: "none", cursor: "pointer",
                        fontWeight: 700, fontSize: 13 }}>
                      {insightLoading ? <Loader2 size={14} style={{ animation: "wbSpin 1s linear infinite" }} /> : <Sparkles size={14} />}
                      {insightLoading ? "Reflecting on your week…" : "Get a personal reflection"}
                    </button>
                    {insightError && <div style={{ marginTop: 8, fontSize: 12, color: t.warning }}>{insightError}</div>}
                  </>
                )}
              </div>
            )}

            {!data.has_data ? (
              <div style={{ ...card, color: t.muted, fontSize: 14 }}>
                No study recorded this week yet. Whenever you&apos;re ready, your first win starts here. 🌱
              </div>
            ) : (
              <>
                <div style={{ ...card, marginBottom: 12 }}>
                  <div style={{ fontSize: 13, color: t.muted, marginBottom: 2 }}>Your strongest day was</div>
                  <div style={{ fontWeight: 800, color: t.success, marginBottom: 10 }}>{fmtDay(data.strongest_day)}</div>
                  <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>What helped you perform well?</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {STRONG_OPTS.map((o) => (
                      <button key={o} className="wb-tap" style={chip(strong.includes(o), t.success)} onClick={() => toggle(strong, setStrong, o)}>{o}</button>
                    ))}
                  </div>
                  <textarea rows={2} placeholder="Anything else? (optional)" value={strongOther} onChange={(e) => setStrongOther(e.target.value)} style={textarea} />
                </div>

                <div style={{ ...card, marginBottom: 12 }}>
                  <div style={{ fontSize: 13, color: t.muted, marginBottom: 2 }}>Your quietest day was</div>
                  <div style={{ fontWeight: 800, color: t.warning, marginBottom: 10 }}>{fmtDay(data.weakest_day)}</div>
                  <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>What happened?</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {WEAK_OPTS.map((o) => (
                      <button key={o} className="wb-tap" style={chip(weak.includes(o), t.primary)} onClick={() => toggle(weak, setWeak, o)}>{o}</button>
                    ))}
                  </div>
                  <textarea rows={2} placeholder="Anything else? (optional)" value={weakOther} onChange={(e) => setWeakOther(e.target.value)} style={textarea} />
                </div>

                <div style={{ ...card, marginBottom: 16 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>What could have helped?</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {HELP_OPTS.map((o) => (
                      <button key={o} className="wb-tap" style={chip(help.includes(o), t.growth)} onClick={() => toggle(help, setHelp, o)}>{o}</button>
                    ))}
                  </div>
                  <textarea rows={2} placeholder="Your own idea (optional)" value={helpOther} onChange={(e) => setHelpOther(e.target.value)} style={textarea} />
                </div>
              </>
            )}

            <button className="wb-tap" onClick={save} disabled={saving || saved} style={{ width: "100%", padding: 14, borderRadius: 14, border: "none", cursor: "pointer", background: saved ? t.success : t.primary, color: "#fff", fontWeight: 800, fontSize: 15, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
              {saving ? <Loader2 size={18} style={{ animation: "wbSpin 1s linear infinite" }} /> : saved ? <Check size={18} /> : null}
              {saved ? "Saved" : "Save review"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function Stat({ t, k, v, c }: { t: ReviewTheme; k: string; v: string; c: string }) {
  return (
    <div>
      <div style={{ fontSize: 11, color: t.muted, fontWeight: 600 }}>{k.toUpperCase()}</div>
      <div style={{ fontSize: 18, fontWeight: 800, color: c, marginTop: 2 }}>{v}</div>
    </div>
  );
}
