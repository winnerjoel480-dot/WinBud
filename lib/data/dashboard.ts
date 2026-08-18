import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database.types";
import type { WeekDay } from "@/lib/types/domain";
import { DAY_LABELS, toDateStr, weekStart } from "@/lib/format";

type Client = SupabaseClient<Database>;

/** One round-trip for the Home screen. `today`/week are computed client-side
 *  so "today" and "this week" respect the student's local timezone. */
export async function getDashboard(supabase: Client, now: Date = new Date()) {
  const today = toDateStr(now);
  const ws = weekStart(now);

  const { data, error } = await supabase.rpc("get_dashboard", {
    p_today: today,
    p_week_start: toDateStr(ws),
  });
  if (error) throw error;

  const series: WeekDay[] = data.week_series.map((d) => {
    const date = new Date(`${d.date.slice(0, 10)}T00:00:00`);
    return {
      date: d.date,
      label: DAY_LABELS[date.getDay()],
      minutes: d.minutes,
      future: date > now,
    };
  });

  return { ...data, week_series: series };
}
