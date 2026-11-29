import { useEffect, useRef, useState, type FormEvent, type Ref } from 'react';
import type { BuilderModel, BuilderRow, PathRecord, PathTotals } from '../lib/path';
import { selectionHref } from '../lib/selection';

interface Props {
  model: BuilderModel;
  records: PathRecord[];
  totals: PathTotals;
  onOpenMenu: (() => void) | null;
  menuButtonRef: Ref<HTMLButtonElement>;
  headingRef: Ref<HTMLHeadingElement>;
  onStart(): void;
  onAddTask(taskId: string): void;
  onAddTyped(text: string): void;
  onAddRest(label: string | null, minutes: number | null): void;
  onMove(stepId: string, delta: -1 | 1): void;
  onRemove(stepId: string): void;
  onFirstMove(taskId: string, firstMove: string | null): void;
  onLock(): void;
  onRun(): void;
  onClear(): void;
}

const DAYS = [
  { day: 'today', label: 'Today' },
  { day: 'tomorrow', label: 'Tomorrow' },
] as const;

/**
 * Building a day's path: start from the day's tasks, then remove, add and
 * reorder, and lock it in. Editable after locking — it's your plan — but
 * locking is the deliberate "decided" moment.
 */
export function PathScreen(props: Props) {
  const { model } = props;
  const [confirmingClear, setConfirmingClear] = useState(false);
  const dayWord = model.day === 'today' ? 'today' : 'tomorrow';

  return (
    <section className="list-panel path-screen" aria-labelledby="list-heading">
      <header className="list-panel__header">
        {props.onOpenMenu && (
          <button
            type="button"
            className="button"
            ref={props.menuButtonRef}
            onClick={props.onOpenMenu}
            aria-controls="sidebar"
          >
            Menu
          </button>
        )}
        <h1 id="list-heading" className="list-panel__title" tabIndex={-1} ref={props.headingRef}>
          Path
        </h1>
      </header>

      <nav className="path-days" aria-label="Which day">
        <ul className="path-days__list">
          {DAYS.map(({ day, label }) => (
            <li key={day}>
              <a
                className="path-days__link"
                href={selectionHref({ kind: 'path', day })}
                aria-current={model.day === day ? 'page' : undefined}
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <section className="path-screen__day" aria-labelledby="path-day-heading">
        <h2 id="path-day-heading" className="path-screen__heading">
          {model.heading} <span className="path-screen__date">{model.dateLabel}</span>
        </h2>

        {model.rows === null ? (
          <div className="path-screen__start">
            <p className="list-panel__message">
              A short list of what you’ll do {dayWord}, run one step at a time.{' '}
              {model.startingCount > 0
                ? `It starts with ${dayWord}’s ${model.startingCount === 1 ? 'task' : `${model.startingCount} tasks`}, in the order you’ve arranged them — then take out, add and reorder.`
                : `Nothing is due ${dayWord}, so it starts empty — add what you’ll do.`}
            </p>
            <button type="button" className="button button--primary" onClick={props.onStart}>
              Build {dayWord}’s path
            </button>
          </div>
        ) : (
          <>
            <PathStatus model={model} onLock={props.onLock} onRun={props.onRun} />

            {model.rows.length === 0 ? (
              <p className="list-panel__message">No steps yet. Add some below.</p>
            ) : (
              <ol className="path-steps">
                {model.rows.map((row) => (
                  <StepRow
                    key={row.id}
                    row={row}
                    onMove={props.onMove}
                    onRemove={props.onRemove}
                    onFirstMove={props.onFirstMove}
                  />
                ))}
              </ol>
            )}

            <AddSteps model={model} onAddTask={props.onAddTask} onAddTyped={props.onAddTyped} onAddRest={props.onAddRest} />

            {model.clearable && (
              <div className="path-screen__clear">
                {confirmingClear ? (
                  <span className="delete-confirm delete-confirm--inline" role="group" aria-label="Clear this path?">
                    <span className="delete-confirm__text">Clear this path? Your tasks stay as they are.</span>
                    <button
                      type="button"
                      className="button"
                      onClick={() => {
                        setConfirmingClear(false);
                        props.onClear();
                      }}
                    >
                      Clear
                    </button>
                    <button type="button" className="button" onClick={() => setConfirmingClear(false)}>
                      Keep it
                    </button>
                  </span>
                ) : (
                  <button type="button" className="button" onClick={() => setConfirmingClear(true)}>
                    Clear this path…
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {(props.records.length > 0 || props.totals.locked > 0) && (
        <section className="path-record" aria-labelledby="path-record-heading">
          <h2 id="path-record-heading" className="path-screen__heading">
            Earlier paths
          </h2>
          <p className="path-record__totals">
            {props.totals.locked === 1 ? '1 path locked in' : `${props.totals.locked} paths locked in`}
            {' · '}
            {props.totals.stepsDone === 1 ? '1 step done' : `${props.totals.stepsDone} steps done`}
          </p>
          {props.records.length > 0 && (
            <ul className="path-record__list">
              {props.records.map((record) => (
                <li key={record.date} className="path-record__day">
                  <h3 className="path-record__date">{record.heading}</h3>
                  <ul className="path-record__steps">
                    {record.done.map((title, i) => (
                      <li key={i}>{title}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </section>
  );
}

function PathStatus({ model, onLock, onRun }: { model: BuilderModel; onLock(): void; onRun(): void }) {
  const hasSteps = (model.rows?.length ?? 0) > 0;
  let text: string;
  if (!model.locked) text = 'Not locked in yet. Change anything, then lock it in when it’s decided.';
  else if (model.day === 'tomorrow') text = 'Locked in. It runs tomorrow, and you can still change it.';
  else if (model.finished) text = 'That’s the path. Add a step to keep going.';
  else text = 'Locked in.';

  return (
    <div className="path-status">
      <p className="path-status__text" role="status">
        {text}
      </p>
      {!model.locked && hasSteps && (
        <button type="button" className="button button--primary" onClick={onLock}>
          {model.day === 'today' ? 'Lock in and start' : 'Lock in'}
        </button>
      )}
      {model.runnable && (
        <button type="button" className="button button--primary" onClick={onRun}>
          {model.started ? 'Resume the path' : 'Start the path'}
        </button>
      )}
    </div>
  );
}

function StepRow({
  row,
  onMove,
  onRemove,
  onFirstMove,
}: {
  row: BuilderRow;
  onMove(stepId: string, delta: -1 | 1): void;
  onRemove(stepId: string): void;
  onFirstMove(taskId: string, firstMove: string | null): void;
}) {
  const classes = ['path-step'];
  if (row.done) classes.push('path-step--done');
  if (row.now) classes.push('path-step--now');

  return (
    <li className={classes.join(' ')} aria-current={row.now ? 'step' : undefined}>
      <div className="path-step__main">
        <span className="path-step__kind">{row.kindLabel}</span>
        <span className="path-step__title">{row.title}</span>
        {row.done && <span className="path-step__state">Done</span>}
        {row.now && <span className="path-step__state">Up now</span>}
      </div>
      <div className="path-step__actions">
        <button
          type="button"
          className="button"
          disabled={row.first}
          onClick={() => onMove(row.id, -1)}
          aria-label={`Move ${row.title} up`}
        >
          Up
        </button>
        <button
          type="button"
          className="button"
          disabled={row.last}
          onClick={() => onMove(row.id, 1)}
          aria-label={`Move ${row.title} down`}
        >
          Down
        </button>
        {/* What's been done is part of the record; only what hasn't can come out. */}
        {!row.done && (
          <button
            type="button"
            className="button"
            onClick={() => onRemove(row.id)}
            aria-label={`Take ${row.title} out of the path`}
          >
            Take out
          </button>
        )}
      </div>
      {row.kind === 'task' && row.taskId !== null && !row.done && (
        <FirstMoveField taskId={row.taskId} title={row.title} value={row.firstMove ?? ''} onSave={onFirstMove} />
      )}
    </li>
  );
}

/**
 * Written once, on the task, so it's there every time the task comes up.
 * Closed by default: shown as a line when there is one, opened to write or change it.
 */
function FirstMoveField({
  taskId,
  title,
  value,
  onSave,
}: {
  taskId: string;
  title: string;
  value: string;
  onSave(taskId: string, firstMove: string | null): void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const id = `first-move-${taskId}`;

  useEffect(() => {
    if (!open) setDraft(value);
  }, [value, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const close = (save: boolean) => {
    const trimmed = draft.trim();
    if (save && trimmed !== value.trim()) onSave(taskId, trimmed === '' ? null : trimmed);
    setOpen(false);
    queueMicrotask(() => buttonRef.current?.focus());
  };

  if (!open) {
    return (
      <div className="path-step__first-move">
        {value && (
          <p className="path-step__first-move-text">
            <span className="path-step__first-move-label">First move:</span> {value}
          </p>
        )}
        <button
          type="button"
          className="button path-step__first-move-button"
          ref={buttonRef}
          aria-expanded={false}
          aria-label={`${value ? 'Change' : 'Add'} the first move for ${title}`}
          onClick={() => setOpen(true)}
        >
          {value ? 'Change first move' : 'Add a first move'}
        </button>
      </div>
    );
  }

  return (
    <form
      className="path-step__first-move path-step__first-move--open"
      onSubmit={(event) => {
        event.preventDefault();
        close(true);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          close(false);
        }
      }}
    >
      <label className="field__label" htmlFor={id}>
        First move <span className="visually-hidden">for {title}</span>
      </label>
      <div className="path-add__row">
        <input
          id={id}
          ref={inputRef}
          className="text-input path-add__input"
          type="text"
          autoComplete="off"
          placeholder="The smallest way to start"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" className="button">
          Save
        </button>
        <button type="button" className="button" onClick={() => close(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function AddSteps({
  model,
  onAddTask,
  onAddTyped,
  onAddRest,
}: {
  model: BuilderModel;
  onAddTask(taskId: string): void;
  onAddTyped(text: string): void;
  onAddRest(label: string | null, minutes: number | null): void;
}) {
  const [taskId, setTaskId] = useState('');
  const [text, setText] = useState('');
  const [restLabel, setRestLabel] = useState('');
  const [restMinutes, setRestMinutes] = useState('');
  const forDay = model.addable.filter((task) => task.forThisDay);
  const others = model.addable.filter((task) => !task.forThisDay);
  const chosen = model.addable.some((task) => task.id === taskId) ? taskId : '';

  const addTask = (event: FormEvent) => {
    event.preventDefault();
    if (chosen) onAddTask(chosen);
    setTaskId('');
  };
  const addTyped = (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return;
    onAddTyped(text.trim());
    setText('');
  };
  const minutes = Number(restMinutes);
  const minutesValid = restMinutes.trim() === '' || (Number.isInteger(minutes) && minutes >= 1 && minutes <= 600);
  const addRest = (event: FormEvent) => {
    event.preventDefault();
    if (!minutesValid) return;
    onAddRest(restLabel.trim() || null, restMinutes.trim() === '' ? null : minutes);
    setRestLabel('');
    setRestMinutes('');
  };

  return (
    <section className="path-add" aria-labelledby="path-add-heading">
      <h3 id="path-add-heading" className="path-add__heading">
        Add a step
      </h3>

      <form className="path-add__form" onSubmit={addTask}>
        <label className="field__label" htmlFor="path-add-task">
          A task
        </label>
        <div className="path-add__row">
          <select
            id="path-add-task"
            className="text-input path-add__input"
            value={chosen}
            onChange={(event) => setTaskId(event.target.value)}
          >
            <option value="">{model.addable.length === 0 ? 'Every open task is already in' : 'Choose a task'}</option>
            {forDay.length > 0 && (
              <optgroup label={model.day === 'today' ? 'Today' : 'Tomorrow'}>
                {forDay.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.title}
                  </option>
                ))}
              </optgroup>
            )}
            {others.length > 0 && (
              <optgroup label="Other open tasks">
                {others.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.title}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <button type="submit" className="button" disabled={!chosen}>
            Add
          </button>
        </div>
      </form>

      <form className="path-add__form" onSubmit={addTyped}>
        <label className="field__label" htmlFor="path-add-typed">
          Something to do
        </label>
        <div className="path-add__row">
          <input
            id="path-add-typed"
            className="text-input path-add__input"
            type="text"
            autoComplete="off"
            placeholder="Fill the water bottle"
            aria-describedby="path-add-typed-hint"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <button type="submit" className="button">
            Add
          </button>
        </div>
        <p id="path-add-typed-hint" className="field__hint">
          Only on this path — it won’t be added to your tasks.
        </p>
      </form>

      <form className="path-add__form" onSubmit={addRest}>
        <fieldset className="path-add__fieldset">
          <legend className="field__label">A rest</legend>
          <div className="path-add__row">
            <label className="visually-hidden" htmlFor="path-add-rest">
              What kind of rest
            </label>
            <input
              id="path-add-rest"
              className="text-input path-add__input"
              type="text"
              autoComplete="off"
              placeholder="Rest"
              value={restLabel}
              onChange={(event) => setRestLabel(event.target.value)}
            />
            <label className="path-add__minutes">
              <input
                className="text-input path-add__number"
                type="number"
                inputMode="numeric"
                min={1}
                max={600}
                value={restMinutes}
                aria-invalid={!minutesValid || undefined}
                onChange={(event) => setRestMinutes(event.target.value)}
              />
              <span>min</span>
            </label>
            <button type="submit" className="button" disabled={!minutesValid}>
              Add
            </button>
          </div>
          <p className="field__hint">
            Minutes are optional: with them, a quiet countdown. A rest is never ticked off — you move
            on when you’re ready.
          </p>
        </fieldset>
      </form>
    </section>
  );
}
