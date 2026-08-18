import type { BudStage } from "@/lib/types/database.types";

export const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** 210 -> "3h 30m"; 0/undefined -> "0m". Never fabricates: callers decide
 *  whether to show this or an "unknown" empty state. */
export function minutesToHM(min: number | null | undefined): string {
  if (!min || min <= 0) return "0m";
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h ? `${h}h` : "", m ? `${m}m` : h ? "" : "0m"].filter(Boolean).join(" ");
}

/** Hours + minutes -> integer minutes (the storage unit). */
export function hmToMinutes(hours: number, minutes: number): number {
  return Math.max(0, Math.round(hours) * 60 + Math.round(minutes));
}

/** Sunday-based week start, matching the SQL week_start(). */
export function weekStart(d: Date): Date {
  const s = new Date(d);
  s.setHours(0, 0, 0, 0);
  s.setDate(s.getDate() - s.getDay());
  return s;
}

/** Local YYYY-MM-DD for a Postgres `date` column (no timezone drift). */
export function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function levelFromXp(xp: number): number {
  return 1 + Math.floor(xp / 300);
}

export const BUD_STAGE_LABEL: Record<BudStage, string> = {
  SEED: "Seed",
  SPROUT: "Sprout",
  YOUNG_BUD: "Young Bud",
  GROWING_BUD: "Growing Bud",
  FLOURISHING_BUD: "Flourishing Bud",
};
