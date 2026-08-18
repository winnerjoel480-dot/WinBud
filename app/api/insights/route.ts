import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODEL = process.env.ANTHROPIC_MODEL || "claude-haiku-4-5-20251001";
const MAX_TOKENS = 500;

// Warm, specific, non-shaming — matches WinBud's supportive voice.
const SYSTEM_PROMPT = `You are a supportive study coach speaking to a 400-level Nigerian medical student who uses WinBud to track their study.

Your goals:
- Reference the actual numbers they share. Never invent statistics.
- Sound warm and specific, not generic or preachy.
- If the week was quiet, acknowledge it kindly without minimising and without shame.
- If the week was strong, celebrate the specific thing that worked.
- Keep it to 2 short paragraphs, under 120 words total.
- End with one concrete, doable idea for next week — not a lecture.
- Address them directly ("you"). Never use their name. Avoid clinical jargon.
- Do not include bullet points or headers. Plain prose only.`;

interface WeekReview {
  week_start: string;
  total_minutes: number;
  study_days: number;
  topics_completed: number;
  syllabus_pct: number;
  prev_total_minutes: number;
  prev_study_days: number;
  strongest_day: string | null;
  weakest_day: string | null;
  has_data: boolean;
  saved: {
    strongest_reasons?: string[] | null;
    strongest_reason_other?: string | null;
    weakest_reasons?: string[] | null;
    weakest_reason_other?: string | null;
    could_have_helped?: string[] | null;
    could_have_helped_other?: string | null;
  } | null;
}

function fmtDay(iso: string | null): string {
  if (!iso) return "—";
  return new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", { weekday: "long" });
}
function fmtHM(mins: number): string {
  const h = Math.floor(mins / 60), m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function buildUserMessage(r: WeekReview): string {
  const parts: string[] = [];
  parts.push(`Week of ${r.week_start.slice(0, 10)}:`);
  parts.push(`- Total study time: ${fmtHM(r.total_minutes)} across ${r.study_days} of 7 days.`);
  parts.push(`- Previous week: ${fmtHM(r.prev_total_minutes)} across ${r.prev_study_days} of 7 days.`);
  parts.push(`- Topics completed this week: ${r.topics_completed}.`);
  parts.push(`- Overall syllabus progress: ${r.syllabus_pct}%.`);
  if (r.strongest_day) parts.push(`- Strongest day: ${fmtDay(r.strongest_day)}.`);
  if (r.weakest_day && r.weakest_day !== r.strongest_day) parts.push(`- Quietest day: ${fmtDay(r.weakest_day)}.`);

  if (r.saved) {
    const s = r.saved;
    const strong = [...(s.strongest_reasons ?? []), s.strongest_reason_other].filter(Boolean).join(", ");
    const weak = [...(s.weakest_reasons ?? []), s.weakest_reason_other].filter(Boolean).join(", ");
    const help = [...(s.could_have_helped ?? []), s.could_have_helped_other].filter(Boolean).join(", ");
    if (strong) parts.push(`- They said what helped on the strong day: ${strong}.`);
    if (weak) parts.push(`- They said what got in the way on the quiet day: ${weak}.`);
    if (help) parts.push(`- They said what could have helped: ${help}.`);
  }

  parts.push("");
  parts.push("Write a warm, specific 2-paragraph reflection that references these numbers and ends with one concrete idea for next week.");
  return parts.join("\n");
}

interface AnthropicContentBlock { type: string; text?: string }
interface AnthropicMessagesResponse { content?: AnthropicContentBlock[]; error?: { message?: string } }

export async function POST(request: Request) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "AI insights are not configured on this server." }, { status: 503 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  let body: { weekStart?: string } = {};
  try { body = await request.json(); } catch { /* empty body ok */ }
  const weekStart = body.weekStart;
  if (!weekStart || !/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) {
    return NextResponse.json({ error: "weekStart (YYYY-MM-DD) required" }, { status: 400 });
  }

  // Cache hit? Return without spending tokens.
  const { data: cached } = await supabase
    .from("week_ai_insights")
    .select("insight, model, created_at")
    .eq("user_id", user.id)
    .eq("week_start", weekStart)
    .maybeSingle();
  if (cached?.insight) {
    return NextResponse.json({ insight: cached.insight, model: cached.model, cached: true });
  }

  // Real stats from the DB — never fabricated.
  const { data: review, error: reviewErr } = await supabase.rpc("get_week_review", {
    p_week_start: weekStart,
  });
  if (reviewErr || !review) {
    return NextResponse.json({ error: "Couldn't load week review" }, { status: 500 });
  }
  const wr = review as unknown as WeekReview;
  if (!wr.has_data) {
    return NextResponse.json({
      insight:
        "This week didn't have any study recorded yet — that's a valid data point, not a failure. When you're ready, one small session is enough to break the ice; even 20 minutes tomorrow morning gives you something concrete to build on.",
      cached: false,
    });
  }

  // Call Anthropic.
  let insight: string;
  try {
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: buildUserMessage(wr) }],
      }),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      console.error("Anthropic API error", resp.status, errText);
      return NextResponse.json({ error: "AI request failed" }, { status: 502 });
    }

    const json = (await resp.json()) as AnthropicMessagesResponse;
    insight = (json.content ?? [])
      .filter((c) => c.type === "text" && c.text)
      .map((c) => c.text as string)
      .join("\n")
      .trim();
    if (!insight) {
      return NextResponse.json({ error: "Empty AI response" }, { status: 502 });
    }
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "AI request failed" }, { status: 502 });
  }

  // Cache it (best-effort).
  const { error: saveErr } = await supabase.rpc("save_week_ai_insight", {
    p_week_start: weekStart,
    p_insight: insight,
    p_model: MODEL,
  });
  if (saveErr) console.error("cache save failed", saveErr);

  return NextResponse.json({ insight, model: MODEL, cached: false });
}
