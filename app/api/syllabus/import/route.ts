import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ImportTopic { title: string; lecturer?: string | null }
interface ImportCourse { name: string; topics: ImportTopic[] }
interface ImportBody { semester_name?: string; courses?: ImportCourse[]; mode?: "replace" | "append" }

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  let body: ImportBody = {};
  try { body = (await request.json()) as ImportBody; } catch { /* empty */ }

  const mode = body.mode === "append" ? "append" : "replace";
  const courses = Array.isArray(body.courses) ? body.courses : [];
  if (courses.length === 0) return NextResponse.json({ error: "at least one course is required" }, { status: 400 });

  if (mode === "append") {
    // Merge into the active semester — no new semester, existing study kept.
    // Cast because append_user_syllabus was added after the generated DB types.
    const { data, error } = await (supabase.rpc as unknown as (
      fn: string, args: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message?: string } | null }>)("append_user_syllabus", {
      p_courses: courses,
    });
    if (error) {
      console.error("append_user_syllabus", error);
      return NextResponse.json({ error: error.message ?? "Add failed" }, { status: 400 });
    }
    return NextResponse.json({ result: data, mode });
  }

  // Replace mode — creates a fresh active semester (old one archived).
  const name = (body.semester_name ?? "").trim();
  if (!name) return NextResponse.json({ error: "semester_name is required" }, { status: 400 });

  const { data, error } = await supabase.rpc("import_user_syllabus", {
    p_semester_name: name,
    p_courses: courses as unknown as never,
  });

  if (error) {
    console.error("import_user_syllabus", error);
    return NextResponse.json({ error: error.message ?? "Import failed" }, { status: 400 });
  }

  return NextResponse.json({ result: data, mode });
}
