import test from 'node:test';
import assert from 'node:assert/strict';
import type { Course, CourseModule, StudyLog } from '../types/course';
import {
  getTodaysPlanPreview,
  getTopCoursesPreview,
  getTrackerPreviewSummary,
} from './headerPreviews';

function makeCourse(id: string, title: string, completedDays: number, totalDays: number): Course {
  return {
    id,
    ownerId: 'guest',
    title,
    category: 'Systems',
    youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    youtubeVideoId: 'dQw4w9WgXcQ',
    thumbnailUrl: '',
    channelName: 'Tech',
    totalDurationMinutes: totalDays * 60,
    dailyPaceMinutes: 60,
    totalDays,
    completedDays,
    completedTasks: completedDays * 2,
    totalTasks: totalDays * 2,
    quizAverage: 90,
    quizzesTaken: 1,
    status: 'active',
    createdAt: '2026-12-01',
  };
}

function makeModule(
  id: string,
  courseId: string,
  dayNumber: number,
  completed: boolean
): CourseModule {
  return {
    id,
    courseId,
    ownerId: 'guest',
    dayNumber,
    title: `Day ${dayNumber} Lesson`,
    startSeconds: (dayNumber - 1) * 3600,
    endSeconds: dayNumber * 3600,
    durationMinutes: 60,
    completed,
    summary: 'Summary',
    keyConcepts: ['Point 1'],
    studyNotes: 'Study notes',
    tasks: [
      { id: `${id}-t1`, label: 'Watch video', done: completed },
      { id: `${id}-t2`, label: 'Write notes', done: false },
    ],
    quizQuestions: [],
    quizScore: -1,
    quizAttempts: 0,
    personalNotes: '',
  };
}

test('getTopCoursesPreview limits to top 3 and prioritizes active courses first', () => {
  const c1 = makeCourse('c1', 'Finished Course', 4, 4);
  const c2 = makeCourse('c2', 'Distributed Systems', 1, 5);
  const c3 = makeCourse('c3', 'Compiler Engineering', 2, 6);
  const c4 = makeCourse('c4', 'WebGPU Shaders', 0, 3);

  const mods: Record<string, CourseModule[]> = {
    c1: [
      makeModule('m1', 'c1', 1, true),
      makeModule('m2', 'c1', 2, true),
      makeModule('m3', 'c1', 3, true),
      makeModule('m4', 'c1', 4, true),
    ],
    c2: [makeModule('m21', 'c2', 1, true), makeModule('m22', 'c2', 2, false)],
    c3: [makeModule('m31', 'c3', 1, true), makeModule('m32', 'c3', 2, true), makeModule('m33', 'c3', 3, false)],
    c4: [makeModule('m41', 'c4', 1, false)],
  };

  const top3 = getTopCoursesPreview([c1, c2, c3, c4], mods, 3);
  assert.equal(top3.length, 3);
  assert.deepEqual(
    top3.map((c) => c.id),
    ['c2', 'c3', 'c4']
  );
  assert.equal(top3[0].nextDayNumber, 2);
});

test('getTodaysPlanPreview returns 2 to 3 upcoming uncompleted daily items across courses', () => {
  const c1 = makeCourse('c1', 'Algorithms', 1, 4);
  const c2 = makeCourse('c2', 'Linear Algebra', 0, 3);
  const mods: Record<string, CourseModule[]> = {
    c1: [
      makeModule('a1', 'c1', 1, true),
      makeModule('a2', 'c1', 2, false),
      makeModule('a3', 'c1', 3, false),
    ],
    c2: [makeModule('b1', 'c2', 1, false), makeModule('b2', 'c2', 2, false)],
  };

  const plan = getTodaysPlanPreview([c1, c2], mods, 3);
  assert.equal(plan.length, 3);
  assert.equal(plan[0].courseId, 'c1');
  assert.equal(plan[0].dayNumber, 2);
  assert.equal(plan[1].courseId, 'c2');
  assert.equal(plan[1].dayNumber, 1);
  assert.equal(plan[2].courseId, 'c1');
  assert.equal(plan[2].dayNumber, 3);
});

test('getTrackerPreviewSummary returns accurate completion percentage and streak stats', () => {
  const c1 = makeCourse('c1', 'Course A', 2, 4);
  const c2 = makeCourse('c2', 'Course B', 2, 4);
  const mods: Record<string, CourseModule[]> = {
    c1: [
      makeModule('m1', 'c1', 1, true),
      makeModule('m2', 'c1', 2, true),
      makeModule('m3', 'c1', 3, false),
      makeModule('m4', 'c1', 4, false),
    ],
    c2: [
      makeModule('n1', 'c2', 1, true),
      makeModule('n2', 'c2', 2, true),
      makeModule('n3', 'c2', 3, false),
      makeModule('n4', 'c2', 4, false),
    ],
  };
  const logs: StudyLog[] = [
    {
      id: 'l1',
      ownerId: 'guest',
      date: '2026-12-11',
      courseId: 'c1',
      courseTitle: 'Course A',
      minutesStudied: 45,
      tasksCompleted: 2,
    },
  ];

  const summary = getTrackerPreviewSummary([c1, c2], mods, logs, 60, '2026-12-11');
  assert.equal(summary.completedDays, 4);
  assert.equal(summary.totalDays, 8);
  assert.equal(summary.overallCompletionPct, 50);
  assert.equal(summary.todayMinutes, 45);
  assert.equal(summary.todayGoalPct, 75);
  assert.equal(summary.streakDays, 1);
});
