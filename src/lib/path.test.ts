import { describe, expect, it } from 'vitest';
import type { DayPath, PathStep } from '../types/path';
import type { Recurrence, Task } from '../types/task';
import {
  completeTask,
  emptyTaskDraft,
  lockPath,
  markStepDone,
  newDayPath,
  newTask,
  passStep,
  restStep,
  setPathSteps,
  typedStep,
} from '../store/mutations';
import { parseDayPath } from '../store/schemas';
import {
  builderModel,
  currentIndex,
  dayTaskIds,
  nextSuggestion,
  pathRecords,
  pathTotals,
  runModel,
  shouldTick,
  taskStepFor,
  type PathInput,
} from './path';

const TODAY = '2026-11-25'; // a Wednesday
const TOMORROW = '2026-11-26';

let order = 0;
function task(title: string, changes: Partial<Task> = {}): Task {
  order += 1;
  return { ...newTask({ ...emptyTaskDraft(), title }, order, 0), ...changes };
}

const daily: Recurrence = {
  freq: 'daily',
  interval: 1,
  anchor: TODAY,
  mode: 'grid',
  until: null,
  remaining: null,
};

function input(tasks: Task[]): PathInput {
  return { tasks, projects: [], labels: [], settings: null, today: TODAY };
}

function pathOf(steps: PathStep[], changes: Partial<DayPath> = {}): DayPath {
  return { ...newDayPath(TODAY, steps, 0), ...changes };
}

describe('starting a path from the day', () => {
  it("starts today's path from Today's list, earlier dates included, top-level only", () => {
    const walk = task('Walk', { dueDate: TODAY });
    const earlier = task('Return the books', { dueDate: '2026-11-20' });
    const later = task('Pack', { dueDate: TOMORROW });
    const sub = task('Find the card', { dueDate: TODAY, parentId: walk.id });
    const done = task('Done already', { dueDate: TODAY, completedAt: 1 });
    const ids = dayTaskIds('today', input([walk, earlier, later, sub, done]));
    expect(ids).toContain(walk.id);
    expect(ids).toContain(earlier.id);
    expect(ids).not.toContain(later.id);
    expect(ids).not.toContain(sub.id);
    expect(ids).not.toContain(done.id);
  });

  it("starts tomorrow's path from tomorrow's tasks only", () => {
    const today = task('Walk', { dueDate: TODAY });
    const tomorrow = task('Pack', { dueDate: TOMORROW });
    const after = task('Travel', { dueDate: '2026-11-27' });
    expect(dayTaskIds('tomorrow', input([today, tomorrow, after]))).toEqual([tomorrow.id]);
  });

  it('follows the order Today is arranged in', () => {
    const a = task('Alpha', { dueDate: TODAY, order: 2 });
    const b = task('Bravo', { dueDate: TODAY, order: 1 });
    const manual: PathInput = {
      ...input([a, b]),
      settings: {
        theme: 'system',
        views: { today: { groupBy: 'none', sortBy: 'manual', reverse: false } },
        schemaVersion: 1,
        version: 1,
        updatedAt: 0,
      },
    };
    expect(dayTaskIds('today', manual)).toEqual([b.id, a.id]);
  });

  it('offers the day\'s tasks first when adding, then the rest of the library, never twice', () => {
    const walk = task('Walk', { dueDate: TODAY });
    const backlog = task('Fix the bike light');
    const path = pathOf([taskStepFor(walk, 's1')]);
    const model = builderModel('today', path, input([walk, backlog]));
    expect(model.addable).toEqual([{ id: backlog.id, title: 'Fix the bike light', forThisDay: false }]);
    const empty = builderModel('today', null, input([walk, backlog]));
    expect(empty.addable.map((t) => t.forThisDay)).toEqual([true, false]);
    expect(empty.startingCount).toBe(1);
  });
});

describe('running a path', () => {
  const a = task('Write one page', { dueDate: TODAY, firstMove: 'Open the file' });
  const steps = (): PathStep[] => [taskStepFor(a, 's1'), restStep(null, 10), typedStep('Fill the water bottle')];

  it('shows the current step with its first move, and what is ahead', () => {
    const run = runModel(lockPath(pathOf(steps()), 1), [a], TODAY);
    expect(run.current).toMatchObject({ title: 'Write one page', firstMove: 'Open the file', kind: 'task' });
    expect(run.ahead.map((s) => s.title)).toEqual(['Rest', 'Fill the water bottle']);
    expect(run.done).toEqual([]);
  });

  it('Done records the moment and moves on', () => {
    const after = markStepDone(pathOf(steps()), 500, 'Write one page');
    expect(after.steps[0]).toMatchObject({ doneAt: 500 });
    expect(currentIndex(after)).toBe(1);
    expect(after.version).toBe(2);
  });

  it('Not now moves on and writes nothing about the step', () => {
    const before = pathOf(steps());
    const after = passStep(before, 500);
    expect(after.steps).toEqual(before.steps);
    expect(after.cursor).toBe(1);
    // Nothing behind the cursor that wasn't done is shown again, or counted.
    expect(runModel(after, [a], TODAY).done).toEqual([]);
  });

  it('rest is never done — Done on a rest step changes nothing', () => {
    const atRest = passStep(pathOf(steps()), 1);
    expect(markStepDone(atRest, 2)).toBe(atRest);
    expect(runModel(atRest, [a], TODAY).current).toMatchObject({ kind: 'rest', minutes: 10, done: false });
  });

  it('a rest step read back with a doneAt has it stripped', () => {
    const stored = { ...pathOf([]), steps: [{ kind: 'rest', id: 'r', label: null, minutes: 5, doneAt: 9 }] };
    const parsed = parseDayPath(JSON.parse(JSON.stringify(stored)), 'test');
    expect(parsed?.steps[0]).toEqual({ kind: 'rest', id: 'r', label: null, minutes: 5 });
  });

  it('keeps the cursor on the current step when the path is edited', () => {
    const running = passStep(pathOf(steps()), 1); // at the rest
    const [s1, rest, typed] = running.steps as [PathStep, PathStep, PathStep];
    const reordered = setPathSteps(running, [rest, typed, s1], 2);
    expect(reordered.steps[currentIndex(reordered)]?.id).toBe(rest.id);
    const removed = setPathSteps(running, [s1, typed], 3);
    expect(removed.steps[currentIndex(removed)]?.id).toBe(typed.id);
  });

  it('before the run starts, a step moved to the top is the one that comes up', () => {
    const path = lockPath(pathOf(steps()), 1);
    const [s1, rest, typed] = path.steps as [PathStep, PathStep, PathStep];
    const moved = setPathSteps(path, [typed, s1, rest], 2);
    expect(runModel(moved, [a], TODAY).current?.id).toBe(typed.id);
  });

  it('a walked path takes up a step added at the end', () => {
    let path = pathOf(steps());
    path = passStep(passStep(passStep(path, 1), 2), 3);
    expect(runModel(path, [a], TODAY).current).toBeNull();
    const more = setPathSteps(path, [...path.steps, typedStep('Tidy the desk')], 4);
    expect(runModel(more, [a], TODAY).current?.title).toBe('Tidy the desk');
  });

  it('steps over a done step that was moved ahead of the cursor', () => {
    const done = markStepDone(pathOf(steps()), 1); // s1 done, at the rest
    const [s1, rest, typed] = done.steps as [PathStep, PathStep, PathStep];
    const moved = setPathSteps(done, [rest, s1, typed], 2);
    const passed = passStep(moved, 3);
    expect(runModel(passed, [a], TODAY).current?.title).toBe('Fill the water bottle');
  });

  it('a reload lands on the same step: the stored document is the position', () => {
    const path = passStep(pathOf(steps()), 1);
    const reread = parseDayPath(JSON.parse(JSON.stringify(path)), 'test')!;
    expect(runModel(reread, [a], TODAY).current?.id).toBe(path.steps[1]!.id);
  });
});

describe('ticking the real task', () => {
  it('ticks an open task', () => {
    expect(shouldTick(task('A', { dueDate: TODAY }), TODAY)).toBe(true);
  });

  it("doesn't tick what is already done, or a repeat that has moved past the day", () => {
    const done = task('A', { completedAt: 5 });
    expect(shouldTick(done, TODAY)).toBe(false);
    const repeat = task('Walk', { dueDate: TODAY, recurrence: daily });
    const movedOn = completeTask(repeat, 1, TODAY);
    expect(movedOn.dueDate).toBe(TOMORROW);
    expect(shouldTick(movedOn, TODAY)).toBe(false);
    expect(shouldTick(undefined, TODAY)).toBe(false);
  });

  it('marks a step whose task was ticked elsewhere, so Done just moves on', () => {
    const walk = task('Walk', { dueDate: TODAY, completedAt: 3 });
    const run = runModel(pathOf([taskStepFor(walk, 's1')]), [walk], TODAY);
    expect(run.current?.alreadyTicked).toBe(true);
  });
});

describe('the end and the record', () => {
  it('offers the next open task from Today that the path did not hold', () => {
    const a = task('In the path', { dueDate: TODAY });
    const b = task('Not in it', { dueDate: TODAY });
    expect(nextSuggestion(pathOf([taskStepFor(a, 's1')]), input([a, b]))).toEqual({
      id: b.id,
      title: 'Not in it',
    });
    expect(nextSuggestion(pathOf([taskStepFor(a, 's1'), taskStepFor(b, 's2')]), input([a, b]))).toBeNull();
  });

  it('a past path reads as it did that day, even after a rename', () => {
    const a = task('Old name', { dueDate: '2026-11-24' });
    const past = markStepDone({ ...pathOf([taskStepFor(a, 's1')]), date: '2026-11-24' }, 1);
    const renamed = { ...a, title: 'New name' };
    expect(runModel(past, [renamed], TODAY).done[0]?.title).toBe('Old name');
  });

  it('records what happened and never what did not', () => {
    const a = task('Wrote a page');
    const done = markStepDone({ ...pathOf([taskStepFor(a, 's1'), typedStep('Stretch')]), date: '2026-11-24' }, 1);
    const quiet = passStep({ ...pathOf([typedStep('Run')]), date: '2026-11-23' }, 1);
    const records = pathRecords([quiet, done], TODAY);
    expect(records).toEqual([{ date: '2026-11-24', heading: 'Tuesday · 24 Nov', done: ['Wrote a page'] }]);
  });

  it('totals only go up: a quiet day adds nothing and takes nothing away', () => {
    const a = task('A');
    const one = lockPath(markStepDone(pathOf([taskStepFor(a, 's1')]), 1), 1);
    const quiet = lockPath({ ...pathOf([typedStep('Run')]), date: TOMORROW }, 1);
    expect(pathTotals([one])).toEqual({ locked: 1, stepsDone: 1 });
    expect(pathTotals([one, quiet])).toEqual({ locked: 2, stepsDone: 1 });
  });

  it('locking keeps the first moment', () => {
    const locked = lockPath(pathOf([]), 10);
    expect(lockPath(locked, 20).lockedAt).toBe(10);
  });
});
