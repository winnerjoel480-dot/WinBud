import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ImportTopic { title: string; lecturer?: string | null }
interface ImportCourse { name: string; topics: ImportTopic[] }
interface ImportBody { semester_name?: string; courses?: ImportCourse[] }

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  let body: ImportBody = {};
  try { body = (await request.json()) as ImportBody; } catch { /* empty */ }

  const name = (body.semester_name ?? "").trim();
  const courses = Array.isArray(body.courses) ? body.courses : [];
  if (!name) return NextResponse.json({ error: "semester_name is required" }, { status: 400 });
  if (courses.length === 0) return NextResponse.json({ error: "at least one course is required" }, { status: 400 });

  // Pass through to the SQL RPC — all validation and writing lives there
  // so RLS + accuracy constraints stay authoritative.
  const { data, error } = await supabase.rpc("import_user_syllabus", {
    p_semester_name: name,
    p_courses: courses as unknown as never,
  });

  if (error) {
    console.error("import_user_syllabus", error);
    return NextResponse.json({ error: error.message ?? "Import failed" }, { status: 400 });
  }

  return NextResponse.json({ result: data });
}
