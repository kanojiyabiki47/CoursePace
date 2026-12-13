import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChapterAlignedSlices,
  buildCourseGlossary,
  buildDailyWarmupQueue,
  buildDayTimeSlices,
  buildModuleFlashcards,
  computeCourseProgress,
  computeStudyStreak,
  computeWeeklyGoalAndMilestones,
  estimateCompletionDate,
  extractJsonPayload,
  extractTimestampBookmarks,
  filterCourseGlossary,
  formatBookmarkLine,
  formatCourseStudyPackMarkdown,
  formatMinutesToDuration,
  formatModuleNotesMarkdown,
  formatSecondsToTimestamp,
  parseTimestampToSeconds,
  parseYouTubeChaptersText,
  parseYouTubeUrl,
  rebalanceCourseSchedule,
  scoreQuizAttempt,
} from './courseMath';
import type { CourseModule, QuizQuestion, StudyLog } from '../types/course';

test('parseYouTubeUrl extracts IDs across standard, short, playlist, and share-text formats', () => {
  const watch = parseYouTubeUrl('https://www.youtube.com/watch?v=PkZNo7MFNFg&t=120s');
  assert.equal(watch.valid, true);
  assert.equal(watch.videoId, 'PkZNo7MFNFg');

  const short = parseYouTubeUrl('https://youtu.be/rfscVS0vtbw?si=abc');
  assert.equal(short.valid, true);
  assert.equal(short.videoId, 'rfscVS0vtbw');

  const sharedText = parseYouTubeUrl('Full Python Tutorial: https://youtu.be/rfscVS0vtbw?si=xyz!');
  assert.equal(sharedText.valid, true);
  assert.equal(sharedText.videoId, 'rfscVS0vtbw');

  const playlist = parseYouTubeUrl('https://www.youtube.com/playlist?list=PLillGF-RfqbZ24doG3Qc');
  assert.equal(playlist.valid, true);
  assert.equal(playlist.playlistId, 'PLillGF-RfqbZ24doG3Qc');

  const invalid = parseYouTubeUrl('https://vimeo.com/12345');
  assert.equal(invalid.valid, false);
  assert.ok(invalid.error);
});

test('extractJsonPayload unwraps markdown fences and surrounding prose', () => {
  assert.equal(extractJsonPayload('```json\n{"ok":true}\n```'), '{"ok":true}');
  assert.equal(extractJsonPayload('Here is JSON: {"courseTitle":"Test"}'), '{"courseTitle":"Test"}');
  assert.equal(extractJsonPayload(''), '{}');
});

test('buildDayTimeSlices splits 35-hour and 100-hour videos into contiguous daily segments', () => {
  // 35 hours = 2100 minutes at 60 min/day -> 35 contiguous days
  const slices = buildDayTimeSlices(2100, 60);
  assert.equal(slices.length, 35);
  assert.equal(slices[0].startSeconds, 0);
  assert.equal(slices[0].endSeconds, 3600);
  assert.equal(slices[34].endSeconds, 2100 * 60);
  for (let i = 1; i < slices.length; i++) {
    assert.equal(slices[i].startSeconds, slices[i - 1].endSeconds);
  }

  // 100 hours = 6000 minutes at 60 min/day -> 100 contiguous days
  const slices100h = buildDayTimeSlices(100 * 60, 60);
  assert.equal(slices100h.length, 100);
  assert.equal(slices100h[0].startSeconds, 0);
  assert.equal(slices100h[99].endSeconds, 100 * 3600);
  assert.equal(formatMinutesToDuration(100 * 60), '100h');
  assert.equal(formatSecondsToTimestamp(100 * 3600), '100:00:00');
});

test('formatSecondsToTimestamp and formatMinutesToDuration format cleanly', () => {
  assert.equal(formatSecondsToTimestamp(3665), '01:01:05');
  assert.equal(formatSecondsToTimestamp(125), '02:05');
  assert.equal(formatMinutesToDuration(2100), '35h');
  assert.equal(formatMinutesToDuration(95), '1h 35m');
});

test('computeCourseProgress calculates completion percentage, tasks, and quiz average', () => {
  const modules: CourseModule[] = [
    {
      id: 'd1',
      courseId: 'c1',
      ownerId: 'u1',
      dayNumber: 1,
      title: 'Day 1',
      summary: 'Intro',
      startSeconds: 0,
      endSeconds: 3600,
      durationMinutes: 60,
      completed: true,
      tasks: [
        { id: 't1', label: 'Watch', done: true },
        { id: 't2', label: 'Practice', done: true },
      ],
      keyConcepts: ['Types'],
      studyNotes: 'Notes',
      personalNotes: '',
      quizQuestions: [],
      quizScore: 100,
      quizAttempts: 1,
    },
    {
      id: 'd2',
      courseId: 'c1',
      ownerId: 'u1',
      dayNumber: 2,
      title: 'Day 2',
      summary: 'Next',
      startSeconds: 3600,
      endSeconds: 7200,
      durationMinutes: 60,
      completed: false,
      tasks: [
        { id: 't3', label: 'Watch', done: true },
        { id: 't4', label: 'Practice', done: false },
      ],
      keyConcepts: ['Interfaces'],
      studyNotes: 'Notes',
      personalNotes: '',
      quizQuestions: [],
      quizScore: -1,
      quizAttempts: 0,
    },
  ];

  const progress = computeCourseProgress(modules);
  assert.equal(progress.completedDays, 1);
  assert.equal(progress.totalDays, 2);
  assert.equal(progress.completedTasks, 3);
  assert.equal(progress.totalTasks, 4);
  assert.equal(progress.percentComplete, 60); // (0.5 * 0.6 + 0.75 * 0.4) * 100 = 60
  assert.equal(progress.quizAverage, 100);
  assert.equal(progress.quizzesTaken, 1);
});

test('scoreQuizAttempt grades answers accurately', () => {
  const questions: QuizQuestion[] = [
    {
      id: 'q1',
      question: 'Q1',
      options: ['A', 'B', 'C', 'D'],
      correctIndex: 1,
      explanation: 'B is right',
    },
    {
      id: 'q2',
      question: 'Q2',
      options: ['A', 'B', 'C', 'D'],
      correctIndex: 3,
      explanation: 'D is right',
    },
  ];

  const perfect = scoreQuizAttempt(questions, { q1: 1, q2: 3 });
  assert.equal(perfect.scorePercent, 100);
  assert.equal(perfect.passed, true);

  const half = scoreQuizAttempt(questions, { q1: 1, q2: 0 });
  assert.equal(half.scorePercent, 50);
  assert.equal(half.passed, false);
});

test('computeStudyStreak and estimateCompletionDate track consistency accurately', () => {
  const logs: StudyLog[] = [
    { id: '1', ownerId: 'u', date: '2026-12-10', courseId: 'c', courseTitle: 'C', minutesStudied: 45, tasksCompleted: 2 },
    { id: '2', ownerId: 'u', date: '2026-12-09', courseId: 'c', courseTitle: 'C', minutesStudied: 60, tasksCompleted: 3 },
    { id: '3', ownerId: 'u', date: '2026-12-08', courseId: 'c', courseTitle: 'C', minutesStudied: 30, tasksCompleted: 1 },
  ];

  const streak = computeStudyStreak(logs, '2026-12-10');
  assert.equal(streak.streakDays, 3);
  assert.equal(streak.todayMinutes, 45);
  assert.equal(streak.dailySeries.length, 14);

  const forecast = estimateCompletionDate(300, 60, '2026-12-10');
  assert.equal(forecast, '2026-12-15');
});

test('formatModuleNotesMarkdown exports structured course day notes cleanly', () => {
  const md = formatModuleNotesMarkdown('35h Full-Stack Boot Camp', {
    id: 'day_1',
    courseId: 'c1',
    ownerId: 'guest',
    dayNumber: 1,
    title: 'HTTP & REST Basics',
    summary: 'Intro to APIs',
    startSeconds: 0,
    endSeconds: 3600,
    durationMinutes: 60,
    completed: false,
    tasks: [{ id: 't1', label: 'Build a GET route', done: true }],
    keyConcepts: ['REST', 'JSON'],
    studyNotes: 'Use status codes cleanly.',
    personalNotes: 'Review 201 Created vs 200 OK.',
    quizQuestions: [],
    quizScore: -1,
    quizAttempts: 0,
  });

  assert.match(md, /# 35h Full-Stack Boot Camp/);
  assert.match(md, /## Day 1: HTTP & REST Basics/);
  assert.match(md, /Segment: 00:00 - 01:00:00 \(60 min\)/);
  assert.match(md, /\*\*Key Concepts:\*\* REST · JSON/);
  assert.match(md, /Review 201 Created vs 200 OK\./);
  assert.match(md, /- \[x\] Build a GET route/);
});

test('timestamp bookmark parser and formatter handle MM:SS and HH:MM:SS reliably', () => {
  assert.equal(parseTimestampToSeconds('04:30'), 270);
  assert.equal(parseTimestampToSeconds('[01:10:05]'), 4205);
  assert.equal(parseTimestampToSeconds('invalid'), null);
  assert.equal(formatBookmarkLine(760, 'Key union pattern'), '[12:40] Key union pattern');

  const bookmarks = extractTimestampBookmarks(
    '[00:38:15] Discriminated unions\n[12:40] Strict mode setup',
    '- Review 01:05:00 - Final exercise'
  );
  assert.equal(bookmarks.length, 3);
  assert.equal(bookmarks[0].seconds, 760);
  assert.equal(bookmarks[1].seconds, 2295);
  assert.equal(bookmarks[2].seconds, 3900);
});

test('buildModuleFlashcards generates recall cards from quiz, notes, and concepts', () => {
  const mod: CourseModule = {
    id: 'day_1',
    courseId: 'c1',
    ownerId: 'guest',
    dayNumber: 1,
    title: 'Type Narrowing',
    summary: 'Learn type guards and unknown.',
    startSeconds: 0,
    endSeconds: 3600,
    durationMinutes: 60,
    completed: false,
    tasks: [{ id: 't1', label: 'Watch video', done: false }],
    keyConcepts: ['Type Guards', 'Unknown Type'],
    studyNotes: '- Always narrow `unknown` before reading properties.',
    personalNotes: '',
    quizQuestions: [
      {
        id: 'q1',
        question: 'Which top type requires narrowing?',
        options: ['any', 'unknown', 'string', 'never'],
        correctIndex: 1,
        explanation: 'unknown enforces explicit type checks.',
      },
    ],
    quizScore: -1,
    quizAttempts: 0,
  };

  const cards = buildModuleFlashcards(mod);
  assert.ok(cards.length >= 3);
  assert.equal(cards[0].front, 'Which top type requires narrowing?');
  assert.match(cards[0].back, /unknown/);
});

test('computeWeeklyGoalAndMilestones computes rings and milestone unlocks accurately', () => {
  const logs: StudyLog[] = [
    { id: '1', ownerId: 'u', date: '2026-12-10', courseId: 'c1', courseTitle: 'C1', minutesStudied: 120, tasksCompleted: 2 },
    { id: '2', ownerId: 'u', date: '2026-12-09', courseId: 'c1', courseTitle: 'C1', minutesStudied: 100, tasksCompleted: 2 },
    { id: '3', ownerId: 'u', date: '2026-12-08', courseId: 'c1', courseTitle: 'C1', minutesStudied: 90, tasksCompleted: 2 },
  ];
  const result = computeWeeklyGoalAndMilestones(
    [{ completedDays: 2, totalDays: 6, totalTasks: 10, completedTasks: 5, quizAverage: 90, quizzesTaken: 1 }],
    {},
    logs,
    60,
    '2026-12-10'
  );

  assert.equal(result.weekly.weeklyMinutes, 310);
  assert.equal(result.weekly.weeklyTargetMinutes, 300);
  assert.equal(result.weekly.weeklyPercent, 100);
  assert.equal(result.weekly.activeDaysThisWeek, 3);
  assert.equal(result.weekly.avgTaskCompletionPct, 50);

  const unlockedIds = result.milestones.filter((m) => m.unlocked).map((m) => m.id);
  assert.ok(unlockedIds.includes('first_day'));
  assert.ok(unlockedIds.includes('streak_3'));
  assert.ok(unlockedIds.includes('focus_5h'));
  assert.ok(unlockedIds.includes('quiz_master'));
  assert.ok(unlockedIds.includes('weekly_ring'));
});

test('parseYouTubeChaptersText and buildChapterAlignedSlices group chapters at boundaries', () => {
  const chapters = parseYouTubeChaptersText(
    '00:00 Course Setup\n00:35:00 Type Narrowing\n01:20:00 React Hooks\n02:15:00 Express API',
    180
  );
  assert.equal(chapters.length, 4);
  const slices = buildChapterAlignedSlices(180, 60, chapters, 20);
  assert.ok(slices.length >= 2 && slices.length <= 4);
  assert.equal(slices[0].startSeconds, 0);
  assert.equal(slices[slices.length - 1].endSeconds, 180 * 60);
  assert.ok(slices[0].includedChapters.includes('Course Setup'));
});

test('buildDailyWarmupQueue prioritizes earlier days and lower quiz scores', () => {
  const mods: CourseModule[] = [
    {
      id: 'd1',
      courseId: 'c1',
      ownerId: 'u',
      dayNumber: 1,
      title: 'Basics',
      summary: 'Learn basics.',
      startSeconds: 0,
      endSeconds: 3600,
      durationMinutes: 60,
      completed: true,
      tasks: [{ id: 't1', label: 'Watch', done: true }],
      keyConcepts: ['Strict Types'],
      studyNotes: '',
      personalNotes: '',
      quizQuestions: [
        {
          id: 'q1',
          question: 'Why strict?',
          options: ['Safety', 'Speed', 'Size', 'None'],
          correctIndex: 0,
          explanation: 'Catches null bugs early.',
        },
      ],
      quizScore: 67,
      quizAttempts: 1,
    },
    {
      id: 'd2',
      courseId: 'c1',
      ownerId: 'u',
      dayNumber: 2,
      title: 'Next',
      summary: 'Next lesson.',
      startSeconds: 3600,
      endSeconds: 7200,
      durationMinutes: 60,
      completed: false,
      tasks: [{ id: 't2', label: 'Watch', done: false }],
      keyConcepts: ['Unions'],
      studyNotes: '',
      personalNotes: '',
      quizQuestions: [],
      quizScore: -1,
      quizAttempts: 0,
    },
  ];
  const queue = buildDailyWarmupQueue([{ id: 'c1', title: 'TS Course' }], { c1: mods }, 4);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].dayNumber, 1);
  assert.match(queue[0].reason, /67% quiz/);
});

test('rebalanceCourseSchedule preserves completed days and recalculates pending slices', () => {
  const mods: CourseModule[] = [
    {
      id: 'd1',
      courseId: 'c1',
      ownerId: 'u',
      dayNumber: 1,
      title: 'Day 1 Done',
      summary: 'Done',
      startSeconds: 0,
      endSeconds: 3600,
      durationMinutes: 60,
      completed: true,
      tasks: [{ id: 't1', label: 'Watch', done: true }],
      keyConcepts: ['Done'],
      studyNotes: '',
      personalNotes: 'My note',
      quizQuestions: [],
      quizScore: 100,
      quizAttempts: 1,
    },
    {
      id: 'd2',
      courseId: 'c1',
      ownerId: 'u',
      dayNumber: 2,
      title: 'Day 2 Pending',
      summary: 'Pending',
      startSeconds: 3600,
      endSeconds: 10800,
      durationMinutes: 120,
      completed: false,
      tasks: [{ id: 't2', label: 'Watch', done: false }],
      keyConcepts: ['Async'],
      studyNotes: '',
      personalNotes: '',
      quizQuestions: [],
      quizScore: -1,
      quizAttempts: 0,
    },
  ];
  const next = rebalanceCourseSchedule(mods, 60);
  assert.equal(next[0].completed, true);
  assert.equal(next[0].personalNotes, 'My note');
  assert.equal(next.length, 3);
  assert.equal(next[1].startSeconds, 3600);
  assert.equal(next[2].endSeconds, 10800);
});

test('buildCourseGlossary and filterCourseGlossary search across concepts and bookmarks', () => {
  const mods: CourseModule[] = [
    {
      id: 'd1',
      courseId: 'c1',
      ownerId: 'u',
      dayNumber: 1,
      title: 'React State',
      summary: 'Hooks and reducers.',
      startSeconds: 0,
      endSeconds: 3600,
      durationMinutes: 60,
      completed: false,
      tasks: [{ id: 't1', label: 'Watch', done: false }],
      keyConcepts: ['useReducer', 'Context'],
      studyNotes: '',
      personalNotes: '[12:40] Discriminated union actions',
      quizQuestions: [],
      quizScore: -1,
      quizAttempts: 0,
    },
  ];
  const entries = buildCourseGlossary(mods);
  assert.equal(entries.length, 3);
  assert.equal(filterCourseGlossary(entries, 'union', 'bookmark').length, 1);
  assert.equal(filterCourseGlossary(entries, 'usereducer', 'concept').length, 1);
});

test('supports up to 700-hour lectures and 3-digit hour timestamps', () => {
  // 700 hours = 42,000 minutes
  const slices120 = buildDayTimeSlices(42000, 120);
  assert.equal(slices120.length, 350);
  assert.equal(slices120[0].startSeconds, 0);
  assert.equal(slices120[349].endSeconds, 42000 * 60);

  const slices60 = buildDayTimeSlices(42000, 60);
  assert.equal(slices60.length, 700);
  assert.equal(slices60[699].endSeconds, 42000 * 60);

  assert.equal(formatMinutesToDuration(42000), '700h');
  assert.equal(formatSecondsToTimestamp(2520000), '700:00:00');

  const chapters = parseYouTubeChaptersText(
    '00:00 Intro\n145:30:00 Deep Dive\n680:15:00 Capstone Project',
    42000
  );
  assert.equal(chapters.length, 3);
  assert.equal(chapters[2].startSeconds, 680 * 3600 + 15 * 60);

  const bookmarks = extractTimestampBookmarks('[680:15:00] Capstone wrap-up');
  assert.equal(bookmarks.length, 1);
  assert.equal(bookmarks[0].timestampLabel, '680:15:00');
});

test('formatCourseStudyPackMarkdown compiles summary, master notes, next steps, and omits locked encrypted notes', () => {
  const md = formatCourseStudyPackMarkdown(
    {
      title: 'Distributed Systems Deep Dive',
      channelName: 'Systems Lab',
      youtubeUrl: 'https://www.youtube.com/watch?v=abc123def45',
      totalDurationMinutes: 600,
      videoSummary: 'Covers Raft consensus, partitioning, and replication guarantees.',
      masterStudyNotes: '- Compare Paxos and Raft leader election\n- Watch split-brain failure modes',
      nextSteps: ['Implement a 3-node Raft log in Go', 'Benchmark write latency under packet loss'],
    },
    [
      {
        id: 'd1',
        courseId: 'c1',
        ownerId: 'u1',
        dayNumber: 1,
        title: 'Leader Election',
        summary: 'Terms and randomized timeouts.',
        startSeconds: 0,
        endSeconds: 3600,
        durationMinutes: 60,
        completed: true,
        tasks: [],
        keyConcepts: ['Raft'],
        studyNotes: '- Election timeout 150-300ms',
        personalNotes: 'Check heartbeat interval.',
        quizQuestions: [],
        quizScore: 100,
        quizAttempts: 1,
      },
      {
        id: 'd2',
        courseId: 'c1',
        ownerId: 'u1',
        dayNumber: 2,
        title: 'Log Replication',
        summary: 'Commit index safety.',
        startSeconds: 3600,
        endSeconds: 7200,
        durationMinutes: 60,
        completed: false,
        tasks: [],
        keyConcepts: ['AppendEntries'],
        studyNotes: '- Majority quorum required',
        personalNotes: 'E2EE:v1:salt123:iv123:encryptedPayloadShouldNotLeak',
        quizQuestions: [],
        quizScore: -1,
        quizAttempts: 0,
      },
    ],
    { includePlainPersonalNotes: true }
  );

  assert.match(md, /# Distributed Systems Deep Dive — Complete Study Pack/);
  assert.match(md, /## Full Video Summary/);
  assert.match(md, /Raft consensus/);
  assert.match(md, /## Master Study Notes/);
  assert.match(md, /## Next Steps & Further Study Roadmap/);
  assert.match(md, /1\. Implement a 3-node Raft log in Go/);
  assert.match(md, /Check heartbeat interval\./);
  assert.doesNotMatch(md, /E2EE:v1:salt123:iv123:encryptedPayloadShouldNotLeak/);
});

test('playback speed scaling compresses 100-hour courses accurately', async () => {
  const { computeEffectiveVideoPaceMinutes, normalizePlaybackSpeed } = await import('./courseMath');
  assert.equal(normalizePlaybackSpeed(1.5), 1.5);
  assert.equal(normalizePlaybackSpeed(99), 2);
  assert.equal(computeEffectiveVideoPaceMinutes(60, 1), 60);
  assert.equal(computeEffectiveVideoPaceMinutes(60, 1.5), 90);
  assert.equal(computeEffectiveVideoPaceMinutes(60, 2), 120);

  const slicesAt15x = buildDayTimeSlices(100 * 60, computeEffectiveVideoPaceMinutes(60, 1.5), 400);
  assert.equal(slicesAt15x.length, 67);
  const slicesAt2x = buildDayTimeSlices(100 * 60, computeEffectiveVideoPaceMinutes(60, 2), 400);
  assert.equal(slicesAt2x.length, 50);
});

test('computeStudyStreak preserves streak across shielded rest days and enforces weekly cap', async () => {
  const { getWeeklyShieldStatus } = await import('./courseMath');
  const logs: StudyLog[] = [
    { id: '1', ownerId: 'u', date: '2026-12-09', courseId: 'c1', courseTitle: 'C1', minutesStudied: 60, tasksCompleted: 1 },
    { id: '2', ownerId: 'u', date: '2026-12-10', courseId: 'c1', courseTitle: 'C1', minutesStudied: 60, tasksCompleted: 1 },
    { id: '3', ownerId: 'u', date: '2026-12-12', courseId: 'c1', courseTitle: 'C1', minutesStudied: 45, tasksCompleted: 1 },
  ];

  // Without a shield on 2026-12-11, streak resets to 1
  const unshielded = computeStudyStreak(logs, '2026-12-12');
  assert.equal(unshielded.streakDays, 1);

  // With rest shield on missed 2026-12-11, all 3 study days bridge continuously
  const shielded = computeStudyStreak(logs, '2026-12-12', ['2026-12-11']);
  assert.equal(shielded.streakDays, 3);
  assert.equal(shielded.dailySeries.find((d) => d.date === '2026-12-11')?.shielded, true);

  const status = getWeeklyShieldStatus(['2026-12-11'], '2026-12-12', 2);
  assert.equal(status.usedLast7Days, 1);
  assert.equal(status.remainingThisWeek, 1);
});

test('computeTimeSpanComparison and offset helpers compute exact spans and differences', async () => {
  const {
    computeTimeSpanComparison,
    formatTimeOffsetDelta,
    computeDurationDeltaLabel,
  } = await import('./courseMath');

  const mods: CourseModule[] = [
    {
      id: 'd1',
      courseId: 'c1',
      ownerId: 'u1',
      dayNumber: 1,
      title: 'Day 1',
      summary: 'Intro',
      startSeconds: 0,
      endSeconds: 4200,
      durationMinutes: 70,
      completed: true,
      tasks: [],
      keyConcepts: [],
      studyNotes: '',
      personalNotes: '',
      quizQuestions: [],
      quizScore: -1,
      quizAttempts: 0,
    },
    {
      id: 'd2',
      courseId: 'c1',
      ownerId: 'u1',
      dayNumber: 2,
      title: 'Day 2',
      summary: 'Core',
      startSeconds: 4200,
      endSeconds: 8400,
      durationMinutes: 70,
      completed: false,
      tasks: [],
      keyConcepts: [],
      studyNotes: '',
      personalNotes: '',
      quizQuestions: [],
      quizScore: -1,
      quizAttempts: 0,
    },
  ];

  const comparison = computeTimeSpanComparison(
    { totalDurationMinutes: 2100, dailyPaceMinutes: 70 },
    mods,
    mods[1],
    60
  );

  assert.equal(comparison.startLabel, '01:10:00');
  assert.equal(comparison.endLabel, '02:20:00');
  assert.equal(comparison.watchedBeforeMinutes, 70);
  assert.equal(comparison.remainingAfterMinutes, 1960);
  assert.equal(comparison.goalDeltaMinutes, 10);
  assert.equal(comparison.goalDeltaLabel, '+10m vs 60m goal');

  const speed15x = comparison.speedComparisons.find((s) => s.speed === 1.5);
  assert.ok(speed15x);
  assert.equal(speed15x.watchMinutes, 47);
  assert.equal(speed15x.savedMinutes, 23);
  assert.equal(speed15x.daysSaved, 10);

  assert.equal(formatTimeOffsetDelta(0), 'Playing now');
  assert.equal(formatTimeOffsetDelta(-4200), '-1h 10m earlier');
  assert.equal(formatTimeOffsetDelta(4200), '+1h 10m ahead');
  assert.equal(computeDurationDeltaLabel(85, 70), '+15m longer');
  assert.equal(computeDurationDeltaLabel(55, 70), '-15m shorter');
  assert.equal(computeDurationDeltaLabel(70, 70), 'Same span');
});

test('segment scrubber and YouTube player command helpers work accurately', async () => {
  const {
    computeSegmentScrubPercent,
    computeSecondsFromScrubPercent,
    buildSegmentQuickMarkers,
    buildYouTubePlayerCommand,
    parseYouTubePlayerMessage,
  } = await import('./courseMath');

  assert.equal(computeSegmentScrubPercent(100, 100, 500), 0);
  assert.equal(computeSegmentScrubPercent(300, 100, 500), 50);
  assert.equal(computeSegmentScrubPercent(900, 100, 500), 100);
  assert.equal(computeSecondsFromScrubPercent(25, 100, 500), 200);

  const markers = buildSegmentQuickMarkers(0, 3600);
  assert.equal(markers.length, 4);
  assert.equal(markers[0].label, 'Start');
  assert.equal(markers[2].seconds, 1800);
  assert.equal(markers[2].timestamp, '30:00');

  const cmd = JSON.parse(buildYouTubePlayerCommand('seekTo', [8400, true]));
  assert.equal(cmd.event, 'command');
  assert.equal(cmd.func, 'seekTo');
  assert.deepEqual(cmd.args, [8400, true]);

  assert.deepEqual(
    parseYouTubePlayerMessage(JSON.stringify({ event: 'infoDelivery', info: { currentTime: 42.5, playerState: 1 } })),
    { currentTime: 42.5, playerState: 1 }
  );
  assert.equal(parseYouTubePlayerMessage('not-json'), null);
});

test('formatTaggedBookmarkLine and extractTimestampBookmarks support Concept, Code, and Review snapshot pins', async () => {
  const { formatTaggedBookmarkLine, extractTimestampBookmarks } = await import('./courseMath');

  const codeLine = formatTaggedBookmarkLine(800, 'Code', 'Reducer dispatch example');
  const defaultReviewLine = formatTaggedBookmarkLine(125, 'Review');
  const plainLine = '[05:10] Classic plain note';

  assert.equal(codeLine, '[13:20] [Code] Reducer dispatch example');
  assert.equal(defaultReviewLine, '[02:05] [Review] Review snapshot at 02:05');

  const parsed = extractTimestampBookmarks(`${codeLine}\n${defaultReviewLine}\n${plainLine}`);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].seconds, 125);
  assert.equal(parsed[0].tag, 'Review');
  assert.equal(parsed[1].seconds, 310);
  assert.equal(parsed[1].tag, undefined);
  assert.equal(parsed[1].note, 'Classic plain note');
  assert.equal(parsed[2].seconds, 800);
  assert.equal(parsed[2].tag, 'Code');
  assert.equal(parsed[2].note, 'Reducer dispatch example');
});

test('resolveSafeThumbnailUrl resolves bundled assets, https URLs, legacy paths, and YouTube fallbacks safely', async () => {
  const { resolveSafeThumbnailUrl } = await import('./courseMath');

  const legacyMap = {
    '/src/assets/images/course_fullstack_typescript_1796904419159.jpg': '/assets/fullstack-abc123.jpg',
  };

  assert.equal(
    resolveSafeThumbnailUrl(
      '/src/assets/images/course_fullstack_typescript_1796904419159.jpg',
      'PkZNo7MFNFg',
      legacyMap
    ),
    '/assets/fullstack-abc123.jpg'
  );
  assert.equal(
    resolveSafeThumbnailUrl('/assets/course-thumb-xyz.jpg', 'PkZNo7MFNFg', legacyMap),
    '/assets/course-thumb-xyz.jpg'
  );
  assert.equal(
    resolveSafeThumbnailUrl('https://i.ytimg.com/vi/PkZNo7MFNFg/hqdefault.jpg', 'PkZNo7MFNFg'),
    'https://i.ytimg.com/vi/PkZNo7MFNFg/hqdefault.jpg'
  );
  assert.equal(
    resolveSafeThumbnailUrl('/assets/../etc/passwd', 'PkZNo7MFNFg'),
    'https://i.ytimg.com/vi/PkZNo7MFNFg/hqdefault.jpg'
  );
  assert.equal(
    resolveSafeThumbnailUrl('javascript:alert(1)', 'PkZNo7MFNFg'),
    'https://i.ytimg.com/vi/PkZNo7MFNFg/hqdefault.jpg'
  );
  assert.equal(resolveSafeThumbnailUrl('javascript:alert(1)'), '');
});

test('removeCourseArtifacts and pruneOrphanedStudyLogs clear deleted course logs and drop tracker completion to 0%', async () => {
  const { removeCourseArtifacts, pruneOrphanedStudyLogs, computeWeeklyGoalAndMilestones } = await import(
    './courseMath'
  );

  const c1 = {
    id: 'course_1',
    completedDays: 2,
    totalDays: 30,
    totalTasks: 90,
    completedTasks: 7,
    quizAverage: 100,
    quizzesTaken: 2,
  };
  const c2 = {
    id: 'course_2',
    completedDays: 1,
    totalDays: 6,
    totalTasks: 18,
    completedTasks: 4,
    quizAverage: 100,
    quizzesTaken: 1,
  };
  const mods = {
    course_1: [],
    course_2: [],
  };
  const logs = [
    {
      id: 'l1',
      ownerId: 'guest',
      date: '2026-12-12',
      courseId: 'course_1',
      courseTitle: 'Course 1',
      minutesStudied: 60,
      tasksCompleted: 3,
    },
    {
      id: 'l2',
      ownerId: 'guest',
      date: '2026-12-12',
      courseId: 'course_2',
      courseTitle: 'Course 2',
      minutesStudied: 45,
      tasksCompleted: 2,
    },
  ];

  const afterFirst = removeCourseArtifacts([c1, c2], mods, logs, 'course_1');
  assert.equal(afterFirst.courses.length, 1);
  assert.deepEqual(afterFirst.removedLogIds, ['l1']);
  assert.equal(afterFirst.studyLogs.length, 1);
  assert.equal(afterFirst.studyLogs[0].courseId, 'course_2');

  const afterAll = removeCourseArtifacts(
    afterFirst.courses,
    afterFirst.modulesByCourse,
    afterFirst.studyLogs,
    'course_2'
  );
  assert.equal(afterAll.courses.length, 0);
  assert.equal(afterAll.studyLogs.length, 0);

  const trackerAfterAll = computeWeeklyGoalAndMilestones(
    afterAll.courses,
    afterAll.modulesByCourse,
    afterAll.studyLogs,
    60,
    '2026-12-12'
  );
  assert.equal(trackerAfterAll.weekly.weeklyPercent, 0);
  assert.equal(trackerAfterAll.weekly.avgTaskCompletionPct, 0);
  assert.equal(trackerAfterAll.weekly.activeDaysThisWeek, 0);

  // Orphaned logs from previously deleted courses are pruned cleanly
  assert.deepEqual(pruneOrphanedStudyLogs([], logs), []);
  assert.deepEqual(
    pruneOrphanedStudyLogs([c2], logs).map((l) => l.id),
    ['l2']
  );
});
