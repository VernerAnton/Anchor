# Progress

What has shipped, phase by phase, and the decisions made along the way that the next
session shouldn't have to rediscover. Scope itself is in `scope-chosen.md`.

---

## Phase 1 — Skeleton (V27)

**Shipped:** the three-column shell (sidebar / list / detail), collapsing below 60rem
to a drawer and a full-screen detail overlay. One view, All tasks, with quick add,
complete/reopen, a collapsed Completed block, and delete behind an inline confirm.
Tasks persist in `localStorage` behind the subscription-shaped repository.

**Where things are:**

- `src/types/task.ts` — the full `Task` shape for the chosen scope, recurrence included
  (the engine comes in phase 3; the stored shape is fixed now).
- `src/store/` — `repository.ts` (interface), `localRepository.ts`, `schemas.ts` (Zod),
  `mutations.ts` (pure, version bumped synchronously), `actions.ts` (mutation + save —
  write handlers live here, not in App).
- `src/lib/views.ts` — every derived state, as data. Components render, they don't compute.
- `src/styles/` — `tokens.css`, `base.css`, `layout.css`, one file per component.
- `src/styles/contract.test.ts` — fails if a raw colour or shadow appears outside
  `tokens.css`, or if a token rule isn't keyed off `data-theme`.

**Decisions made:**

- **Storage namespace is `v3`** (`anchor:v3:*`, `users/{id}/v3-tasks`). Devices that ran
  the previous build hold `v2` documents with path fields and old samples; the owner
  confirmed nothing needs keeping, so this build starts clean rather than inheriting them.
- **The blank-theme test is `?theme=none`.** It sets `data-theme="none"`, which no rule in
  `tokens.css` matches — equivalent to emptying the file, and the contract test keeps it
  that way.
- **Column widths are layout literals, not tokens.** The first blank-theme run caught
  this: with widths in the token file, no theme meant no columns, and the sticky sidebar
  sat on top of the list swallowing clicks. A theme restyles; it doesn't re-lay-out.
- **Border and outline *styles* are set in components; widths and colours are tokens.**
  With no theme, buttons and focus rings fall back to the browser's default width in the
  text colour — ugly, but every button has an edge and focus is always visible.
- **Overlays fall back to the `Canvas` system colour** (`var(--surface-overlay, Canvas)`),
  so the drawer and mobile detail stay opaque with no theme. System colours belong to the
  browser, not to a theme. Used only where blank would otherwise be unusable.
- **Focus moves after React commits** (`useFocusAfterRender`), never on a timer. Closing
  the drawer returns to Menu; closing a task returns to its row; completing a row from the
  keyboard moves to the row that takes its place; reopening follows the row.
- **Compact sizing keys off `(pointer: fine)`, not width.** Touch gets 44px targets
  whatever the screen size.

**Not yet:** the service worker isn't registered by `src/` (the archive did it in
`useAppUpdate`); that and the update prompt are phase 4. Installed devices still pick up
new builds through the browser's own `sw.js` update check.

---

## Phase 2 — The core to-do app (V28)

**Shipped:** projects (one level of nesting, eight identity colours, archive/unarchive,
inline editor above the project's own list), and the views Today (Earlier / Today),
Upcoming (one section per date), All tasks and per-project — each with a Completed block.
The detail panel edits everything in place: title, done/reopen, due date, priority,
project, notes, subtasks, delete. Quick add infers its context. Sidebar counts.

**Where things are:**

- `src/lib/views.ts` — `buildList` (sections, rows, completed, empty text, quick-add
  context), `taskDetail`, `countFor`. Rows arrive with every meta decision made.
- `src/lib/projects.ts`, `src/lib/sidebar.ts`, `src/lib/selection.ts`,
  `src/lib/dateLabels.ts`, `src/lib/sorting.ts` — all pure.
- `src/store/actions.ts` — every write, including multi-document ones (re-filing a task
  with its subtasks, deleting a task with its subtasks, archiving a project with its
  sub-projects).

**Decisions made:**

- **Views live in the URL hash** (`#today`, `#upcoming`, `#all`, `#project/<id>`), so
  reload and Back keep your place. An unknown project falls back to Today without leaving
  a history entry.
- **Quick add in Upcoming lands on tomorrow**, and every quick add's placeholder says
  where the task will go ("Add a task for today", "Add a task to Home"). A task that
  vanished from the list it was typed into would read as a failed press.
- **A subtask has no project of its own**; it follows its parent, and re-filing the
  parent moves its subtasks. The panel says so instead of offering a choice.
- **In Today and Upcoming, an undated subtask follows its parent's date.** A subtask sits
  nested when its parent is in the same section; otherwise it stands alone with
  "Part of …". Nothing is shown twice, nothing is lost.
- **Completing a parent doesn't complete its subtasks.** Nothing records an event that
  didn't happen; open subtasks of a done parent stay listed, saying whose they are.
- **A project's list includes its sub-projects' tasks**, each under its own heading.
- **Projects archive; deletion is offered only for a project nothing was ever filed
  under.** Archiving a parent archives its sub-projects too.
- **Priority's current value is stated in words** under the buttons ("Press P1 again to
  clear it."), so it reads with no theme. Pressing the current one clears it.
- **Text fields save on blur and on the way out** — closing the panel mid-edit with
  Escape still saves what was typed.
- **Hover styles only apply on devices that hover** (`@media (hover: hover)`); on touch
  they stuck after a tap.
- **Dates:** rows say "Today", "Tomorrow" or "Wed 23 Sep"; headings "Tomorrow · Saturday
  3 Oct" or "Monday · 5 Oct". The year appears only when it isn't this one. A date that
  has gone by is written exactly like any other and styled with the neutral
  `--state-past`.

---

## Phase 3 — The hard parts (V29)

**Shipped:** repeating tasks (the archived engine, unchanged, with its 537-line test suite
passing as-is), a rebuilt rule editor with the rule read back as a sentence plus the next
four dates, the reschedule trio, labels (picker, label views, a Labels screen, sidebar
section, row chips), sorting (Default / Priority / Due date / Name / Manual, plus Reverse),
grouping (None / Project / Label on Today and All tasks), per-view options in a synced
settings document, and manual reordering by drag or by arrow keys.

**Where things are:**

- `src/lib/recurrence.ts`, `src/lib/reschedule.ts`, `src/lib/labelSearch.ts` — lifted
  from the archive with their tests.
- `src/lib/sorting.ts`, `src/lib/grouping.ts`, `src/lib/reorder.ts` — pure, tested.
- `src/types/settings.ts` — `Settings`, `ViewOptions`. Stored at `v3-settings/app`.
- `src/components/TaskRows.tsx` — rows plus the drag/keyboard reordering; the only DOM
  geometry in the app lives here. What to write is `reorderPlan`'s decision.

**Decisions made:**

- **Completing a repeating task says where it went, with Undo.** Its tick undoes itself on
  screen as it moves to the next date, which would otherwise read as a press that did
  nothing. Undo writes the old document back with a *higher* version, so every device takes
  it as newest.
- **A rule set on a task with no date gives it its first occurrence** (today if the rule
  falls today). A rule that never put the task on a day would be a rule in name only.
- **Every choice in the rule editor is a native checkbox, radio or select**, not a pressed
  button, so the selected days read with no theme. The archived editor used `aria-pressed`
  buttons, which are indistinguishable when the theme is blank.
- **The current reschedule option is marked in words** ("· current") as well as styled.
- **Labels are deleted, not archived.** Deleting takes the label off every task first (one
  write per task), behind an inline confirm. The `archived` field stays on the model.
- **A label's view adds that label to tasks added there**, and its placeholder says so.
- **Grouping isn't offered on Upcoming, a project, or a label** — each is already cut along
  that axis. Today's Earlier stays on top, ungrouped, whatever the grouping.
- **Sidebar counts ignore grouping**, so a task with two labels is never counted twice.
- **Manual moves write one task** — it takes a value halfway between its new neighbours —
  and renumber the list only when neighbours have collided. Drag uses pointer events
  (mouse, pen and touch alike); the handle also takes ArrowUp/ArrowDown.
- **Reverse is a checkbox**, not a toggle button, for the same no-theme reason.

**Open question for the owner:** when a repeating task with subtasks moves to its next
date, its subtasks currently stay as they were (done ones stay done). Resetting them for
each occurrence is the common expectation, but it means clearing their `completedAt`.
Not changed without asking.

---

## Phase 4 — Platform (V30)

**Shipped:** cloud sync by sync key (Firestore, the archived layer ported to this model), a
Settings screen (sync, appearance, sample tasks, version), the light / dark / system choice
synced with your tasks, the service worker actually registered with an update prompt, and
sample tasks on first run.

**Verified, not assumed** — against the Firestore emulator running the production-style
keyed rule, with two separate browser profiles as two devices:

- a wrong key is refused by the rules; Settings says so and the device is untouched;
- first connect pushes this device's own tasks, never its samples;
- a second device sees them on connecting; a task added on one appears on the other in
  about 0.2 s, no reload;
- offline: the status reads Offline, changes stay on the device, and reach the other device
  about 0.2 s after reconnecting;
- the theme chosen on one device repaints the other;
- disconnecting returns a device to the local copy it had before;
- a synced device cold-loads with no network and shows its tasks from the on-device cache;
- production build: the service worker takes control, the app cold-loads offline, adding
  works offline, and a newly deployed build is *offered* (Reload / Later), not forced.

**Not verifiable here:** a real second physical device and real airplane mode, against the
real Firebase project. That needs doing once on the owner's devices — see below.

**Bugs found by testing, fixed:**

- **A top-level `await` deadlocked boot in cloud mode.** `main.tsx` awaited the store, the
  store dynamically imported the Firestore chunk, and that chunk imports shared code from
  the entry module — which can't finish evaluating while suspended. Every device that
  connected sync rebooted to a blank page. Now `initRepository().then(render)`.
- **A mistyped key broke Connect until a reload.** Firebase allows `initializeFirestore` once
  per page; the retry threw. One database per page now.

**Decisions made:**

- **Writes don't wait for the server.** A Firestore write promise resolves only on server
  acknowledgement — offline, not until reconnect. The write is already applied and durably
  queued, so the app treats it as done; a late refusal comes through
  `subscribeWriteErrors` and shows a plain notice.
- **First connect reads the cloud from the server, never the cache,** and waits for its
  pushes to be acknowledged before restarting on the cloud store. Offline, Connect says it
  couldn't reach the cloud and changes nothing.
- **The sync key is stored under a new name (`anchor:v3:sync-key`).** A device carrying the
  old build's key never silently connects; connecting always runs the guarded push.
- **Sample tasks load only on a fresh local install** (no settings document, nothing stored),
  never into a shared cloud store, and never again once cleared. A notice under the heading
  says they're samples, with Clear and Hide.
- **Sync status is calm:** On this device / Synced / Sending… / Offline. Offline is a normal
  state for a phone, not an error.

**For the owner, once:** add the six `VITE_FIREBASE_*` values in Vercel (see
`docs/firebase-setup.md`), redeploy, then connect two real devices and try airplane mode.
Until then every deploy runs local-only, which is a complete mode.

## Phase 5 — Daily-use polish (V31)

**Shipped:** search, keyboard use throughout, Back closing overlays on a phone, a plain
message when the cloud refuses the sync key, the update offer coming back after "Later",
and phone ergonomics (notch and home-bar clearance, no zoom-on-focus).

- **Search** (`#search/<words>`, sidebar link, or `/` from anywhere). Every word must appear
  in the title or notes, in any order, case-insensitive. No operators — that's the whole
  syntax. Open matches first in the smart order, finished ones under a closed "Completed"
  (opened automatically when nothing open matches). Archived projects' tasks are left out.
  When a word matches the notes rather than the title, the row shows the matching line.
- **Keyboard.** `n` goes to the add field (Today's if the current view has none), `/` to
  search, ↑ ↓ Home End move between tasks, Enter opens, Space ticks the focused box, Esc
  closes the task or the drawer. Listed in Settings under "Keyboard". Shortcuts never fire
  while typing in a field. Changing view from the sidebar puts focus on the new heading.
- **Back closes the drawer or the task panel** on a phone instead of leaving the view.
  Closing by button tidies the history entry away unless you've since moved on.
- **"Key refused"** is its own sync status. A key the Firestore rules turn away used to look
  like "Offline" and "Loading tasks…" forever; now the list says the cloud refused the key
  and that nothing on the device changed.
- **"Later" no longer means "never".** Once a new build has taken over, nothing remains for
  `registration.update()` to find, so the offer now returns on the next visit to the app
  (or the hourly check) until a reload picks the build up.
- **Touch:** selects use the 16px body size under `pointer: coarse`, which stops iOS zooming
  the page on focus. The main column, drawer and task panel pad by `env(safe-area-inset-*)`.

**Verified in the real app** (production build, Chromium, desktop 1280 and iPhone 13
emulation): every shortcut above; search, empty and no-match messages; Back closing the
drawer and the panel; links in the drawer landing on their view; "Key refused" against the
Firestore emulator with a wrong key, "Synced" with the right one; the update offer shown on a
new build, gone on Later, back on returning to the tab. Blank theme (`?theme=none`) desktop
and mobile: every control present and usable.

**Bug found by testing, fixed:** tapping a link in the phone drawer bounced back to the view
you'd left — closing the drawer took its history entry off *before* the browser followed the
link. The tidy-up now waits a tick and only runs if the entry is still the current one.

**Not verifiable here:** safe-area padding needs a real notched iPhone (Chromium reports the
insets as 0); the owner's full day of real use, which is this phase's "done when".

**Still open for the owner:** should a repeating task's finished subtasks reset when it moves
to its next date? Currently they stay ticked.

## Phase 6 — The path (V32)

**Shipped:** the path as planned in `path.md`. Sidebar "Path" (or `p`) → build today's or
tomorrow's path → lock in → run it full screen (`#path/run`).

- **Building** starts from the day's open tasks in the order you've arranged them (Today's
  list and its sort for today; tomorrow's section of Upcoming for tomorrow). Top-level tasks
  only — subtasks travel with their task. Then add a task (the day's first, then the rest of
  the library), a typed step, or a rest with optional minutes; move steps Up/Down; take them
  out. Done steps can be moved but not taken out — they're the record.
- **First move** lives on the task (`firstMove`, explicit `null`, `.catch(null)` for older
  documents). Editable from the builder ("Add a first move") and the task panel.
- **Lock in and start** for today; **Lock in** for tomorrow ("It runs tomorrow"). A locked
  path stays editable. Clearing a path is offered only while nothing on it is done.
- **Running:** the step large, its first move under it, Done / Not now; rest shows Continue
  and never Done (enforced in the type: `doneAt?: never`, and stripped from stored rest steps
  on read). "Then" lists what's ahead; "Done" recedes to the bottom. Steps passed with Not
  now are never shown again in the run and never counted. Undo after Done puts back both the
  step and the task. Leave (or Esc) any time; Today shows "Today's path is locked in —
  Resume". At the end: "That's the path", plus the next open task from Today if there's one
  the path didn't hold.
- **Ticking:** Done ticks the real task once. Not if it's already done (ticked in Today or
  elsewhere — the run says so and Done just moves on), and not if a repeat has already moved
  past the path's day, which would otherwise push it a second occurrence ahead.
- **Record:** a past day's path is read-only; "Earlier paths" lists each day's *done* steps
  only, and days with nothing done don't appear. Totals: paths locked in, steps done — both
  only go up. No "3 of 5" anywhere.

**Decisions made while building:**

- **The cursor is a lower bound.** The current step is the first not-done step at or after
  it, so editing a running path can never re-offer a done step. Before the run starts, the
  first step is always the one that's up; after, the cursor follows the step that was up.
- **Titles:** a task step shows the live task title while its day is today or ahead, and the
  snapshot once the day has gone by (refreshed at Done, so the record says what was done).
- **The rest countdown starts when the rest comes up on screen** and isn't stored; a reload
  restarts it. At zero the words change ("Time's up. Continue when you're ready.") — no sound.
- **Leaving goes to Today**, which carries the way back in.
- **Paths are stored one document per date** (`v3-paths/YYYY-MM-DD`), Zod-validated and
  version-guarded like everything else, and pushed on first connect with the rest.

**Verified in the real app** (production build, Chromium, desktop 1280 and iPhone 13): build
from Today, add typed / rest / backlog task, reorder, take out, first move; lock in and start;
Done ticks the task and Undo reopens it; Not now leaves the stored steps byte-identical and
only moves the cursor; rest has no Done and counts down; reload lands on the same step;
Leave → Today notice → Resume; Esc leaves; walk to the end; build and lock tomorrow; with the
clock a day on, tomorrow's path is today's and yesterday's shows only what was done. Against
the Firestore emulator: built on a "laptop" profile, run on a "phone" profile — Done on the
phone moved the laptop to the next step in about 0.1 s, and a reload landed on it. Blank
theme (`?theme=none`), desktop and phone, on the builder and the run screen: everything
present and usable.

**Bugs found by testing, fixed:**

- A step moved to the top before locking was skipped by the run — the cursor followed the
  old first step. Before a run starts, the cursor now stays at the top.
- With cloud sync, "Lock in and start" bounced back to the builder: the run opened before
  the lock came back through the subscription. The run now trusts a lock it just asked for.

**For the owner:** use it for a real morning, ideally built the night before on the laptop
and run on the phone, and say what grates.
