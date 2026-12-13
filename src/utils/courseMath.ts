import type {
  Course,
  CourseModule,
  CourseProgressStats,
  ParsedYouTubeResult,
  QuizQuestion,
  StudyLog,
} from '../types/course.ts';

export const MAX_VIDEO_HOURS = 700;
export const MAX_VIDEO_MINUTES = MAX_VIDEO_HOURS * 60; // 42,000 min
export const MAX_COURSE_DAYS = 700;

export function sanitizeText(value: string, maxLength: number): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

export function sanitizeId(value: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || 'item_1';
}

export function safeExternalHttpsUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function safeYouTubeThumbnailUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'i.ytimg.com' ||
      host.endsWith('.ytimg.com') ||
      host === 'yt3.ggpht.com' ||
      host.endsWith('.ggpht.com')
    ) {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}


export function parseYouTubeUrl(rawUrl: string): ParsedYouTubeResult {
  let trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      valid: false,
      videoId: null,
      playlistId: null,
      normalizedUrl: null,
      error: 'Paste a YouTube video or playlist link to get started.',
    };
  }

  // Extract a YouTube URL if the student pasted share text along with the link
  const embeddedMatch = trimmed.match(
    /https?:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)\/[^\s<>"')]+/i
  );
  if (embeddedMatch && embeddedMatch[0]) {
    trimmed = embeddedMatch[0].replace(/[.,;!?]+$/, '');
  }

  let parsed: URL;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsed = new URL(withProtocol);
  } catch {
    return {
      valid: false,
      videoId: null,
      playlistId: null,
      normalizedUrl: null,
      error: 'That does not look like a valid URL. Try a link from youtube.com or youtu.be.',
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  if (host !== 'youtube.com' && host !== 'youtu.be' && host !== 'youtube-nocookie.com') {
    return {
      valid: false,
      videoId: null,
      playlistId: null,
      normalizedUrl: null,
      error: 'Please enter a YouTube link (youtube.com or youtu.be).',
    };
  }

  let videoId: string | null = null;
  const playlistId = parsed.searchParams.get('list');

  if (host === 'youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0];
    if (seg && /^[a-zA-Z0-9_-]{6,20}$/.test(seg)) {
      videoId = seg;
    }
  } else {
    const vParam = parsed.searchParams.get('v');
    if (vParam && /^[a-zA-Z0-9_-]{6,20}$/.test(vParam)) {
      videoId = vParam;
    } else {
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && ['embed', 'shorts', 'live', 'v'].includes(parts[0])) {
        if (/^[a-zA-Z0-9_-]{6,20}$/.test(parts[1])) {
          videoId = parts[1];
        }
      }
    }
  }

  if (!videoId && !playlistId) {
    return {
      valid: false,
      videoId: null,
      playlistId: null,
      normalizedUrl: null,
      error: 'Could not find a YouTube video ID in that link.',
    };
  }

  const normalizedUrl = videoId
    ? `https://www.youtube.com/watch?v=${videoId}`
    : `https://www.youtube.com/playlist?list=${playlistId}`;

  return {
    valid: true,
    videoId,
    playlistId,
    normalizedUrl,
  };
}

export function formatSecondsToTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function formatMinutesToDuration(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export interface DayTimeSlice {
  dayNumber: number;
  startSeconds: number;
  endSeconds: number;
  durationMinutes: number;
}

export function buildDayTimeSlices(
  totalDurationMinutes: number,
  dailyPaceMinutes: number,
  maxDays = MAX_COURSE_DAYS
): DayTimeSlice[] {
  const safeTotalMins = Math.max(10, Math.round(totalDurationMinutes));
  const safePace = Math.max(15, Math.min(360, Math.round(dailyPaceMinutes)));
  const rawDays = Math.ceil(safeTotalMins / safePace);
  const totalDays = Math.max(1, Math.min(maxDays, rawDays));
  const totalSeconds = safeTotalMins * 60;
  const baseSecondsPerDay = Math.floor(totalSeconds / totalDays);

  const slices: DayTimeSlice[] = [];
  let cursor = 0;

  for (let i = 1; i <= totalDays; i++) {
    const isLast = i === totalDays;
    const endSeconds = isLast ? totalSeconds : Math.min(totalSeconds, cursor + baseSecondsPerDay);
    const durationMinutes = Math.max(5, Math.round((endSeconds - cursor) / 60));
    slices.push({
      dayNumber: i,
      startSeconds: cursor,
      endSeconds,
      durationMinutes,
    });
    cursor = endSeconds;
  }

  return slices;
}

export function computeCourseProgress(modules: CourseModule[]): CourseProgressStats {
  const totalDays = modules.length;
  let completedDays = 0;
  let totalTasks = 0;
  let completedTasks = 0;
  let completedMinutes = 0;
  let totalMinutes = 0;
  let quizSum = 0;
  let quizzesTaken = 0;

  for (const mod of modules) {
    totalMinutes += mod.durationMinutes;
    if (mod.completed) {
      completedDays += 1;
      completedMinutes += mod.durationMinutes;
    }
    for (const task of mod.tasks) {
      totalTasks += 1;
      if (task.done) {
        completedTasks += 1;
      }
    }
    if (mod.quizScore >= 0) {
      quizzesTaken += 1;
      quizSum += mod.quizScore;
    }
  }

  // Weight progress cleanly by completed modules + partial task progress
  const moduleWeight = totalDays > 0 ? completedDays / totalDays : 0;
  const taskWeight = totalTasks > 0 ? completedTasks / totalTasks : 0;
  const percentComplete =
    totalDays === 0
      ? 0
      : Math.min(100, Math.round((moduleWeight * 0.6 + taskWeight * 0.4) * 100));

  const quizAverage = quizzesTaken > 0 ? Math.round(quizSum / quizzesTaken) : 0;

  return {
    totalDays,
    completedDays,
    totalTasks,
    completedTasks,
    percentComplete,
    completedMinutes,
    totalMinutes,
    quizzesTaken,
    quizAverage,
  };
}

export function scoreQuizAttempt(
  questions: QuizQuestion[],
  selectedAnswers: Record<string, number>
): { scorePercent: number; correctCount: number; totalCount: number; passed: boolean } {
  const totalCount = questions.length;
  if (totalCount === 0) {
    return { scorePercent: 100, correctCount: 0, totalCount: 0, passed: true };
  }
  let correctCount = 0;
  for (const q of questions) {
    if (selectedAnswers[q.id] === q.correctIndex) {
      correctCount += 1;
    }
  }
  const scorePercent = Math.round((correctCount / totalCount) * 100);
  return {
    scorePercent,
    correctCount,
    totalCount,
    passed: scorePercent >= 70,
  };
}

export function getLocalDateIso(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const PLAYBACK_SPEED_OPTIONS = [1, 1.25, 1.5, 2] as const;

export function normalizePlaybackSpeed(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 1;
  if (num >= 1.85) return 2;
  if (num >= 1.38) return 1.5;
  if (num >= 1.12) return 1.25;
  return 1;
}

export function computeEffectiveVideoPaceMinutes(
  dailyStudyMinutes: number,
  playbackSpeed: number
): number {
  const safeStudy = Math.max(15, Math.min(240, Math.round(dailyStudyMinutes || 60)));
  const speed = normalizePlaybackSpeed(playbackSpeed);
  return Math.max(15, Math.min(360, Math.round(safeStudy * speed)));
}

export function getWeeklyShieldStatus(
  shieldedDates: string[],
  todayIso: string,
  maxPerWeek = 2
): {
  usedLast7Days: number;
  remainingThisWeek: number;
  maxPerWeek: number;
  isTodayShielded: boolean;
  isYesterdayShielded: boolean;
} {
  const unique = Array.from(new Set(shieldedDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))));
  const windowDates = new Set<string>();
  for (let i = 0; i < 7; i++) {
    windowDates.add(shiftIsoDate(todayIso, -i));
  }
  const usedLast7Days = unique.filter((d) => windowDates.has(d)).length;
  const yesterdayIso = shiftIsoDate(todayIso, -1);
  return {
    usedLast7Days,
    remainingThisWeek: Math.max(0, maxPerWeek - usedLast7Days),
    maxPerWeek,
    isTodayShielded: unique.includes(todayIso),
    isYesterdayShielded: unique.includes(yesterdayIso),
  };
}

export function computeStudyStreak(
  logs: StudyLog[],
  todayIso: string,
  shieldedDates: string[] = []
): {
  streakDays: number;
  todayMinutes: number;
  totalMinutesLast14Days: number;
  dailySeries: { date: string; minutes: number; shielded?: boolean }[];
  isTodayShielded: boolean;
} {
  const byDate = new Map<string, number>();
  for (const log of logs) {
    byDate.set(log.date, (byDate.get(log.date) || 0) + log.minutesStudied);
  }
  const shieldedSet = new Set(shieldedDates);

  const todayMinutes = byDate.get(todayIso) || 0;
  let streakDays = 0;
  let checkDate = todayMinutes > 0 ? todayIso : shiftIsoDate(todayIso, -1);
  let consecutiveShields = 0;
  let safetyCounter = 0;

  while (safetyCounter < 3650) {
    safetyCounter += 1;
    const mins = byDate.get(checkDate) || 0;
    if (mins > 0) {
      streakDays += 1;
      consecutiveShields = 0;
      checkDate = shiftIsoDate(checkDate, -1);
      continue;
    }
    if (shieldedSet.has(checkDate) && consecutiveShields < 2) {
      consecutiveShields += 1;
      checkDate = shiftIsoDate(checkDate, -1);
      continue;
    }
    break;
  }

  const dailySeries: { date: string; minutes: number; shielded?: boolean }[] = [];
  let totalMinutesLast14Days = 0;
  for (let i = 13; i >= 0; i--) {
    const d = shiftIsoDate(todayIso, -i);
    const mins = byDate.get(d) || 0;
    totalMinutesLast14Days += mins;
    dailySeries.push({
      date: d,
      minutes: mins,
      shielded: mins === 0 && shieldedSet.has(d),
    });
  }

  return {
    streakDays,
    todayMinutes,
    totalMinutesLast14Days,
    dailySeries,
    isTodayShielded: todayMinutes === 0 && shieldedSet.has(todayIso),
  };
}

export function estimateCompletionDate(
  remainingMinutes: number,
  dailyPaceMinutes: number,
  fromIso: string
): string {
  if (remainingMinutes <= 0) return fromIso;
  const daysNeeded = Math.max(1, Math.ceil(remainingMinutes / Math.max(15, dailyPaceMinutes)));
  return shiftIsoDate(fromIso, daysNeeded);
}

export function extractJsonPayload(rawText: string): string {
  const trimmed = rawText.trim();
  if (!trimmed) return '{}';
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch && fenceMatch[1]) {
    return fenceMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export function formatModuleNotesMarkdown(courseTitle: string, mod: CourseModule): string {
  const lines: string[] = [
    `# ${courseTitle}`,
    `## Day ${mod.dayNumber}: ${mod.title}`,
    `Segment: ${formatSecondsToTimestamp(mod.startSeconds)} - ${formatSecondsToTimestamp(mod.endSeconds)} (${mod.durationMinutes} min)`,
    '',
  ];

  if (mod.keyConcepts.length > 0) {
    lines.push(`**Key Concepts:** ${mod.keyConcepts.join(' · ')}`, '');
  }

  lines.push('### Study Guide', mod.studyNotes.trim() || mod.summary.trim(), '');

  if (mod.personalNotes.trim()) {
    lines.push('### My Personal Notes', mod.personalNotes.trim(), '');
  }

  if (mod.tasks.length > 0) {
    lines.push('### Action Checklist');
    for (const task of mod.tasks) {
      lines.push(`- [${task.done ? 'x' : ' '}] ${task.label}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export type SnapshotPinTag = 'Concept' | 'Code' | 'Review';

export const SNAPSHOT_PIN_TAGS: SnapshotPinTag[] = ['Concept', 'Code', 'Review'];

export interface TimestampBookmark {
  id: string;
  seconds: number;
  timestampLabel: string;
  note: string;
  tag?: SnapshotPinTag;
  source: 'personal' | 'guide';
}

export function parseTimestampToSeconds(raw: string): number | null {
  const cleaned = raw.trim().replace(/^\[|\]$/g, '');
  const parts = cleaned.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) {
    const [mm, ss] = parts;
    if (ss >= 60) return null;
    return mm * 60 + ss;
  }
  if (parts.length === 3) {
    const [hh, mm, ss] = parts;
    if (mm >= 60 || ss >= 60) return null;
    return hh * 3600 + mm * 60 + ss;
  }
  return null;
}

export function formatBookmarkLine(seconds: number, noteText: string): string {
  const label = formatSecondsToTimestamp(Math.max(0, Math.round(seconds)));
  const note = noteText.trim().slice(0, 140) || 'Revisit this segment';
  return `[${label}] ${note}`;
}

export function formatTaggedBookmarkLine(
  seconds: number,
  tag: SnapshotPinTag,
  customNote = ''
): string {
  const safeSecs = Math.max(0, Math.round(seconds));
  const label = formatSecondsToTimestamp(safeSecs);
  const cleanNote = sanitizeText(customNote, 120);
  const resolvedNote = cleanNote || `${tag} snapshot at ${label}`;
  return `[${label}] [${tag}] ${resolvedNote}`;
}

export function extractTimestampBookmarks(
  personalNotes: string,
  studyNotes = ''
): TimestampBookmark[] {
  const results: TimestampBookmark[] = [];
  const seen = new Set<string>();

  const scanText = (text: string, source: 'personal' | 'guide') => {
    const lines = text.split('\n');
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      const bracketMatch = line.match(/\[(\d{1,3}:\d{2}(?::\d{2})?)\]\s*(.*)/);
      const prefixMatch = !bracketMatch
        ? line.match(/(?:^|\s)(\d{1,3}:\d{2}(?::\d{2})?)\s*(?:[-–—]+|:)\s+(.+)/)
        : null;
      const match = bracketMatch || prefixMatch;
      if (!match) continue;
      const secs = parseTimestampToSeconds(match[1]);
      if (secs === null) continue;
      const timestampLabel = formatSecondsToTimestamp(secs);
      let rawNote = (match[2] || '').replace(/^[-–—:]\s*/, '').trim();
      let tag: SnapshotPinTag | undefined;
      const tagMatch = rawNote.match(/^\[(Concept|Code|Review)\]\s*(.*)$/i);
      if (tagMatch) {
        const normalizedTag = tagMatch[1].toLowerCase();
        tag =
          normalizedTag === 'code'
            ? 'Code'
            : normalizedTag === 'review'
            ? 'Review'
            : 'Concept';
        rawNote = (tagMatch[2] || '').trim();
      }
      const note = rawNote || (tag ? `${tag} moment` : `Jump to ${timestampLabel}`);
      const key = `${secs}:${tag || ''}:${note.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      results.push({
        id: `bm_${secs}_${results.length}`,
        seconds: secs,
        timestampLabel,
        note,
        ...(tag ? { tag } : {}),
        source,
      });
    }
  };

  scanText(personalNotes, 'personal');
  scanText(studyNotes, 'guide');

  return results.sort((a, b) => a.seconds - b.seconds);
}

export interface ConceptFlashcard {
  id: string;
  front: string;
  back: string;
  category: string;
}

export function buildModuleFlashcards(mod: CourseModule): ConceptFlashcard[] {
  const cards: ConceptFlashcard[] = [];
  const seenFronts = new Set<string>();

  const pushCard = (front: string, back: string, category: string) => {
    const f = front.trim();
    const b = back.trim();
    if (!f || !b) return;
    const key = f.toLowerCase();
    if (seenFronts.has(key)) return;
    seenFronts.add(key);
    cards.push({
      id: `fc_${mod.id}_${cards.length + 1}`,
      front: f,
      back: b,
      category,
    });
  };

  // 1. Turn knowledge-check quiz items into recall flashcards
  for (const q of mod.quizQuestions || []) {
    const answerText = q.options?.[q.correctIndex] || '';
    const back = q.explanation ? `${answerText} — ${q.explanation}` : answerText;
    pushCard(q.question, back, 'Knowledge Recall');
  }

  // 2. Extract structured bullet insights from studyNotes
  const cleanBullets = (mod.studyNotes || '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('- ') || l.startsWith('* '))
    .map((l) => l.slice(2).replace(/`/g, '').replace(/\*\*/g, '').trim())
    .filter((l) => l.length > 18);

  // 3. Pair key concepts with matching bullets or summary
  for (const concept of mod.keyConcepts || []) {
    const matchingBullet = cleanBullets.find((b) =>
      b.toLowerCase().includes(concept.toLowerCase().split(' ')[0])
    );
    const fallbackTakeaway =
      matchingBullet ||
      cleanBullets[cards.length % Math.max(1, cleanBullets.length)] ||
      mod.summary;
    pushCard(`Explain "${concept}" in the context of ${mod.title}.`, fallbackTakeaway, 'Key Concept');
  }

  // 4. Add remaining high-value study guide bullets if deck is compact
  for (let i = 0; i < cleanBullets.length && cards.length < 6; i++) {
    pushCard(
      `Day ${mod.dayNumber} Takeaway #${i + 1}: What rule or pattern applies to ${mod.title}?`,
      cleanBullets[i],
      'Study Guide'
    );
  }

  if (cards.length === 0) {
    pushCard(`What is the main focus of Day ${mod.dayNumber}: ${mod.title}?`, mod.summary, 'Overview');
  }

  return cards.slice(0, 8);
}

export interface WeeklyGoalStats {
  weeklyMinutes: number;
  weeklyTargetMinutes: number;
  weeklyPercent: number;
  activeDaysThisWeek: number;
  activeDaysTarget: number;
  activeDaysPercent: number;
  avgTaskCompletionPct: number;
}

export interface StudyMilestone {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  progressLabel: string;
}

export function computeWeeklyGoalAndMilestones(
  courses: { completedDays: number; totalDays: number; totalTasks: number; completedTasks: number; quizAverage: number; quizzesTaken: number }[],
  modulesByCourse: Record<string, CourseModule[]>,
  logs: StudyLog[],
  dailyGoalMinutes: number,
  todayIso: string
): { weekly: WeeklyGoalStats; milestones: StudyMilestone[] } {
  const safeDailyGoal = Math.max(15, dailyGoalMinutes);
  const weeklyTargetMinutes = safeDailyGoal * 5; // 5 focused days/week
  const activeDaysTarget = 5;

  const last7Dates = new Set<string>();
  for (let i = 0; i < 7; i++) {
    last7Dates.add(shiftIsoDate(todayIso, -i));
  }

  let weeklyMinutes = 0;
  const activeDatesSet = new Set<string>();
  let totalMinutesAllTime = 0;

  for (const log of logs) {
    totalMinutesAllTime += log.minutesStudied;
    if (last7Dates.has(log.date)) {
      weeklyMinutes += log.minutesStudied;
      if (log.minutesStudied > 0) {
        activeDatesSet.add(log.date);
      }
    }
  }

  const activeDaysThisWeek = activeDatesSet.size;
  const weeklyPercent = Math.min(100, Math.round((weeklyMinutes / weeklyTargetMinutes) * 100));
  const activeDaysPercent = Math.min(100, Math.round((activeDaysThisWeek / activeDaysTarget) * 100));

  let totalTasks = 0;
  let completedTasks = 0;
  let completedDaysTotal = 0;
  let bestQuiz = 0;
  let hasFinishedCourse = false;

  for (const course of courses) {
    const mods = modulesByCourse[String((course as { id?: string }).id || '')];
    if (mods && mods.length > 0) {
      const p = computeCourseProgress(mods);
      totalTasks += p.totalTasks;
      completedTasks += p.completedTasks;
      completedDaysTotal += p.completedDays;
      if (p.completedDays > 0 && p.completedDays >= p.totalDays) {
        hasFinishedCourse = true;
      }
      for (const m of mods) {
        if (m.quizScore > bestQuiz) bestQuiz = m.quizScore;
      }
    } else {
      totalTasks += course.totalTasks;
      completedTasks += course.completedTasks;
      completedDaysTotal += course.completedDays;
      if (course.totalDays > 0 && course.completedDays >= course.totalDays) {
        hasFinishedCourse = true;
      }
      if (course.quizzesTaken > 0 && course.quizAverage > bestQuiz) {
        bestQuiz = course.quizAverage;
      }
    }
  }

  const avgTaskCompletionPct =
    totalTasks > 0 ? Math.min(100, Math.round((completedTasks / totalTasks) * 100)) : 0;

  const streakInfo = computeStudyStreak(logs, todayIso);

  const milestones: StudyMilestone[] = [
    {
      id: 'first_day',
      title: 'First Slice Complete',
      description: 'Finish your first daily video module',
      unlocked: completedDaysTotal >= 1,
      progressLabel: `${Math.min(1, completedDaysTotal)}/1 day`,
    },
    {
      id: 'streak_3',
      title: '3-Day Rhythm',
      description: 'Study consistently for 3 consecutive days',
      unlocked: streakInfo.streakDays >= 3,
      progressLabel: `${Math.min(3, streakInfo.streakDays)}/3 days`,
    },
    {
      id: 'focus_5h',
      title: '5 Hours Focused',
      description: 'Accumulate 300 minutes of logged study',
      unlocked: totalMinutesAllTime >= 300,
      progressLabel: `${Math.min(300, totalMinutesAllTime)}/300m`,
    },
    {
      id: 'quiz_master',
      title: 'Quiz Mastery',
      description: 'Score 80% or higher on a module check',
      unlocked: bestQuiz >= 80,
      progressLabel: bestQuiz > 0 ? `${bestQuiz}% best` : '0/80%',
    },
    {
      id: 'weekly_ring',
      title: 'Weekly Goal Ring',
      description: `Reach ${weeklyTargetMinutes} study minutes in 7 days`,
      unlocked: weeklyMinutes >= weeklyTargetMinutes,
      progressLabel: `${Math.min(weeklyTargetMinutes, weeklyMinutes)}/${weeklyTargetMinutes}m`,
    },
    {
      id: 'course_finisher',
      title: 'Course Finisher',
      description: 'Complete 100% of a full course curriculum',
      unlocked: hasFinishedCourse,
      progressLabel: hasFinishedCourse ? 'Completed' : `${avgTaskCompletionPct}% tasks`,
    },
  ];

  return {
    weekly: {
      weeklyMinutes,
      weeklyTargetMinutes,
      weeklyPercent,
      activeDaysThisWeek,
      activeDaysTarget,
      activeDaysPercent,
      avgTaskCompletionPct,
    },
    milestones,
  };
}

export interface YouTubeChapter {
  title: string;
  startSeconds: number;
}

export interface ChapterAlignedSlice extends DayTimeSlice {
  chapterTitle?: string;
  includedChapters: string[];
}

export function parseYouTubeChaptersText(
  rawText: string,
  totalMinutes?: number
): YouTubeChapter[] {
  if (!rawText.trim()) return [];
  const maxSeconds =
    totalMinutes && totalMinutes > 0 ? totalMinutes * 60 : MAX_VIDEO_HOURS * 3600;
  const chapters: YouTubeChapter[] = [];
  const seenStarts = new Set<number>();

  for (const rawLine of rawText.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(
      /^(?:[-*•]\s*)?(?:\[)?(\d{1,3}:\d{2}(?::\d{2})?)(?:\])?\s*(?:[-–—|:]\s*|\s+)(.+)$/
    );
    if (!match) continue;
    const secs = parseTimestampToSeconds(match[1]);
    if (secs === null || secs >= maxSeconds) continue;
    const cleanTitle = sanitizeText(match[2].replace(/^[-–—|:]\s*/, ''), 120);
    if (!cleanTitle || seenStarts.has(secs)) continue;
    seenStarts.add(secs);
    chapters.push({ title: cleanTitle, startSeconds: secs });
  }

  return chapters.sort((a, b) => a.startSeconds - b.startSeconds);
}

export function buildChapterAlignedSlices(
  totalDurationMinutes: number,
  dailyPaceMinutes: number,
  chapters: YouTubeChapter[],
  maxDays = MAX_COURSE_DAYS
): ChapterAlignedSlice[] {
  const safeTotalMins = Math.max(10, Math.round(totalDurationMinutes));
  const totalSeconds = safeTotalMins * 60;
  const safePaceMins = Math.max(15, Math.min(360, Math.round(dailyPaceMinutes)));
  const targetSliceSeconds = safePaceMins * 60;

  const validChapters = chapters
    .filter((c) => c.startSeconds >= 0 && c.startSeconds < totalSeconds && c.title.trim())
    .sort((a, b) => a.startSeconds - b.startSeconds);

  if (validChapters.length < 2) {
    return buildDayTimeSlices(safeTotalMins, safePaceMins, maxDays).map((s) => ({
      ...s,
      includedChapters: [],
    }));
  }

  // Ensure chapter timeline starts at 0
  const timeline: YouTubeChapter[] =
    validChapters[0].startSeconds > 30
      ? [{ title: 'Course Introduction', startSeconds: 0 }, ...validChapters]
      : [...validChapters];

  const spans = timeline.map((ch, idx) => {
    const end = idx + 1 < timeline.length ? timeline[idx + 1].startSeconds : totalSeconds;
    return {
      title: ch.title,
      startSeconds: idx === 0 ? 0 : ch.startSeconds,
      endSeconds: Math.max((idx === 0 ? 0 : ch.startSeconds) + 60, end),
    };
  });

  const slices: ChapterAlignedSlice[] = [];
  let cursorStart = spans[0].startSeconds;
  let currentTitles: string[] = [];

  for (let i = 0; i < spans.length; i++) {
    const span = spans[i];
    currentTitles.push(span.title);

    const accumulatedSec = span.endSeconds - cursorStart;
    const nextSpan = spans[i + 1];
    const nextAccumulatedSec = nextSpan ? nextSpan.endSeconds - cursorStart : accumulatedSec;

    const shouldClose =
      i === spans.length - 1 ||
      accumulatedSec >= targetSliceSeconds * 0.82 ||
      (nextAccumulatedSec > targetSliceSeconds * 1.35 && accumulatedSec >= targetSliceSeconds * 0.45);

    if (shouldClose) {
      const durationMinutes = Math.max(
        5,
        Math.min(360, Math.round((span.endSeconds - cursorStart) / 60))
      );
      const dayNumber = slices.length + 1;
      slices.push({
        dayNumber,
        startSeconds: cursorStart,
        endSeconds: span.endSeconds,
        durationMinutes,
        chapterTitle:
          currentTitles.length === 1
            ? currentTitles[0]
            : `${currentTitles[0]} & ${currentTitles[currentTitles.length - 1]}`,
        includedChapters: [...currentTitles],
      });
      cursorStart = span.endSeconds;
      currentTitles = [];
    }
  }

  if (slices.length > maxDays) {
    return buildDayTimeSlices(safeTotalMins, safePaceMins, maxDays).map((s) => ({
      ...s,
      includedChapters: [],
    }));
  }

  return slices;
}

export interface DailyWarmupItem {
  id: string;
  courseId: string;
  courseTitle: string;
  dayNumber: number;
  dayTitle: string;
  prompt: string;
  answer: string;
  reason: string;
}

export function buildDailyWarmupQueue(
  courses: { id: string; title: string }[],
  modulesByCourse: Record<string, CourseModule[]>,
  maxItems = 5
): DailyWarmupItem[] {
  const items: Array<DailyWarmupItem & { priority: number }> = [];

  for (const course of courses) {
    const mods = [...(modulesByCourse[course.id] || [])].sort(
      (a, b) => a.dayNumber - b.dayNumber
    );
    const firstPendingIdx = mods.findIndex((m) => !m.completed);
    const reviewWindow =
      firstPendingIdx === -1 ? mods : mods.slice(0, Math.max(1, firstPendingIdx));

    for (const mod of reviewWindow) {
      const lowQuiz = mod.quizScore >= 0 && mod.quizScore < 85;
      if (mod.quizQuestions.length > 0) {
        const q = mod.quizQuestions[0];
        items.push({
          id: `wm_${course.id}_${mod.id}_quiz`,
          courseId: course.id,
          courseTitle: course.title,
          dayNumber: mod.dayNumber,
          dayTitle: mod.title,
          prompt: q.question,
          answer: `${q.options[q.correctIndex] || ''} — ${q.explanation}`,
          reason: lowQuiz
            ? `Review from Day ${mod.dayNumber} (${mod.quizScore}% quiz)`
            : `Spaced recall from Day ${mod.dayNumber}`,
          priority: lowQuiz ? 1 : 2,
        });
      } else if (mod.keyConcepts.length > 0) {
        items.push({
          id: `wm_${course.id}_${mod.id}_concept`,
          courseId: course.id,
          courseTitle: course.title,
          dayNumber: mod.dayNumber,
          dayTitle: mod.title,
          prompt: `Recall the key takeaway for "${mod.keyConcepts[0]}" from Day ${mod.dayNumber}.`,
          answer: mod.summary,
          reason: `Concept recall from Day ${mod.dayNumber}`,
          priority: 3,
        });
      }
    }
  }

  return items
    .sort((a, b) => a.priority - b.priority)
    .slice(0, maxItems)
    .map(({ priority: _p, ...rest }) => rest);
}

export function rebalanceCourseSchedule(
  modules: CourseModule[],
  newDailyPaceMinutes: number,
  options?: { shiftMissedOnly?: boolean }
): CourseModule[] {
  const sorted = [...modules].sort((a, b) => a.dayNumber - b.dayNumber);
  if (sorted.length === 0) return [];

  const completed = sorted.filter((m) => m.completed);
  const pending = sorted.filter((m) => !m.completed);
  if (pending.length === 0) return sorted;

  const safePace = Math.max(15, Math.min(360, Math.round(newDailyPaceMinutes)));
  const startSec =
    completed.length > 0 ? completed[completed.length - 1].endSeconds : sorted[0].startSeconds;
  const endSec = sorted[sorted.length - 1].endSeconds;
  const remainingMinutes = Math.max(15, Math.round((endSec - startSec) / 60));

  const effectivePace = options?.shiftMissedOnly
    ? Math.max(15, Math.round(safePace * 0.85))
    : safePace;

  const maxNewDays = Math.max(1, MAX_COURSE_DAYS - completed.length);
  const newSlices = buildDayTimeSlices(remainingMinutes, effectivePace, maxNewDays);

  const rebalancedPending: CourseModule[] = newSlices.map((slice, idx) => {
    const template = pending[Math.min(idx, pending.length - 1)];
    const dayNumber = completed.length + idx + 1;
    const absStart = startSec + slice.startSeconds;
    const absEnd = Math.min(endSec, startSec + slice.endSeconds);
    const id = idx < pending.length ? template.id : sanitizeId(`day_${dayNumber}_r`);

    return {
      ...template,
      id,
      dayNumber,
      title:
        idx < pending.length
          ? template.title
          : `Catch-Up Segment ${idx + 1}: ${template.title}`,
      startSeconds: absStart,
      endSeconds: Math.max(absStart + 60, absEnd),
      durationMinutes: slice.durationMinutes,
      completed: false,
      tasks:
        idx < pending.length
          ? template.tasks
          : [
              {
                id: `t_${dayNumber}_1`,
                label: `Watch ${slice.durationMinutes}-min rebalanced segment`,
                done: false,
              },
              {
                id: `t_${dayNumber}_2`,
                label: 'Summarize key concepts in your notes',
                done: false,
              },
            ],
    };
  });

  return [...completed, ...rebalancedPending];
}

export interface CourseGlossaryEntry {
  id: string;
  dayNumber: number;
  dayTitle: string;
  type: 'concept' | 'bookmark' | 'takeaway';
  title: string;
  detail: string;
  jumpSeconds: number;
}

export function buildCourseGlossary(modules: CourseModule[]): CourseGlossaryEntry[] {
  const entries: CourseGlossaryEntry[] = [];
  const sorted = [...modules].sort((a, b) => a.dayNumber - b.dayNumber);

  for (const mod of sorted) {
    for (let i = 0; i < mod.keyConcepts.length; i++) {
      const concept = mod.keyConcepts[i].trim();
      if (!concept) continue;
      entries.push({
        id: `gl_c_${mod.id}_${i}`,
        dayNumber: mod.dayNumber,
        dayTitle: mod.title,
        type: 'concept',
        title: concept,
        detail: mod.summary,
        jumpSeconds: mod.startSeconds,
      });
    }

    const bookmarks = extractTimestampBookmarks(mod.personalNotes, mod.studyNotes);
    for (const bm of bookmarks) {
      entries.push({
        id: `gl_b_${mod.id}_${bm.id}`,
        dayNumber: mod.dayNumber,
        dayTitle: mod.title,
        type: 'bookmark',
        title: `${bm.timestampLabel} · ${bm.note}`,
        detail: `Saved in Day ${mod.dayNumber} (${mod.title})`,
        jumpSeconds: bm.seconds,
      });
    }
  }

  return entries;
}

export function filterCourseGlossary(
  entries: CourseGlossaryEntry[],
  query: string,
  typeFilter: 'all' | 'concept' | 'bookmark' = 'all'
): CourseGlossaryEntry[] {
  const q = query.trim().toLowerCase();
  return entries.filter((entry) => {
    if (typeFilter !== 'all' && entry.type !== typeFilter) return false;
    if (!q) return true;
    return (
      entry.title.toLowerCase().includes(q) ||
      entry.detail.toLowerCase().includes(q) ||
      entry.dayTitle.toLowerCase().includes(q) ||
      `day ${entry.dayNumber}`.includes(q)
    );
  });
}

export function formatCourseStudyPackMarkdown(
  course: Pick<
    Course,
    | 'title'
    | 'channelName'
    | 'youtubeUrl'
    | 'totalDurationMinutes'
    | 'videoSummary'
    | 'masterStudyNotes'
    | 'nextSteps'
  >,
  modules: CourseModule[],
  options?: { includePlainPersonalNotes?: boolean }
): string {
  const sorted = [...modules].sort((a, b) => a.dayNumber - b.dayNumber);
  const parts: string[] = [
    `# ${course.title} — Complete Study Pack`,
    `- **Creator:** ${course.channelName}`,
    `- **Total Video Length:** ${formatMinutesToDuration(course.totalDurationMinutes)}`,
    `- **Source:** ${course.youtubeUrl}`,
  ];

  if (course.videoSummary) {
    parts.push('', '## Full Video Summary', course.videoSummary);
  }
  if (course.masterStudyNotes) {
    parts.push('', '## Master Study Notes', course.masterStudyNotes);
  }
  if (Array.isArray(course.nextSteps) && course.nextSteps.length > 0) {
    parts.push(
      '',
      '## Next Steps & Further Study Roadmap',
      ...course.nextSteps.map((step, i) => `${i + 1}. ${step}`)
    );
  }

  const notedDays = sorted.filter(
    (m) =>
      m.studyNotes.trim().length > 0 ||
      (options?.includePlainPersonalNotes && m.personalNotes.trim().length > 0)
  );
  if (notedDays.length > 0) {
    parts.push('', '## Day-by-Day Study Breakdown');
    for (const m of notedDays.slice(0, 40)) {
      parts.push(
        '',
        `### Day ${m.dayNumber}: ${m.title} (${formatSecondsToTimestamp(m.startSeconds)}–${formatSecondsToTimestamp(m.endSeconds)})`,
        m.summary
      );
      if (m.studyNotes.trim()) {
        parts.push('', m.studyNotes.trim());
      }
      if (
        options?.includePlainPersonalNotes &&
        m.personalNotes.trim() &&
        !m.personalNotes.startsWith('E2EE:v1:')
      ) {
        parts.push('', '**Personal Notes:**', m.personalNotes.trim());
      }
    }
  }

  return parts.join('\n');
}

export interface SpeedTimeDifference {
  speed: number;
  watchMinutes: number;
  savedMinutes: number;
  estimatedTotalDays: number;
  daysSaved: number;
}

export interface TimeSpanComparison {
  dayNumber: number;
  startSeconds: number;
  endSeconds: number;
  startLabel: string;
  endLabel: string;
  durationMinutes: number;
  watchedBeforeMinutes: number;
  remainingAfterMinutes: number;
  totalMinutes: number;
  goalDeltaMinutes: number;
  goalDeltaLabel: string;
  speedComparisons: SpeedTimeDifference[];
}

export function formatTimeOffsetDelta(deltaSeconds: number): string {
  const safe = Math.round(deltaSeconds);
  if (Math.abs(safe) < 60) return 'Playing now';
  const absMinutes = Math.max(1, Math.round(Math.abs(safe) / 60));
  const formatted = formatMinutesToDuration(absMinutes);
  return safe < 0 ? `-${formatted} earlier` : `+${formatted} ahead`;
}

export function computeDurationDeltaLabel(
  segmentMinutes: number,
  referenceMinutes: number
): string {
  const diff = Math.round(segmentMinutes) - Math.round(referenceMinutes);
  if (diff === 0) return 'Same span';
  return diff > 0 ? `+${diff}m longer` : `${diff}m shorter`;
}

export function computeTimeSpanComparison(
  course: Pick<Course, 'totalDurationMinutes' | 'dailyPaceMinutes'>,
  modules: CourseModule[],
  activeModule: CourseModule,
  dailyGoalMinutes: number
): TimeSpanComparison {
  const safeDailyGoal = Math.max(15, Math.round(dailyGoalMinutes || 60));
  const safeDailyPace = Math.max(15, Math.round(course.dailyPaceMinutes || safeDailyGoal));
  const lastModuleEnd = modules.reduce((max, m) => Math.max(max, m.endSeconds), 0);
  const totalSeconds = Math.max(course.totalDurationMinutes * 60, lastModuleEnd, activeModule.endSeconds);
  const totalMinutes = Math.max(course.totalDurationMinutes, Math.round(totalSeconds / 60));

  const watchedBeforeMinutes = Math.max(0, Math.round(activeModule.startSeconds / 60));
  const remainingAfterMinutes = Math.max(
    0,
    Math.round((totalSeconds - activeModule.endSeconds) / 60)
  );

  const goalDeltaMinutes = Math.round(activeModule.durationMinutes) - safeDailyGoal;
  const goalDeltaLabel =
    goalDeltaMinutes === 0
      ? `Matches ${safeDailyGoal}m goal`
      : goalDeltaMinutes > 0
      ? `+${goalDeltaMinutes}m vs ${safeDailyGoal}m goal`
      : `${goalDeltaMinutes}m vs ${safeDailyGoal}m goal`;

  const baselineDaysAt1x = Math.max(
    1,
    Math.ceil(totalMinutes / computeEffectiveVideoPaceMinutes(safeDailyPace, 1))
  );

  const speedComparisons: SpeedTimeDifference[] = PLAYBACK_SPEED_OPTIONS.map((speed) => {
    const watchMinutes = Math.max(1, Math.round(activeModule.durationMinutes / speed));
    const savedMinutes = Math.max(0, activeModule.durationMinutes - watchMinutes);
    const effectivePace = computeEffectiveVideoPaceMinutes(safeDailyPace, speed);
    const estimatedTotalDays = Math.max(1, Math.ceil(totalMinutes / effectivePace));
    const daysSaved = Math.max(0, baselineDaysAt1x - estimatedTotalDays);
    return {
      speed,
      watchMinutes,
      savedMinutes,
      estimatedTotalDays,
      daysSaved,
    };
  });

  return {
    dayNumber: activeModule.dayNumber,
    startSeconds: activeModule.startSeconds,
    endSeconds: activeModule.endSeconds,
    startLabel: formatSecondsToTimestamp(activeModule.startSeconds),
    endLabel: formatSecondsToTimestamp(activeModule.endSeconds),
    durationMinutes: activeModule.durationMinutes,
    watchedBeforeMinutes,
    remainingAfterMinutes,
    totalMinutes,
    goalDeltaMinutes,
    goalDeltaLabel,
    speedComparisons,
  };
}

export function computeSegmentScrubPercent(
  currentSeconds: number,
  startSeconds: number,
  endSeconds: number
): number {
  const span = Math.max(1, endSeconds - startSeconds);
  const clamped = Math.max(startSeconds, Math.min(endSeconds, currentSeconds));
  return Math.round(((clamped - startSeconds) / span) * 1000) / 10;
}

export function computeSecondsFromScrubPercent(
  percent: number,
  startSeconds: number,
  endSeconds: number
): number {
  const span = Math.max(0, endSeconds - startSeconds);
  const ratio = Math.max(0, Math.min(100, percent)) / 100;
  return Math.round(startSeconds + span * ratio);
}

export interface SegmentQuickMarker {
  label: string;
  percent: number;
  seconds: number;
  timestamp: string;
}

export function buildSegmentQuickMarkers(
  startSeconds: number,
  endSeconds: number
): SegmentQuickMarker[] {
  return [0, 25, 50, 75].map((pct) => {
    const secs = computeSecondsFromScrubPercent(pct, startSeconds, endSeconds);
    return {
      label: pct === 0 ? 'Start' : `${pct}%`,
      percent: pct,
      seconds: secs,
      timestamp: formatSecondsToTimestamp(secs),
    };
  });
}

export function buildYouTubePlayerCommand(
  func: 'playVideo' | 'pauseVideo' | 'seekTo' | 'setPlaybackRate',
  args: (number | boolean)[] = []
): string {
  return JSON.stringify({
    event: 'command',
    func,
    args,
  });
}

export interface ParsedYouTubeMessage {
  currentTime?: number;
  playerState?: number;
}

export function parseYouTubePlayerMessage(rawData: unknown): ParsedYouTubeMessage | null {
  let payload: unknown = rawData;
  if (typeof rawData === 'string') {
    if (!rawData.startsWith('{')) return null;
    try {
      payload = JSON.parse(rawData);
    } catch {
      return null;
    }
  }
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  if (record.event === 'infoDelivery' && record.info && typeof record.info === 'object') {
    const info = record.info as Record<string, unknown>;
    const currentTime =
      typeof info.currentTime === 'number' && Number.isFinite(info.currentTime)
        ? info.currentTime
        : undefined;
    const playerState =
      typeof info.playerState === 'number' && Number.isFinite(info.playerState)
        ? info.playerState
        : undefined;
    if (currentTime !== undefined || playerState !== undefined) {
      return { currentTime, playerState };
    }
  }
  if (record.event === 'onStateChange' && typeof record.info === 'number') {
    return { playerState: record.info };
  }
  return null;
}

export function resolveSafeThumbnailUrl(
  rawUrl: string,
  youtubeVideoId?: string,
  legacyAssetMap?: Record<string, string>
): string {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';

  if (trimmed) {
    if (legacyAssetMap && Object.prototype.hasOwnProperty.call(legacyAssetMap, trimmed)) {
      return legacyAssetMap[trimmed];
    }

    // Allow safe same-origin static assets bundled by Vite or served from public/
    if (
      /^\/(?:assets|images)\/[a-zA-Z0-9_.\-/]+$/.test(trimmed) &&
      !trimmed.includes('..') &&
      !trimmed.includes('//')
    ) {
      return trimmed;
    }

    const externalHttps = safeExternalHttpsUrl(trimmed);
    if (externalHttps) {
      return externalHttps;
    }
  }

  const cleanVideoId = typeof youtubeVideoId === 'string' ? youtubeVideoId.trim() : '';
  if (/^[a-zA-Z0-9_-]{6,20}$/.test(cleanVideoId)) {
    return `https://i.ytimg.com/vi/${cleanVideoId}/hqdefault.jpg`;
  }

  return '';
}

export function pruneOrphanedStudyLogs(
  courses: ReadonlyArray<{ id: string }>,
  studyLogs: ReadonlyArray<StudyLog>
): StudyLog[] {
  if (!Array.isArray(courses) || courses.length === 0) {
    return [];
  }
  const activeIds = new Set(courses.map((c) => c.id));
  return studyLogs.filter((log) => activeIds.has(log.courseId));
}

export function removeCourseArtifacts<TCourse extends { id: string }>(
  courses: ReadonlyArray<TCourse>,
  modulesByCourse: Record<string, CourseModule[]>,
  studyLogs: ReadonlyArray<StudyLog>,
  courseIdToRemove: string
): {
  courses: TCourse[];
  modulesByCourse: Record<string, CourseModule[]>;
  studyLogs: StudyLog[];
  removedLogIds: string[];
} {
  const nextCourses = courses.filter((c) => c.id !== courseIdToRemove);
  const nextModules: Record<string, CourseModule[]> = {};
  for (const [k, v] of Object.entries(modulesByCourse)) {
    if (k !== courseIdToRemove) {
      nextModules[k] = v;
    }
  }
  const removedLogIds: string[] = [];
  const nextLogs: StudyLog[] = [];
  for (const log of studyLogs) {
    if (log.courseId === courseIdToRemove) {
      removedLogIds.push(log.id);
    } else {
      nextLogs.push(log);
    }
  }
  return {
    courses: nextCourses,
    modulesByCourse: nextModules,
    studyLogs: nextLogs,
    removedLogIds,
  };
}
