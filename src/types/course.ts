export interface DailyTask {
  id: string;
  label: string;
  done: boolean;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface CourseModule {
  id: string;
  courseId: string;
  ownerId: string;
  dayNumber: number;
  title: string;
  summary: string;
  startSeconds: number;
  endSeconds: number;
  durationMinutes: number;
  completed: boolean;
  tasks: DailyTask[];
  keyConcepts: string[];
  studyNotes: string;
  personalNotes: string;
  quizQuestions: QuizQuestion[];
  quizScore: number; // -1 if not attempted yet, 0..100 otherwise
  quizAttempts: number;
  updatedAt?: unknown;
}

export interface Course {
  id: string;
  ownerId: string;
  title: string;
  channelName: string;
  youtubeUrl: string;
  youtubeVideoId: string;
  category: string;
  thumbnailUrl: string;
  totalDurationMinutes: number;
  dailyPaceMinutes: number;
  totalDays: number;
  completedDays: number;
  totalTasks: number;
  completedTasks: number;
  quizAverage: number;
  quizzesTaken: number;
  status: 'active' | 'archived';
  videoSummary?: string;
  masterStudyNotes?: string;
  nextSteps?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudyLog {
  id: string;
  ownerId: string;
  date: string; // YYYY-MM-DD
  courseId: string;
  courseTitle: string;
  minutesStudied: number;
  tasksCompleted: number;
  createdAt?: unknown;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  dailyGoalMinutes: number;
  streakDays: number;
  lastStudyDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ParsedYouTubeResult {
  valid: boolean;
  videoId: string | null;
  playlistId: string | null;
  normalizedUrl: string | null;
  error?: string;
}

export interface CourseProgressStats {
  totalDays: number;
  completedDays: number;
  totalTasks: number;
  completedTasks: number;
  percentComplete: number;
  completedMinutes: number;
  totalMinutes: number;
  quizzesTaken: number;
  quizAverage: number;
}
