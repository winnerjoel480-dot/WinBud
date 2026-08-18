import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Sonnet is used here (not Haiku) — the extraction quality matters when
// input can be a messy paste from a Word doc, PDF, or scanned page.
const MODEL = process.env.ANTHROPIC_EXTRACT_MODEL || "claude-sonnet-5";
const MAX_INPUT_CHARS = 120_000;
const MAX_TOKENS = 8_000;

const SYSTEM_PROMPT = `You extract a medical school syllabus into structured JSON.

The user will paste raw syllabus text (from a PDF, Word doc, webpage, etc.). Return the structure exactly as it appears in the source.

Rules:
- Return ONLY a JSON object. No prose, no code fences, no commentary.
- Preserve exact topic titles from the source. Do not summarise or reword.
- Do NOT invent topics, lecturers, or course names that are not present.
- If a lecturer is not specified for a topic, set lecturer to null.
- Preserve source ordering for both courses and topics.
- Ignore purely administrative content (attendance rules, assessment rubrics, exam dates) — keep only teaching topics.

Return this exact shape:
{
  "semester_name": "string — the overall course-set name (e.g., 'MED400 Pathology & Pharmacology I')",
  "courses": [
    {
      "name": "string — subject name (e.g., 'Histopathology')",
      "topics": [
        {"title": "string — exact topic title from source", "lecturer": "string or null"}
      ]
    }
  ]
}`;

interface ExtractedTopic { title: string; lecturer: string | null }
interface ExtractedCourse { name: string; topics: ExtractedTopic[] }
interface ExtractedSyllabus { semester_name: string; courses: ExtractedCourse[] }
interface AnthropicContentBlock { type: string; text?: string }
interface AnthropicResponse { content?: AnthropicContentBlock[]; error?: { message?: string } }

function validate(obj: unknown): ExtractedSyllabus {
  if (!obj || typeof obj !== "object") throw new Error("extraction is not an object");
  const o = obj as Record<string, unknown>;
  if (typeof o.semester_name !== "string" || !o.semester_name.trim()) {
    throw new Error("semester_name missing");
  }
  if (!Array.isArray(o.courses) || o.courses.length === 0) {
    throw new Error("courses missing or empty");
  }
  const courses: ExtractedCourse[] = [];
  for (const c of o.courses as unknown[]) {
    if (!c || typeof c !== "object") continue;
    const co = c as Record<string, unknown>;
    if (typeof co.name !== "string" || !co.name.trim()) continue;
    const topics: ExtractedTopic[] = [];
    if (Array.isArray(co.topics)) {
      for (const t of co.topics as unknown[]) {
        if (!t || typeof t !== "object") continue;
        const to = t as Record<string, unknown>;
        if (typeof to.title !== "string" || !to.title.trim()) continue;
        topics.push({
          title: to.title.trim(),
          lecturer: typeof to.lecturer === "string" && to.lecturer.trim() ? to.lecturer.trim() : null,
        });
      }
    }
    if (topics.length > 0) courses.push({ name: co.name.trim(), topics });
  }
  if (courses.length === 0) throw new Error("no valid courses extracted");
  return { semester_name: o.semester_name.trim(), courses };
}

export async function POST(request: Request) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "AI extraction is not configured on this server." }, { status: 503 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  let body: { text?: string } = {};
  try { body = await request.json(); } catch { /* empty */ }
  const text = (body.text ?? "").trim();
  if (!text) return NextResponse.json({ error: "No syllabus text provided" }, { status: 400 });
  if (text.length > MAX_INPUT_CHARS) {
    return NextResponse.json(
      { error: `Text too long (${text.length} chars, max ${MAX_INPUT_CHARS}). Try importing one semester at a time.` },
      { status: 400 },
    );
  }

  let raw: string;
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
        messages: [{ role: "user", content: text }],
      }),
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      console.error("Anthropic API error", resp.status, errText);
      return NextResponse.json({ error: "AI extraction failed" }, { status: 502 });
    }
    const json = (await resp.json()) as AnthropicResponse;
    raw = (json.content ?? [])
      .filter((c) => c.type === "text" && c.text)
      .map((c) => c.text as string)
      .join("")
      .trim();
    if (!raw) return NextResponse.json({ error: "Empty AI response" }, { status: 502 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "AI extraction failed" }, { status: 502 });
  }

  // Strip any accidental ```json ... ``` fences the model may return.
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();

  let parsed: unknown;
  try { parsed = JSON.parse(cleaned); }
  catch {
    return NextResponse.json({ error: "AI returned invalid JSON — try again or check your text." }, { status: 502 });
  }

  try {
    const validated = validate(parsed);
    return NextResponse.json({ extracted: validated, model: MODEL });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Validation failed" }, { status: 422 });
  }
}
