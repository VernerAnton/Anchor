import type { DayPath, PathDay, PathStep, TaskStep } from '../types/path';
import type { Label, Project, Task } from '../types/task';
import type { Settings } from '../types/settings';
import { addDays } from './dates';
import { fullDateLabel, headingDateLabel } from './dateLabels';
import { buildList } from './views';
import { bySmart } from './sorting';
import { currentIndex, isDone, isFinished, shouldTick } from './pathCursor';

/**
 * The path, as data: which step is current, what a step shows, what a day's
 * path starts from, and the record. Pure — the screens render what comes back.
 *
 * The one rule that shapes everything here: a path stores what happened
 * (`doneAt`) and where the run is (`cursor`), never what didn't happen. A step
 * passed with "Not now" carries no mark; it is simply behind the cursor. So
 * nothing in this file can produce "3 of 5", "left over", or a count that a
 * quiet day makes go down.
 */

export type { PathDay };

export interface PathInput {
  tasks: readonly Task[];
  projects: readonly Project[];
  labels: readonly Label[];
  settings: Settings | null;
  today: string;
}

export function dateFor(day: PathDay, today: string): string {
  return day === 'today' ? today : addDays(today, 1);
}

// The run's position lives in ./pathCursor, which the mutations share.
export { currentIndex, cursorAfterEdit, isDone, isFinished, shouldTick } from './pathCursor';

// ── What a step shows ──────────────────────────────────────────────────────

export interface StepView {
  id: string;
  kind: PathStep['kind'];
  /** What the step is. A rest step with no label reads "Rest". */
  title: string;
  /** The task's first move, large on the run screen. Typed steps are their own. */
  firstMove: string | null;
  /** Rest only: the countdown's length. */
  minutes: number | null;
  /** Task steps: the task, if it still exists. */
  taskId: string | null;
  /** A task step whose task was already ticked elsewhere: Done just moves on. */
  alreadyTicked: boolean;
  done: boolean;
}

function stepView(step: PathStep, path: DayPath, lookup: Map<string, Task>, today: string): StepView {
  const base = { id: step.id, kind: step.kind, firstMove: null, minutes: null, taskId: null, alreadyTicked: false };
  switch (step.kind) {
    case 'typed':
      return { ...base, title: step.text, done: step.doneAt !== null };
    case 'rest':
      return { ...base, title: step.label ?? 'Rest', minutes: step.minutes, done: false };
    case 'task': {
      const task = lookup.get(step.taskId);
      // A day still ahead follows the library; a day gone by reads as it did.
      const live = task !== undefined && path.date >= today;
      return {
        ...base,
        title: live ? task.title : step.title,
        firstMove: live ? task.firstMove : null,
        taskId: task ? task.id : null,
        alreadyTicked: step.doneAt === null && task !== undefined && !shouldTick(task, path.date),
        done: step.doneAt !== null,
      };
    }
  }
}

// ── Running ────────────────────────────────────────────────────────────────

export interface RunModel {
  date: string;
  /** The step that's up; `null` once the path is walked. */
  current: StepView | null;
  /** Done steps, in path order. They recede; nothing else from behind is shown. */
  done: StepView[];
  /** What's still ahead, small. */
  ahead: StepView[];
}

export function runModel(path: DayPath, tasks: readonly Task[], today: string): RunModel {
  const lookup = new Map(tasks.map((task) => [task.id, task]));
  const views = path.steps.map((step) => stepView(step, path, lookup, today));
  const index = currentIndex(path);
  return {
    date: path.date,
    current: views[index] ?? null,
    done: views.filter((view) => view.done),
    ahead: views.slice(index + 1).filter((view) => !view.done),
  };
}

/**
 * "What next?" at the end of a path: the next open task from Today that the
 * path didn't hold. An offer, never pushed — `null` when there's nothing.
 */
export function nextSuggestion(path: DayPath, input: PathInput): { id: string; title: string } | null {
  const inPath = new Set(path.steps.flatMap((step) => (step.kind === 'task' ? [step.taskId] : [])));
  const lookup = new Map(input.tasks.map((task) => [task.id, task]));
  const next = dayTaskIds('today', input).find((id) => !inPath.has(id));
  const task = next === undefined ? undefined : lookup.get(next);
  return task ? { id: task.id, title: task.title } : null;
}

// ── Building ───────────────────────────────────────────────────────────────

/**
 * The open tasks on a day, in the order you already arranged them: Today's
 * list (its sort and grouping) for today, tomorrow's section of Upcoming for
 * tomorrow. Top-level rows only — subtasks travel with their task. A task
 * that grouping shows twice is listed once.
 */
export function dayTaskIds(day: PathDay, input: PathInput): string[] {
  const { tasks, projects, labels, settings, today } = input;
  const list =
    day === 'today'
      ? buildList({ selection: { kind: 'today' }, tasks, projects, labels, today, options: settings?.views.today })
      : buildList({
          selection: { kind: 'upcoming' },
          tasks,
          projects,
          labels,
          today,
          options: settings?.views.upcoming,
        });
  const date = dateFor(day, today);
  const sections = day === 'today' ? list.sections : list.sections.filter((section) => section.key === date);
  const ids = sections.flatMap((section) => section.rows.map((row) => row.id));
  return [...new Set(ids)];
}

export function taskStepFor(task: Task, id: string): TaskStep {
  return { kind: 'task', id, taskId: task.id, title: task.title, doneAt: null };
}

/** A step moved up (-1) or down (+1) one place. Off either end, the list is unchanged. */
export function moveStepBy(steps: readonly PathStep[], id: string, delta: -1 | 1): PathStep[] {
  const from = steps.findIndex((step) => step.id === id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= steps.length) return [...steps];
  const next = [...steps];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

/** A rest's countdown as "9:05". Stops at "0:00" — running over isn't anything. */
export function countdownText(remainingMs: number): string {
  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export interface BuilderRow extends StepView {
  /** The step that's up, on a locked path for today. */
  now: boolean;
  /** Whether Up and Down have anywhere to go. */
  first: boolean;
  last: boolean;
  /** "Rest · 10 min", "Task" — what kind of step, in words. */
  kindLabel: string;
}

export interface AddableTask {
  id: string;
  title: string;
  /** On this day's list, or elsewhere in the library. */
  forThisDay: boolean;
}

export interface BuilderModel {
  day: PathDay;
  date: string;
  /** "Today" or "Tomorrow". */
  heading: string;
  /** "Sunday 29 Nov". */
  dateLabel: string;
  /** `null` until a path exists for this date. */
  rows: BuilderRow[] | null;
  locked: boolean;
  /** How many of the day's open tasks a new path would start with. */
  startingCount: number;
  /** Locked, for today, with something still to do. */
  runnable: boolean;
  /** It has been started: the run button says Resume. */
  started: boolean;
  /** Walked to its end. */
  finished: boolean;
  /** Clearing would remove nothing that happened. */
  clearable: boolean;
  addable: AddableTask[];
}

function kindLabel(step: StepView): string {
  if (step.kind === 'task') return 'Task';
  if (step.kind === 'typed') return 'Step';
  return step.minutes === null ? 'Rest' : `Rest · ${step.minutes} min`;
}

export function builderModel(day: PathDay, path: DayPath | null, input: PathInput): BuilderModel {
  const { tasks, today } = input;
  const date = dateFor(day, today);
  const lookup = new Map(tasks.map((task) => [task.id, task]));
  const dayIds = dayTaskIds(day, input);
  const index = path ? currentIndex(path) : 0;
  const locked = path !== null && path.lockedAt !== null;
  const rows = path
    ? path.steps.map((step, i) => {
        const view = stepView(step, path, lookup, today);
        return {
          ...view,
          now: locked && day === 'today' && i === index,
          first: i === 0,
          last: i === path.steps.length - 1,
          kindLabel: kindLabel(view),
        };
      })
    : null;

  const taken = new Set(path?.steps.flatMap((step) => (step.kind === 'task' ? [step.taskId] : [])) ?? []);
  const dayIdSet = new Set(dayIds);
  const others = tasks
    .filter((task) => !task.archived && task.completedAt === null && task.parentId === null && !dayIdSet.has(task.id))
    .sort(bySmart)
    .map((task) => task.id);
  const addable = [...dayIds, ...others]
    .filter((id) => !taken.has(id))
    .flatMap((id) => {
      const task = lookup.get(id);
      return task ? [{ id, title: task.title, forThisDay: dayIdSet.has(id) }] : [];
    });

  const finished = path !== null && path.steps.length > 0 && isFinished(path);
  return {
    day,
    date,
    heading: day === 'today' ? 'Today' : 'Tomorrow',
    dateLabel: fullDateLabel(date, today),
    rows,
    locked,
    startingCount: dayIds.length,
    runnable: locked && day === 'today' && !finished && (path?.steps.length ?? 0) > 0,
    started: path !== null && (path.cursor > 0 || path.steps.some(isDone)),
    finished,
    clearable: path !== null && !path.steps.some(isDone),
    addable,
  };
}

// ── The record ─────────────────────────────────────────────────────────────

export interface PathRecord {
  date: string;
  heading: string;
  /** What was done that day, in path order. Only that. */
  done: string[];
}

/**
 * Past paths, newest first, as what happened: the steps that were done. A day
 * whose path saw nothing done doesn't appear at all — there's nothing to
 * record, and listing it would be listing a gap.
 */
export function pathRecords(paths: readonly DayPath[], today: string): PathRecord[] {
  return paths
    .filter((path) => path.date < today)
    .map((path) => ({
      date: path.date,
      heading: headingDateLabel(path.date, today),
      done: path.steps.flatMap((step) =>
        step.kind === 'task' && step.doneAt !== null
          ? [step.title]
          : step.kind === 'typed' && step.doneAt !== null
            ? [step.text]
            : [],
      ),
    }))
    .filter((record) => record.done.length > 0)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

export interface PathTotals {
  /** Paths locked in, ever. */
  locked: number;
  /** Steps done on any path, ever. */
  stepsDone: number;
}

/** Running totals. Both only ever go up: a quiet day adds nothing and takes nothing away. */
export function pathTotals(paths: readonly DayPath[]): PathTotals {
  return {
    locked: paths.filter((path) => path.lockedAt !== null).length,
    stepsDone: paths.reduce((sum, path) => sum + path.steps.filter(isDone).length, 0),
  };
}
