import { useEffect, useRef, useState, type Ref } from 'react';
import { countdownText, type RunModel, type StepView } from '../lib/path';

interface Props {
  run: RunModel;
  /** "Sunday 29 Nov". */
  dateLabel: string;
  /** Set for a moment after Done, so a mis-tap can be put back. */
  undoText: string | null;
  /** At the end: the next open task from Today, offered, never pushed. */
  suggestion: { id: string; title: string } | null;
  onDone(): void;
  onNotNow(): void;
  onContinue(): void;
  onUndo(): void;
  onLeave(): void;
  onOpenTask(id: string): void;
}

/**
 * Running a path: full screen at every width, one step at a time. The step
 * that's up is large, with its first move. What's ahead is listed small; what's
 * done recedes to the bottom. Nothing passed with "Not now" is shown again,
 * and nothing counts what's left.
 */
export function RunScreen({ run, dateLabel, undoText, suggestion, onDone, onNotNow, onContinue, onUndo, onLeave, onOpenTask }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const stepKey = run.current?.id ?? 'end';

  // Each new step takes focus, so a screen reader reads it and the keyboard starts there.
  useEffect(() => {
    headingRef.current?.focus();
  }, [stepKey]);

  // Escape leaves the path. It's kept exactly where it is for later.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onLeave();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onLeave]);

  return (
    <div className="path-run">
      <header className="path-run__bar">
        <button type="button" className="button" onClick={onLeave}>
          Leave the path
        </button>
        <p className="path-run__date">{dateLabel}</p>
      </header>

      <main className="path-run__body">
        {undoText && (
          <div className="path-run__undo" role="status">
            <p className="path-run__undo-text">{undoText}</p>
            <button type="button" className="button" onClick={onUndo}>
              Undo
            </button>
          </div>
        )}

        {run.current ? (
          <CurrentStep
            key={run.current.id}
            step={run.current}
            headingRef={headingRef}
            onDone={onDone}
            onNotNow={onNotNow}
            onContinue={onContinue}
          />
        ) : (
          <section className="path-run__step path-run__step--end" aria-labelledby="path-run-heading">
            <h1 id="path-run-heading" className="path-run__title" tabIndex={-1} ref={headingRef}>
              That’s the path.
            </h1>
            {suggestion && (
              <div className="path-run__next">
                <p className="path-run__next-text">
                  What next? On Today there’s <span className="path-run__next-title">{suggestion.title}</span>.
                </p>
                <button type="button" className="button" onClick={() => onOpenTask(suggestion.id)}>
                  Open it
                </button>
              </div>
            )}
            <div className="path-run__actions">
              <button type="button" className="button button--primary path-run__action" onClick={onLeave}>
                Back to Anchor
              </button>
            </div>
          </section>
        )}

        {run.ahead.length > 0 && (
          <section className="path-run__list path-run__list--ahead" aria-labelledby="path-run-ahead">
            <h2 id="path-run-ahead" className="path-run__list-heading">
              Then
            </h2>
            <ol className="path-run__items">
              {run.ahead.map((step) => (
                <li key={step.id} className="path-run__item" data-kind={step.kind}>
                  {step.title}
                  {step.kind === 'rest' && step.minutes !== null && (
                    <span className="path-run__item-detail"> · {step.minutes} min</span>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}

        {run.done.length > 0 && (
          <section className="path-run__list path-run__list--done" aria-labelledby="path-run-done">
            <h2 id="path-run-done" className="path-run__list-heading">
              Done
            </h2>
            <ul className="path-run__items">
              {run.done.map((step) => (
                <li key={step.id} className="path-run__item path-run__item--done">
                  {step.title}
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}

function CurrentStep({
  step,
  headingRef,
  onDone,
  onNotNow,
  onContinue,
}: {
  step: StepView;
  headingRef: Ref<HTMLHeadingElement>;
  onDone(): void;
  onNotNow(): void;
  onContinue(): void;
}) {
  const kindText = step.kind === 'task' ? 'Task' : step.kind === 'typed' ? 'Step' : 'Rest';

  return (
    <section className="path-run__step" data-kind={step.kind} aria-labelledby="path-run-heading">
      <p className="path-run__kind">{kindText}</p>
      <h1 id="path-run-heading" className="path-run__title" tabIndex={-1} ref={headingRef}>
        {step.title}
      </h1>

      {step.firstMove && (
        <div className="path-run__first-move">
          <p className="path-run__first-move-label">First move</p>
          <p className="path-run__first-move-text">{step.firstMove}</p>
        </div>
      )}

      {step.alreadyTicked && <p className="path-run__note">Already ticked off. Done just moves on.</p>}

      {step.kind === 'rest' && step.minutes !== null && <Countdown minutes={step.minutes} />}

      <div className="path-run__actions">
        {step.kind === 'rest' ? (
          // Rest has no Done. Continue whenever you're ready, countdown or not.
          <button type="button" className="button button--primary path-run__action" onClick={onContinue}>
            Continue
          </button>
        ) : (
          <>
            <button type="button" className="button button--primary path-run__action" onClick={onDone}>
              Done
            </button>
            <button type="button" className="button path-run__action" onClick={onNotNow}>
              Not now
            </button>
          </>
        )}
      </div>
    </section>
  );
}

/**
 * A quiet countdown. Starts when the rest comes up on this screen; reaching
 * zero changes the words and nothing else — no sound, no pressure.
 */
function Countdown({ minutes }: { minutes: number }) {
  const [started] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const remaining = started + minutes * 60_000 - now;

  useEffect(() => {
    if (remaining <= 0) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
    // Ticks only while there's time left; once it's up, the clock stops.
  }, [remaining <= 0]);

  return remaining > 0 ? (
    // role="timer" is announced only when asked, so the ticking never interrupts.
    <p className="path-run__countdown" role="timer" aria-label={`${minutes} minute rest`}>
      {countdownText(remaining)}
    </p>
  ) : (
    <p className="path-run__countdown path-run__countdown--over">Time’s up. Continue when you’re ready.</p>
  );
}
