import type { Course, CourseModule, StudyLog } from '../types/course';
import { computeStudyStreak } from './courseMath';

export interface TopCoursePreviewItem {
  id: string;
  title: string;
  category: string;
  percentComplete: number;
  completedDays: number;
  totalDays: number;
  nextDayNumber: number;
  dailyPaceMinutes: number;
  isFinished: boolean;
}

export interface TodaysPlanPreviewItem {
  courseId: string;
  courseTitle: string;
  category: string;
  moduleId: string;
  dayNumber: number;
  title: string;
  durationMinutes: number;
  tasksDone: number;
  tasksTotal: number;
}

export interface TrackerPreviewSummary {
  overallCompletionPct: number;
  completedDays: number;
  totalDays: number;
  todayMinutes: number;
  dailyGoalMinutes: number;
  todayGoalPct: number;
  streakDays: number;
  activeCoursesCount: number;
  completedCoursesCount: number;
}

export function getTopCoursesPreview(
  courses: Course[],
  modulesByCourse: Record<string, CourseModule[]>,
  limit = 3
): TopCoursePreviewItem[] {
  const mapped = courses.map((course, idx) => {
    const mods = modulesByCourse[course.id];
    const completedDays = mods ? mods.filter((m) => m.completed).length : course.completedDays;
    const totalDays = mods && mods.length > 0 ? mods.length : course.totalDays;
    const completedTasks = mods
      ? mods.reduce((s, m) => s + m.tasks.filter((t) => t.done).length, 0)
      : course.completedTasks;
    const totalTasks = mods
      ? mods.reduce((s, m) => s + m.tasks.length, 0)
      : course.totalTasks;

    const dayPct = totalDays > 0 ? completedDays / totalDays : 0;
    const taskPct = totalTasks > 0 ? completedTasks / totalTasks : 0;
    const percentComplete = Math.min(100, Math.round((dayPct * 0.6 + taskPct * 0.4) * 100));
    const isFinished = totalDays > 0 && completedDays >= totalDays;
    const nextDayNumber = Math.max(1, Math.min(Math.max(1, totalDays), completedDays + 1));

    return {
      idx,
      item: {
        id: course.id,
        title: course.title,
        category: course.category,
        percentComplete,
        completedDays,
        totalDays,
        nextDayNumber,
        dailyPaceMinutes: course.dailyPaceMinutes,
        isFinished,
      },
    };
  });

  // Prioritize active (in-progress) courses first while keeping original order inside tiers
  mapped.sort((a, b) => {
    if (a.item.isFinished !== b.item.isFinished) {
      return a.item.isFinished ? 1 : -1;
    }
    return a.idx - b.idx;
  });

  return mapped.slice(0, Math.max(0, limit)).map((entry) => entry.item);
}

export function getTodaysPlanPreview(
  courses: Course[],
  modulesByCourse: Record<string, CourseModule[]>,
  limit = 3
): TodaysPlanPreviewItem[] {
  const items: TodaysPlanPreviewItem[] = [];

  for (const course of courses) {
    const mods = modulesByCourse[course.id] || [];
    const nextMod = mods.find((m) => !m.completed);
    if (!nextMod) continue;

    items.push({
      courseId: course.id,
      courseTitle: course.title,
      category: course.category,
      moduleId: nextMod.id,
      dayNumber: nextMod.dayNumber,
      title: nextMod.title,
      durationMinutes: nextMod.durationMinutes,
      tasksDone: nextMod.tasks.filter((t) => t.done).length,
      tasksTotal: nextMod.tasks.length,
    });

    if (items.length >= limit) break;
  }

  // If fewer than limit courses have uncompleted modules, pull subsequent upcoming modules from active courses
  if (items.length < limit) {
    for (const course of courses) {
      const mods = modulesByCourse[course.id] || [];
      const upcoming = mods.filter((m) => !m.completed).slice(1);
      for (const mod of upcoming) {
        if (items.length >= limit) break;
        items.push({
          courseId: course.id,
          courseTitle: course.title,
          category: course.category,
          moduleId: mod.id,
          dayNumber: mod.dayNumber,
          title: mod.title,
          durationMinutes: mod.durationMinutes,
          tasksDone: mod.tasks.filter((t) => t.done).length,
          tasksTotal: mod.tasks.length,
        });
      }
      if (items.length >= limit) break;
    }
  }

  return items;
}

export function getTrackerPreviewSummary(
  courses: Course[],
  modulesByCourse: Record<string, CourseModule[]>,
  studyLogs: StudyLog[],
  dailyGoalMinutes: number,
  todayIso: string
): TrackerPreviewSummary {
  let totalDays = 0;
  let completedDays = 0;
  let completedCoursesCount = 0;

  for (const course of courses) {
    const mods = modulesByCourse[course.id];
    const cDays = mods ? mods.filter((m) => m.completed).length : course.completedDays;
    const tDays = mods && mods.length > 0 ? mods.length : course.totalDays;
    completedDays += cDays;
    totalDays += tDays;
    if (tDays > 0 && cDays >= tDays) {
      completedCoursesCount += 1;
    }
  }

  const overallCompletionPct =
    totalDays > 0 ? Math.min(100, Math.round((completedDays / totalDays) * 100)) : 0;
  const streak = computeStudyStreak(studyLogs, todayIso);
  const safeGoal = Math.max(15, dailyGoalMinutes);
  const todayGoalPct = Math.min(100, Math.round((streak.todayMinutes / safeGoal) * 100));

  return {
    overallCompletionPct,
    completedDays,
    totalDays,
    todayMinutes: streak.todayMinutes,
    dailyGoalMinutes: safeGoal,
    todayGoalPct,
    streakDays: streak.streakDays,
    activeCoursesCount: Math.max(0, courses.length - completedCoursesCount),
    completedCoursesCount,
  };
}
