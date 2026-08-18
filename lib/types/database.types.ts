/**
 * WinBud database types.
 *
 * Hand-written to match 01_schema.sql / 03_rpc.sql. Once the project is linked
 * you can regenerate this file from the live database instead:
 *
 *   supabase gen types typescript --linked > lib/types/database.types.ts
 *
 * Only the tables, views and functions the app reads or writes are modelled.
 */

export type TopicStatus = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";
export type BudStage =
  | "SEED" | "SPROUT" | "YOUNG_BUD" | "GROWING_BUD" | "FLOURISHING_BUD";
export type ThemePref = "SYSTEM" | "LIGHT" | "DARK";
export type MotionPref = "NORMAL" | "REDUCED";
export type BatteryPref = "NORMAL" | "SAVER";

/** Shape returned by record_/update_ study-session RPCs. */
export interface MutationResult {
  session_id: string;
  xp_gained: number;
  balance: number;
  unlocked?: string[];
  duplicate?: boolean;
}

export interface NextActionRow {
  kind: "FIRST_STEP" | "CONTINUE" | "REVIEW" | "START_COURSE" | "HIT_TARGET";
  priority: number;
  title: string;
  subtitle: string;
  topic_id: string | null;
  course_id: string | null;
  icon_hint: "start" | "continue" | "review" | "course" | "target";
}

export interface WeekReviewResult {
  week_start: string;
  total_minutes: number;
  study_days: number;
  topics_completed: number;
  syllabus_pct: number;
  prev_total_minutes: number;
  prev_study_days: number;
  series: { date: string; minutes: number }[];
  strongest_day: string | null;
  weakest_day: string | null;
  has_data: boolean;
  saved: {
    strongest_day: string | null;
    weakest_day: string | null;
    strongest_reasons: string[];
    strongest_reason_other: string | null;
    weakest_reasons: string[];
    weakest_reason_other: string | null;
    could_have_helped: string[];
    could_have_helped_other: string | null;
  } | null;
  ai_insight: string | null;
}
export interface DeleteResult {
  xp_reversed: number;
  balance: number;
}
export interface TopicStatusResult {
  xp_gained: number;
  balance: number;
  unlocked: string[];
  milestone: number; // 0, or the % threshold just crossed (Golden Buzzer)
}
export interface DashboardResult {
  today_minutes: number;
  week_minutes: number;
  study_days: number;
  semester: { completed: number; total: number; pct: number };
  next_topic: {
    id: string; title: string; status: TopicStatus;
    course: string; section: string | null;
  } | null;
  week_series: { date: string; minutes: number }[];
  recent: {
    id: string; date: string; minutes: number;
    course: string | null; topic: string | null;
  }[];
  xp: number;
  level: number;
  bud_stage: BudStage;
}

type Timestamps = { created_at: string; updated_at: string };

export interface Database {
  public: {
    Tables: {
      semesters: {
        Row: { id: string; user_id: string; name: string; exam_date: string | null;
               is_active: boolean } & Timestamps;
        Insert: { user_id: string; name: string; exam_date?: string | null; is_active?: boolean };
        Update: { name?: string; exam_date?: string | null; is_active?: boolean };
        Relationships: [];
      };
      courses: {
        Row: { id: string; user_id: string; semester_id: string; name: string;
               position: number } & Timestamps;
        Insert: { user_id: string; semester_id: string; name: string; position?: number };
        Update: { name?: string; position?: number };
        Relationships: [];
      };
      course_sections: {
        Row: { id: string; user_id: string; course_id: string; name: string;
               position: number } & Timestamps;
        Insert: { user_id: string; course_id: string; name: string; position?: number };
        Update: { name?: string; position?: number };
        Relationships: [];
      };
      topics: {
        Row: { id: string; user_id: string; semester_id: string; course_id: string;
               section_id: string | null; title: string; lecturer: string | null;
               position: number; status: TopicStatus; completed_at: string | null } & Timestamps;
        Insert: { user_id: string; semester_id: string; course_id: string;
                  section_id?: string | null; title: string; lecturer?: string | null;
                  position?: number; status?: TopicStatus };
        Update: { status?: TopicStatus; completed_at?: string | null; position?: number };
        Relationships: [];
      };
      study_sessions: {
        Row: { id: string; user_id: string; semester_id: string; course_id: string | null;
               section_id: string | null; topic_id: string | null; date: string;
               duration_minutes: number; notes: string | null } & Timestamps;
        Insert: { user_id: string; semester_id: string; course_id?: string | null;
                  section_id?: string | null; topic_id?: string | null; date?: string;
                  duration_minutes: number; notes?: string | null };
        Update: { course_id?: string | null; topic_id?: string | null; date?: string;
                  duration_minutes?: number; notes?: string | null };
        Relationships: [];
      };
      study_activities: {
        Row: { id: string; label: string; position: number };
        Insert: { id: string; label: string; position?: number };
        Update: { label?: string; position?: number };
        Relationships: [];
      };
      study_session_activities: {
        Row: { session_id: string; activity_id: string; user_id: string };
        Insert: { session_id: string; activity_id: string; user_id: string };
        Update: never;
        Relationships: [];
      };
      user_settings: {
        Row: { user_id: string; theme: ThemePref; motion: MotionPref; battery: BatteryPref;
               daily_minimum_minutes: number; daily_target_minutes: number;
               untouched_topic_days: number; notif_fixed_time_enabled: boolean;
               notif_fixed_time: string | null; notif_missing_data_enabled: boolean;
               notif_weekly_review_enabled: boolean; notif_below_target_enabled: boolean;
               notif_goal_achieved_enabled: boolean; notif_untouched_topic_enabled: boolean }
             & Timestamps;
        Insert: { user_id: string };
        Update: Partial<{
          theme: ThemePref; motion: MotionPref; battery: BatteryPref;
          daily_minimum_minutes: number; daily_target_minutes: number;
          untouched_topic_days: number; notif_fixed_time_enabled: boolean;
          notif_fixed_time: string | null; notif_missing_data_enabled: boolean;
          notif_weekly_review_enabled: boolean; notif_below_target_enabled: boolean;
          notif_goal_achieved_enabled: boolean; notif_untouched_topic_enabled: boolean;
        }>;
        Relationships: [];
      };
      bud: {
        Row: { user_id: string; stage: BudStage; last_reaction: string | null } & Timestamps;
        Insert: { user_id: string; stage?: BudStage };
        Update: { stage?: BudStage; last_reaction?: string | null };
        Relationships: [];
      };
      achievements: {
        Row: { id: string; name: string; description: string; category: string;
               xp_reward: number; position: number };
        Insert: { id: string; name: string; description: string; category?: string;
                  xp_reward?: number; position?: number };
        Update: never;
        Relationships: [];
      };
      user_achievements: {
        Row: { user_id: string; achievement_id: string; unlocked_at: string };
        Insert: { user_id: string; achievement_id: string };
        Update: never;
        Relationships: [];
      };
      xp_transactions: {
        Row: { id: string; user_id: string; amount: number; reason: string;
               session_id: string | null; topic_id: string | null;
               achievement_id: string | null; note: string | null; created_at: string };
        Insert: { user_id: string; amount: number; reason: string; note?: string | null };
        Update: never;
        Relationships: [];
      };
      week_ai_insights: {
        Row: { user_id: string; week_start: string; insight: string; model: string | null; created_at: string };
        Insert: { user_id: string; week_start: string; insight: string; model?: string | null };
        Update: { insight?: string; model?: string | null };
        Relationships: [];
      };
    };
    Views: {
      topic_activity_stats: {
        Row: { topic_id: string; user_id: string; course_id: string;
               session_count: number; total_minutes: number;
               last_studied_on: string | null; days_untouched: number | null };
        Relationships: [];
      };
    };
    Functions: {
      record_study_session: {
        Args: {
          p_course_id: string | null; p_section_id: string | null; p_topic_id: string | null;
          p_date: string | null; p_duration_minutes: number; p_notes: string | null;
          p_activities: string[]; p_client_id?: string | null;
        };
        Returns: MutationResult;
      };
      get_week_review: {
        Args: { p_week_start: string };
        Returns: WeekReviewResult;
      };
      get_next_actions: {
        Args: { p_today?: string; p_max?: number };
        Returns: NextActionRow[];
      };
      save_week_review: {
        Args: {
          p_week_start: string; p_strongest_day: string | null; p_weakest_day: string | null;
          p_strongest_reasons: string[]; p_strongest_other: string | null;
          p_weakest_reasons: string[]; p_weakest_other: string | null;
          p_helped: string[]; p_helped_other: string | null;
        };
        Returns: { id: string };
      };
      save_week_ai_insight: {
        Args: { p_week_start: string; p_insight: string; p_model?: string | null };
        Returns: { week_start: string; saved: boolean };
      };
      import_user_syllabus: {
        Args: { p_semester_name: string; p_courses: unknown };
        Returns: { semester_id: string; semester_name: string; courses_created: number; topics_created: number };
      };
      update_study_session: {
        Args: {
          p_session_id: string; p_course_id: string | null; p_section_id: string | null;
          p_topic_id: string | null; p_date: string | null; p_duration_minutes: number;
          p_notes: string | null; p_activities: string[];
        };
        Returns: MutationResult;
      };
      delete_study_session: { Args: { p_session_id: string }; Returns: DeleteResult };
      set_topic_status: {
        Args: { p_topic_id: string; p_status: TopicStatus };
        Returns: TopicStatusResult;
      };
      get_dashboard: {
        Args: { p_today: string; p_week_start: string };
        Returns: DashboardResult;
      };
    };
    Enums: {
      topic_status: TopicStatus;
      bud_stage: BudStage;
      theme_pref: ThemePref;
      motion_pref: MotionPref;
      battery_pref: BatteryPref;
    };
    CompositeTypes: Record<string, never>;
  };
}
