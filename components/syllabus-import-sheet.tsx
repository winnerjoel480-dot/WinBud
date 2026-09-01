"use client";

import React, { useMemo, useState } from "react";
import { X, Loader2, Sparkles, ChevronRight, ChevronDown, Check, AlertTriangle, Upload } from "lucide-react";

interface Theme {
  bg: string; surface: string; surface2: string; border: string;
  text: string; muted: string; primary: string; secondary: string;
  growth: string; success: string; warning: string; celebration: string;
}

interface ExtractedTopic { title: string; lecturer: string | null }
interface ExtractedCourse { name: string; topics: ExtractedTopic[] }
interface Extracted { semester_name: string; courses: ExtractedCourse[] }

type Phase = "paste" | "extracting" | "preview" | "importing" | "done" | "error";

export default function SyllabusImportSheet({
  t, onClose, onImported,
}: {
  t: Theme;
  onClose: () => void;
  onImported: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("paste");
  const [text, setText] = useState("");
  const [extracted, setExtracted] = useState<Extracted | null>(null);
  const [name, setName] = useState("");
  const [mode, setMode] = useState<"append" | "replace">("append");
  const [openCourses, setOpenCourses] = useState<Record<number, boolean>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<{ courses_created?: number; topics_created?: number; courses_matched?: number; topics_skipped?: number } | null>(null);

  const totals = useMemo(() => {
    if (!extracted) return { courses: 0, topics: 0 };
    return {
      courses: extracted.courses.length,
      topics: extracted.courses.reduce((s, c) => s + c.topics.length, 0),
    };
  }, [extracted]);

  async function extract(payload?: { pdf?: string; fileName?: string }) {
    setPhase("extracting");
    setErrorMsg(null);
    try {
      const resp = await fetch("/api/syllabus/extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload?.pdf ? { pdf: payload.pdf } : { text }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setErrorMsg(json.error || "Couldn't extract the syllabus.");
        setPhase("error");
        return;
      }
      const ex = json.extracted as Extracted;
      setExtracted(ex);
      setName(ex.semester_name);
      setPhase("preview");
    } catch {
      setErrorMsg("Couldn't reach the extraction service.");
      setPhase("error");
    }
  }

  async function onPickPdf(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file
    if (!file) return;
    if (file.type !== "application/pdf") {
      setErrorMsg("Please choose a PDF file.");
      setPhase("error");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setErrorMsg("That PDF is larger than 3MB. Try compressing it, or paste the text instead.");
      setPhase("error");
      return;
    }
    setPhase("extracting");
    try {
      const b64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const res = String(reader.result);
          const comma = res.indexOf(",");
          resolve(comma >= 0 ? res.slice(comma + 1) : res);
        };
        reader.onerror = () => reject(new Error("read failed"));
        reader.readAsDataURL(file);
      });
      await extract({ pdf: b64, fileName: file.name });
    } catch {
      setErrorMsg("Couldn't read that PDF. Please try again.");
      setPhase("error");
    }
  }

  async function commit() {
    if (!extracted) return;
    setPhase("importing");
    setErrorMsg(null);
    try {
      const resp = await fetch("/api/syllabus/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mode,
          semester_name: mode === "replace" ? name.trim() : undefined,
          courses: extracted.courses,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setErrorMsg(json.error || "Couldn't import the syllabus.");
        setPhase("error");
        return;
      }
      setResult(json.result);
      setPhase("done");
      // give the user a beat to see success, then let the app refresh
      setTimeout(() => onImported(), 1200);
    } catch {
      setErrorMsg("Couldn't reach the import service.");
      setPhase("error");
    }
  }

  const card: React.CSSProperties = { background: t.surface, border: `1px solid ${t.border}`, borderRadius: 14, padding: 14 };
  const btnPrimary: React.CSSProperties = {
    display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
    padding: "12px 16px", borderRadius: 12, border: "none", cursor: "pointer",
    background: t.primary, color: "#fff", fontWeight: 700, fontSize: 14, width: "100%",
  };
  const btnGhost: React.CSSProperties = { ...btnPrimary, background: t.surface2, color: t.text, border: `1px solid ${t.border}` };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 96, background: "rgba(0,0,0,.6)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: t.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTop: `1px solid ${t.border}`, width: "min(480px,100%)", maxHeight: "94vh", overflowY: "auto", padding: 20, color: t.text, fontFamily: "'Plus Jakarta Sans','Inter',sans-serif" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
          <h2 style={{ fontSize: 20, fontWeight: 800 }}>Import a syllabus</h2>
          <button aria-label="Close" onClick={onClose} className="wb-tap" style={{ background: t.surface2, border: `1px solid ${t.border}`, color: t.text, borderRadius: 10, padding: 8, cursor: "pointer" }}><X size={18} /></button>
        </div>
        <p style={{ color: t.muted, fontSize: 13, marginBottom: 16 }}>
          {phase === "paste" && "Upload your syllabus or posting schedule as a PDF, or paste the text. Claude extracts the structure and you preview before anything changes."}
          {phase === "extracting" && "Reading through your syllabus…"}
          {phase === "preview" && "Here's what Claude extracted. Choose whether to add these to your current syllabus or start fresh."}
          {phase === "importing" && "Setting up your new syllabus…"}
          {phase === "done" && "All set. Refreshing your syllabus…"}
          {phase === "error" && "Something didn't go through."}
        </p>

        {phase === "paste" && (
          <>
            {/* Primary: upload PDF */}
            <label className="wb-tap" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8,
              padding: "26px 16px", borderRadius: 14, border: `2px dashed ${t.primary}66`, background: `${t.primary}0d`,
              cursor: "pointer", marginBottom: 14, textAlign: "center" }}>
              <div style={{ width: 46, height: 46, borderRadius: 12, background: `${t.primary}22`, display: "grid", placeItems: "center" }}>
                <Upload size={22} style={{ color: t.primary }} />
              </div>
              <div style={{ fontWeight: 800, fontSize: 15 }}>Upload a PDF</div>
              <div style={{ fontSize: 12, color: t.muted, lineHeight: 1.4 }}>
                Attach your posting or lecture schedule.<br />Claude reads it directly — scans work too. (max 3MB)
              </div>
              <input type="file" accept="application/pdf" onChange={onPickPdf} style={{ display: "none" }} />
            </label>

            {/* Divider */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "4px 0 14px" }}>
              <div style={{ flex: 1, height: 1, background: t.border }} />
              <span style={{ fontSize: 11, color: t.muted, fontWeight: 700 }}>OR PASTE TEXT</span>
              <div style={{ flex: 1, height: 1, background: t.border }} />
            </div>

            <textarea
              value={text} onChange={(e) => setText(e.target.value)} rows={7}
              placeholder="Paste your full syllabus text here…"
              style={{ width: "100%", padding: 12, borderRadius: 12, background: t.surface2, color: t.text,
                border: `1px solid ${t.border}`, fontSize: 13, fontFamily: "inherit", resize: "vertical", marginBottom: 8 }}
            />
            <div style={{ fontSize: 12, color: t.muted, marginBottom: 12 }}>
              {text.length.toLocaleString()} characters {text.length > 120_000 ? " · too long, try one semester at a time" : ""}
            </div>
            <button className="wb-tap" onClick={() => extract()} disabled={!text.trim() || text.length > 120_000} style={text.trim() ? btnPrimary : btnGhost}>
              <Sparkles size={16} /> Extract from text
            </button>
          </>
        )}

        {phase === "extracting" && (
          <div style={{ textAlign: "center", padding: 30 }}>
            <Loader2 size={30} style={{ animation: "wbSpin 1s linear infinite", color: t.primary }} />
            <div style={{ marginTop: 12, color: t.muted, fontSize: 13 }}>Reading your syllabus…</div>
          </div>
        )}

        {phase === "preview" && extracted && (
          <>
            {/* Mode chooser */}
            <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
              <button className="wb-tap" onClick={() => setMode("append")}
                style={{ flex: 1, padding: "12px 10px", borderRadius: 12, cursor: "pointer", textAlign: "left",
                  background: mode === "append" ? `${t.primary}18` : t.surface2,
                  border: `1.5px solid ${mode === "append" ? t.primary : t.border}`, color: t.text }}>
                <div style={{ fontWeight: 800, fontSize: 13, color: mode === "append" ? t.primary : t.text }}>Add to current</div>
                <div style={{ fontSize: 11, color: t.muted, marginTop: 2 }}>Keep everything, merge these in</div>
              </button>
              <button className="wb-tap" onClick={() => setMode("replace")}
                style={{ flex: 1, padding: "12px 10px", borderRadius: 12, cursor: "pointer", textAlign: "left",
                  background: mode === "replace" ? `${t.warning}18` : t.surface2,
                  border: `1.5px solid ${mode === "replace" ? t.warning : t.border}`, color: t.text }}>
                <div style={{ fontWeight: 800, fontSize: 13, color: mode === "replace" ? t.warning : t.text }}>Replace</div>
                <div style={{ fontSize: 11, color: t.muted, marginTop: 2 }}>Start a fresh semester</div>
              </button>
            </div>

            <div style={{ ...card, marginBottom: 12 }}>
              {mode === "replace" && (
                <>
                  <div style={{ fontSize: 11, fontWeight: 700, color: t.muted, letterSpacing: 0.3, marginBottom: 6 }}>NEW SEMESTER NAME</div>
                  <input value={name} onChange={(e) => setName(e.target.value)} style={{ width: "100%", padding: 10, borderRadius: 10, background: t.surface2, color: t.text, border: `1px solid ${t.border}`, fontSize: 14, fontFamily: "inherit", fontWeight: 700 }} />
                </>
              )}
              {mode === "append" && (
                <div style={{ fontSize: 13, color: t.text, lineHeight: 1.5 }}>
                  These will be <b>added to your active semester</b>. Courses that already exist (matched by name, e.g. <b>MED 401</b>) get the new topics appended; duplicate topics are skipped automatically.
                </div>
              )}
              <div style={{ display: "flex", gap: 16, marginTop: 12, fontSize: 13 }}>
                <div><span style={{ color: t.primary, fontWeight: 800 }}>{totals.courses}</span> <span style={{ color: t.muted }}>courses</span></div>
                <div><span style={{ color: t.growth, fontWeight: 800 }}>{totals.topics}</span> <span style={{ color: t.muted }}>topics</span></div>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
              {extracted.courses.map((c, ci) => (
                <div key={ci} style={{ ...card, padding: 12 }}>
                  <button className="wb-tap" onClick={() => setOpenCourses((s) => ({ ...s, [ci]: !s[ci] }))}
                    style={{ display: "flex", alignItems: "center", gap: 8, background: "transparent", border: "none", cursor: "pointer", color: t.text, width: "100%", textAlign: "left", padding: 0 }}>
                    {openCourses[ci] ? <ChevronDown size={16} style={{ color: t.muted }} /> : <ChevronRight size={16} style={{ color: t.muted }} />}
                    <span style={{ fontWeight: 700, fontSize: 14, flex: 1 }}>{c.name}</span>
                    <span style={{ color: t.muted, fontSize: 12 }}>{c.topics.length}</span>
                  </button>
                  {openCourses[ci] && (
                    <ol style={{ marginTop: 10, paddingLeft: 22, display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: t.text }}>
                      {c.topics.map((tp, ti) => (
                        <li key={ti} style={{ lineHeight: 1.4 }}>
                          {tp.title}
                          {tp.lecturer && <span style={{ color: t.muted }}> · {tp.lecturer}</span>}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              ))}
            </div>

            {mode === "replace" && (
              <div style={{ background: `${t.warning}14`, border: `1px solid ${t.warning}44`, borderRadius: 12, padding: 12, marginBottom: 12, display: "flex", gap: 10, alignItems: "flex-start" }}>
                <AlertTriangle size={16} style={{ color: t.warning, flexShrink: 0, marginTop: 2 }} />
                <div style={{ fontSize: 12, color: t.text, lineHeight: 1.5 }}>
                  This starts a new active semester. Your current one is archived with all past study intact — nothing is deleted — but its courses won&apos;t show alongside these.
                </div>
              </div>
            )}

            <button className="wb-tap" onClick={commit} disabled={mode === "replace" && !name.trim()} style={{ ...btnPrimary, marginBottom: 8 }}>
              <Check size={16} /> {mode === "append" ? "Add to my syllabus" : "Import as new semester"}
            </button>
            <button className="wb-tap" onClick={() => setPhase("paste")} style={btnGhost}>Back to paste</button>
          </>
        )}

        {phase === "importing" && (
          <div style={{ textAlign: "center", padding: 30 }}>
            <Loader2 size={30} style={{ animation: "wbSpin 1s linear infinite", color: t.growth }} />
          </div>
        )}

        {phase === "done" && result && (
          <div style={{ ...card, textAlign: "center", padding: 24 }}>
            <div style={{ background: `${t.success}22`, color: t.success, width: 56, height: 56, borderRadius: "50%", display: "grid", placeItems: "center", margin: "0 auto 12px" }}>
              <Check size={28} />
            </div>
            <div style={{ fontWeight: 800, fontSize: 16 }}>{mode === "append" ? "Added to your syllabus" : "Syllabus imported"}</div>
            <div style={{ color: t.muted, fontSize: 13, marginTop: 4 }}>
              {mode === "append" ? (
                <>
                  {(result.topics_created ?? 0)} new topic{(result.topics_created ?? 0) === 1 ? "" : "s"}
                  {(result.courses_created ?? 0) > 0 && <> · {result.courses_created} new course{result.courses_created === 1 ? "" : "s"}</>}
                  {(result.courses_matched ?? 0) > 0 && <> · {result.courses_matched} updated</>}
                  {(result.topics_skipped ?? 0) > 0 && <><br />{result.topics_skipped} duplicate{result.topics_skipped === 1 ? "" : "s"} skipped</>}
                </>
              ) : (
                <>{result.courses_created} courses · {result.topics_created} topics</>
              )}
            </div>
          </div>
        )}

        {phase === "error" && (
          <>
            <div style={{ ...card, borderColor: t.warning, background: `${t.warning}0f`, marginBottom: 12 }}>
              <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                <AlertTriangle size={18} style={{ color: t.warning, flexShrink: 0, marginTop: 2 }} />
                <div style={{ fontSize: 13, lineHeight: 1.5 }}>{errorMsg}</div>
              </div>
            </div>
            <button className="wb-tap" onClick={() => setPhase("paste")} style={btnPrimary}>Try again</button>
          </>
        )}
      </div>
    </div>
  );
}
