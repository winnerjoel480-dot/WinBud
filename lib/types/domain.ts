import type { TopicStatus } from "@/lib/types/database.types";

export interface Topic {
  id: string;
  title: string;
  lecturer: string | null;
  courseId: string;
  sectionId: string | null;
  sectionName: string | null;
  position: number;
  status: TopicStatus;
}

export interface Course {
  id: string;
  name: string;
  position: number;
  topics: Topic[];
  sections: { id: string; name: string; position: number }[];
  completed: number;
  total: number;
  pct: number;
}

export interface Syllabus {
  semesterId: string | null;
  courses: Course[];
  totalTopics: number;
  completedTopics: number;
  pct: number;
}

export interface RecordSessionInput {
  courseId?: string | null;
  sectionId?: string | null;
  topicId?: string | null;
  date?: Date;               // defaults to today
  durationMinutes: number;   // required (Quick Study Entry: this is the only must)
  notes?: string;
  activities?: string[];     // study_activities ids, e.g. ["slides","videos"]
}

export interface WeekDay {
  date: string;
  label: string;
  minutes: number;
  future: boolean;
}
