import { selectionHref } from '../lib/selection';

/**
 * On Today, while today's path is locked in and has a step still to come: one
 * line and a way back in. Says nothing about how much is left.
 */
export function PathNotice({ started }: { started: boolean }) {
  return (
    <div className="notice" role="note">
      <p className="notice__text">Today’s path is locked in.</p>
      <div className="button-row">
        <a className="button button--primary" href={selectionHref({ kind: 'run' })}>
          {started ? 'Resume the path' : 'Start the path'}
        </a>
      </div>
    </div>
  );
}
