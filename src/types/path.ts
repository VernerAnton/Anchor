/**
 * A path: a short ordered list of what you'll do, built for one day, locked
 * in, and run one step at a time. The plan is `handover/path.md`.
 *
 * It sits on top of the task library rather than inside it. A task step points
 * at a task; ticking the step ticks the task. Typed and rest steps exist only
 * here and never reach the task list.
 *
 * What the document stores is what happened — a step's `doneAt` — and where
 * the run is (`cursor`). There is no "skipped" and no "missed": "Not now"
 * moves the cursor and writes nothing about the step it passed.
 *
 * One document per date, so tomorrow's path can be built while today's runs,
 * and a past date's document is the record of that day.
 */

/** Paths are built for today, or for tomorrow the night before. */
export type PathDay = 'today' | 'tomorrow';

/** A step that points at a task. Done ticks the real task. */
export interface TaskStep {
  kind: 'task';
  id: string;
  taskId: string;
  /**
   * The task's title when the step was added (refreshed when it's done), so a
   * past path still reads as it did that day after the task is renamed.
   */
  title: string;
  doneAt: number | null;
}

/** "Fill the water bottle" — a step that exists only in this path. It is its own first move. */
export interface TypedStep {
  kind: 'typed';
  id: string;
  text: string;
  doneAt: number | null;
}

/**
 * "Rest", "Shower, eat". Never tickable: you move past it with Continue, any
 * time, countdown or not. That's enforced here — a rest step has no `doneAt`,
 * and `never` means no code can give it one.
 */
export interface RestStep {
  kind: 'rest';
  id: string;
  /** `null` reads as plain "Rest". */
  label: string | null;
  /** Length for the quiet countdown; `null` is no countdown at all. */
  minutes: number | null;
  doneAt?: never;
}

export type PathStep = TaskStep | TypedStep | RestStep;

/** The steps that can be done — everything but rest. */
export type DoableStep = TaskStep | TypedStep;

export interface DayPath {
  /** YYYY-MM-DD — the day it's for, and the document's id. */
  date: string;
  steps: PathStep[];
  /** When it was locked in. `null` is a path still being built. */
  lockedAt: number | null;
  /** Which step is current. `steps.length` means the path has been walked to its end. */
  cursor: number;
  schemaVersion: number;
  version: number;
  updatedAt: number;
}
