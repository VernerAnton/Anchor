import type { DayPath, PathStep } from '../types/path';
import type { Task } from '../types/task';

/**
 * Where a path's run is. Kept apart from the rest of the path logic because
 * the mutations need it too, and the rest reaches into the list views — which
 * reach into the mutations. No imports beyond types, so no loop.
 */

export const isDone = (step: PathStep) => step.kind !== 'rest' && step.doneAt !== null;

/**
 * The step that's up: the first not-done step at or after the cursor. The
 * cursor is a lower bound rather than an exact position, so a done step that
 * ends up ahead of it — moved there while editing a running path — is stepped
 * over instead of being offered again. `steps.length` when the path is walked.
 */
export function currentIndex(path: DayPath): number {
  for (let i = Math.max(0, path.cursor); i < path.steps.length; i++) {
    if (!isDone(path.steps[i]!)) return i;
  }
  return path.steps.length;
}

export function isFinished(path: DayPath): boolean {
  return currentIndex(path) >= path.steps.length;
}

/**
 * Where the cursor belongs after the steps are edited. Once the run has
 * started, it stays on the step that was current, wherever it moved to. If that step was removed, the cursor
 * stays at the same place in the list, so the next step comes up. On a walked
 * path, a step added at the end becomes the one that's up.
 */
export function cursorAfterEdit(path: DayPath, steps: readonly PathStep[]): number {
  // Not started: whatever is first is what's up. Following the old first step
  // would put the cursor past a step moved above it, and the run would skip it.
  if (path.cursor === 0) return 0;
  const index = currentIndex(path);
  const currentId = path.steps[index]?.id;
  const moved = currentId === undefined ? -1 : steps.findIndex((step) => step.id === currentId);
  if (moved >= 0) return moved;
  return Math.min(index, steps.length);
}

/**
 * Whether Done on this task step should tick the task itself. Not when it's
 * already done — ticked in Today, say, or on another device — and not when a
 * repeating task has already moved on past this day: ticking it again would
 * push it a second occurrence ahead for one piece of work.
 */
export function shouldTick(task: Task | undefined, date: string): task is Task {
  if (!task || task.archived || task.completedAt !== null) return false;
  if (task.recurrence !== null && task.dueDate !== null && task.dueDate > date) return false;
  return true;
}
