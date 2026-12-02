// Định nghĩa các kiểu dữ liệu cốt lõi khớp với docs/DATA_MODEL.md

export type LearningStatus = 'planned' | 'in_progress' | 'completed' | 'verified';

export type EvidenceLevel = 0 | 1 | 2 | 3 | 4;

export interface Profile {
  id: string; // references auth.users
  display_name: string | null;
  timezone: string;
  created_at: string;
  updated_at: string;
}

export interface Roadmap {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  start_date: string | null;
  target_end_date: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Phase {
  id: string;
  user_id: string;
  roadmap_id: string;
  title: string;
  phase_order: number;
  description: string | null;
  start_month: number | null;
  end_month: number | null;
  status: LearningStatus;
  created_at: string;
  updated_at: string;
}

export interface Week {
  id: string;
  user_id: string;
  phase_id: string;
  week_number: number;
  title: string;
  objectives: string | null;
  deliverables: string | null;
  start_date: string | null;
  end_date: string | null;
  status: LearningStatus;
  created_at: string;
  updated_at: string;
}

export interface LearningItem {
  id: string;
  user_id: string;
  week_id: string;
  title: string;
  content_markdown: string | null;
  estimated_minutes: number;
  status: LearningStatus;
  created_at: string;
  updated_at: string;
}

export interface StudySession {
  id: string;
  user_id: string;
  learning_item_id: string | null;
  phase_id: string | null;
  week_id: string | null;
  title: string;
  studied_at: string;
  duration_minutes: number;
  what_learned: string | null;
  blockers: string | null;
  next_action: string | null;
  evidence_level: EvidenceLevel;
  created_at: string;
  updated_at: string;
}

export interface Lab {
  id: string;
  user_id: string;
  phase_id: string | null;
  week_id: string | null;
  title: string;
  objective: string | null;
  lab_date: string;
  environment: string | null;
  tools: string | null;
  prerequisites: string | null;
  steps: string | null;
  expected_result: string | null;
  actual_result: string | null;
  troubleshooting: string | null;
  lessons_learned: string | null;
  status: LearningStatus;
  evidence_level: EvidenceLevel;
  created_at: string;
  updated_at: string;
}

export interface Review {
  id: string;
  user_id: string;
  phase_id: string | null;
  week_id: string | null;
  title: string;
  reviewed_at: string;
  score: number | null;
  max_score: number | null;
  weak_areas: string | null;
  reflection: string | null;
  next_review_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Skill {
  id: string;
  user_id: string;
  name: string;
  category: string;
  description: string | null;
  current_level: EvidenceLevel;
  target_level: EvidenceLevel;
  assessment_note: string | null;
  last_assessed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Evidence {
  id: string;
  user_id: string;
  study_session_id: string | null;
  lab_id: string | null;
  review_id: string | null;
  skill_id: string | null;
  file_name: string;
  mime_type: string;
  file_size: number;
  storage_path: string;
  description: string | null;
  created_at: string;
}

export type LibraryDocumentType =
  | 'theory'
  | 'lab_guide'
  | 'reference'
  | 'diagram'
  | 'notes'
  | 'legacy_lesson';

export type LibraryFileFormat =
  | 'md'
  | 'html'
  | 'pdf'
  | 'json'
  | 'png'
  | 'jpeg'
  | 'webp'
  | 'svg'
  | 'txt';

export interface LearningLibraryDocument {
  id: string;
  user_id: string;
  phase_id: string | null;
  week_id: string | null;
  topic: string;
  title: string;
  description: string | null;
  document_type: LibraryDocumentType;
  file_format: LibraryFileFormat;
  storage_path: string | null;
  mime_type: string | null;
  file_size: number | null;
  content_text: string | null;
  version: string;
  is_legacy: boolean;
  legacy_source_key: string | null;
  created_at: string;
  updated_at: string;
}

export type QuizDifficulty = 'Easy' | 'Medium' | 'Hard';
export type QuizAnswerLetter = 'A' | 'B' | 'C' | 'D';
export type QuizSourceFormat = 'manual' | 'json' | 'xlsx' | 'placeholder';

export interface Quiz {
  id: string;
  user_id: string;
  phase_id: string | null;
  week_id: string | null;
  title: string;
  description: string | null;
  topic: string;
  question_count_target: number;
  source_format: QuizSourceFormat;
  has_source_questions: boolean;
  created_at: string;
  updated_at: string;
}

export interface QuizQuestion {
  id: string;
  user_id: string;
  quiz_id: string;
  question_number: number;
  question: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  topic: string;
  difficulty: QuizDifficulty;
  created_at: string;
  updated_at: string;
}

export interface QuizQuestionResult {
  question_id: string;
  question_number: number;
  question: string;
  topic: string;
  difficulty: QuizDifficulty;
  selected_answer: QuizAnswerLetter | null;
  correct_answer: QuizAnswerLetter;
  is_correct: boolean;
  explanation: string;
}

export interface QuizWeakTopicStat {
  topic: string;
  incorrect_count: number;
  total_count: number;
}

export interface QuizAttempt {
  id: string;
  user_id: string;
  quiz_id: string;
  score: number;
  total_questions: number;
  correct_count: number;
  started_at: string;
  submitted_at: string;
  answers: Record<string, QuizAnswerLetter>;
  question_results: QuizQuestionResult[];
  weak_topics: QuizWeakTopicStat[];
  created_at: string;
}
