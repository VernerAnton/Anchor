import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ProjectColor, Recurrence } from './types/task';
import type { ViewOptions } from './types/settings';
import { useLabels, usePaths, useProjects, useSettings, useTasks } from './hooks/useStore';
import { useNarrowLayout } from './hooks/useNarrowLayout';
import { useFocusAfterRender } from './hooks/useFocusAfterRender';
import { useSelection } from './hooks/useSelection';
import { useToday } from './hooks/useToday';
import { useSyncStatus } from './hooks/useSyncStatus';
import { useTheme } from './hooks/useTheme';
import { useAppUpdate } from './hooks/useAppUpdate';
import { moveAmongRows, useShortcuts } from './hooks/useShortcuts';
import { useBackToClose } from './hooks/useBackToClose';
import { buildList, completionNotice, focusAfterToggle, labelsScreen, taskDetail } from './lib/views';
import { searchTasks } from './lib/search';
import {
  builderModel,
  dateFor,
  dayTaskIds,
  isFinished,
  nextSuggestion,
  pathRecords,
  pathTotals,
  runModel,
  type PathInput,
} from './lib/path';
import { fullDateLabel } from './lib/dateLabels';
import type { DayPath } from './types/path';
import { sidebarModel } from './lib/sidebar';
import { projectEditorModel } from './lib/projects';
import { isListSelection, selectionHref, viewKey } from './lib/selection';
import { syncStatusText } from './lib/sync';
import { countSamples } from './lib/sampleData';
import { hasFirebaseConfig } from './store/firebaseConfig';
import { repository, syncMode } from './store';
import { buildInfo } from './lib/build';
import * as actions from './store/actions';
import { Sidebar } from './components/Sidebar';
import { TaskListPanel } from './components/TaskListPanel';
import { DetailPanel, DetailPlaceholder, type TaskChanges } from './components/DetailPanel';
import { ProjectEditor, type ProjectChanges } from './components/ProjectEditor';
import { LabelsScreen } from './components/LabelsScreen';
import { SearchScreen } from './components/SearchScreen';
import { Notice, type NoticeModel } from './components/Notice';
import { SettingsScreen } from './components/SettingsScreen';
import { UpdatePrompt } from './components/UpdatePrompt';
import { SampleNotice } from './components/SampleNotice';
import { PathScreen } from './components/PathScreen';
import { RunScreen } from './components/RunScreen';
import { PathNotice } from './components/PathNotice';

const BUILD = buildInfo();

/** Plain and blameless: the device failed a write, the person did nothing wrong. */
const WRITE_ERROR = 'That change couldn’t be saved on this device. Your other tasks are unaffected.';

const FALLBACK_TITLES = {
  today: 'Today',
  upcoming: 'Upcoming',
  all: 'All tasks',
  project: 'Project',
  label: 'Label',
  labels: 'Labels',
  settings: 'Settings',
  search: 'Search',
  path: 'Path',
  run: 'Path',
};

/** A write the cloud refused after this device had already shown it. Plain, and says what to do. */
const CLOUD_WRITE_ERROR =
  'A recent change didn’t reach the cloud. It’s still on this device — check that the sync key matches the one in your Firestore rules.';

/**
 * The shell: sidebar, list, detail.
 *
 * App holds only what's genuinely app-wide — which view, which task is open,
 * whether the drawer is out — and wires the store's actions to the components.
 * Every derived state comes from `lib/`; every write goes through
 * `store/actions`.
 */
export function App() {
  const tasks = useTasks();
  const projects = useProjects();
  const labels = useLabels();
  const settings = useSettings();
  const paths = usePaths();
  const today = useToday();
  const syncStatus = useSyncStatus();
  const update = useAppUpdate();
  const [samplesHidden, setSamplesHidden] = useState(false);
  useTheme(settings?.theme ?? 'system');
  const narrow = useNarrowLayout();
  const [selection, navigate] = useSelection();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingProject, setEditingProject] = useState(false);
  const [writeError, setWriteError] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoticeModel | null>(null);
  /** After Done on a path step, briefly: what was done, and how to put it back. */
  const [stepUndo, setStepUndo] = useState<{ undo: actions.StepDoneUndo; text: string } | null>(null);

  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const listHeadingRef = useRef<HTMLHeadingElement>(null);
  const focusAfterRender = useFocusAfterRender();
  // The latest tasks, for callbacks that run after later writes have landed (Undo).
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;

  const listSelection = isListSelection(selection) ? selection : null;
  const loaded = tasks !== null && projects !== null && labels !== null && settings !== undefined;

  const list = useMemo(() => {
    if (!loaded || !listSelection) return null;
    const options = settings?.views[viewKey(listSelection)];
    return buildList({ selection: listSelection, tasks, projects, labels, today, options });
  }, [loaded, listSelection, tasks, projects, labels, settings, today]);
  const sidebar = useMemo(
    () => sidebarModel(selection, tasks ?? [], projects ?? [], labels ?? [], today),
    [selection, tasks, projects, labels, today],
  );
  const detail = useMemo(
    () =>
      taskDetail({ tasks: tasks ?? [], projects: projects ?? [], labels: labels ?? [], today }, selectedId),
    [tasks, projects, labels, today, selectedId],
  );
  const projectModel = useMemo(
    () =>
      selection.kind === 'project'
        ? projectEditorModel(selection.projectId, projects ?? [], tasks ?? [])
        : null,
    [selection, projects, tasks],
  );
  const labelRows = useMemo(() => labelsScreen(labels ?? [], tasks ?? []), [labels, tasks]);
  const searchQuery = selection.kind === 'search' ? selection.query : null;
  const searchModel = useMemo(
    () =>
      searchQuery === null
        ? null
        : searchTasks({ tasks: tasks ?? [], projects: projects ?? [], labels: labels ?? [], today }, searchQuery),
    [searchQuery, tasks, projects, labels, today],
  );

  // ── The path ──
  const pathInput = useMemo<PathInput>(
    () => ({ tasks: tasks ?? [], projects: projects ?? [], labels: labels ?? [], settings: settings ?? null, today }),
    [tasks, projects, labels, settings, today],
  );
  const pathFor = useCallback(
    (date: string): DayPath | null => paths?.find((path) => path.date === date) ?? null,
    [paths],
  );
  const todayPath = pathFor(today);
  const pathDay = selection.kind === 'path' ? selection.day : null;
  const pathsLoaded = loaded && paths !== null;
  const builder = useMemo(
    () => (pathDay && pathsLoaded ? builderModel(pathDay, pathFor(dateFor(pathDay, today)), pathInput) : null),
    [pathDay, pathsLoaded, pathFor, today, pathInput],
  );
  const records = useMemo(() => pathRecords(paths ?? [], today), [paths, today]);
  const totals = useMemo(() => pathTotals(paths ?? []), [paths]);
  const running = selection.kind === 'run';
  /*
   * "Lock in and start" writes the lock and opens the run in the same moment.
   * With cloud sync the lock comes back through the subscription a beat later,
   * so the run trusts the lock it just asked for until the store confirms it —
   * otherwise it sees an unlocked path and sends you back to building.
   */
  const [lockingDate, setLockingDate] = useState<string | null>(null);
  const todayLocked = todayPath !== null && (todayPath.lockedAt !== null || lockingDate === today);
  useEffect(() => {
    if (lockingDate !== null && todayPath?.lockedAt != null) setLockingDate(null);
  }, [lockingDate, todayPath]);
  const run = useMemo(
    () => (running && pathsLoaded && todayPath && todayLocked ? runModel(todayPath, tasks, today) : null),
    [running, pathsLoaded, todayPath, todayLocked, tasks, today],
  );
  const suggestion = useMemo(
    () => (run && run.current === null && todayPath ? nextSuggestion(todayPath, pathInput) : null),
    [run, todayPath, pathInput],
  );
  // Today's path, locked in with a step still to come: Today offers the way back in.
  const pathWaiting =
    todayPath !== null && todayPath.lockedAt !== null && todayPath.steps.length > 0 && !isFinished(todayPath);

  // Only a locked-in path for today can run. Anything else — a new day, a
  // path cleared on another device — goes back to building.
  useEffect(() => {
    if (running && pathsLoaded && !todayLocked) navigate({ kind: 'path', day: 'today' }, true);
  }, [running, pathsLoaded, todayLocked, navigate]);

  // The run is the whole screen: nothing else stays open behind it.
  useEffect(() => {
    if (!running) return;
    setSelectedId(null);
    setDrawerOpen(false);
  }, [running]);

  // A project or label that no longer exists isn't a place to be; fall back to Today.
  useEffect(() => {
    const goneProject = selection.kind === 'project' && projects !== null && projectModel === null;
    const goneLabel =
      selection.kind === 'label' && labels !== null && !labels.some((l) => l.id === selection.labelId);
    if (goneProject || goneLabel) navigate({ kind: 'today' }, true);
  }, [selection, projects, projectModel, labels, navigate]);

  // Each view opens with its project editor closed.
  useEffect(() => setEditingProject(false), [selection]);


  const report = useCallback(<T,>(write: Promise<T>): Promise<T | undefined> => {
    return write.then(
      (value) => {
        setWriteError(null);
        return value;
      },
      (error: unknown) => {
        console.warn('Write failed:', error);
        setWriteError(WRITE_ERROR);
        return undefined;
      },
    );
  }, []);

  const findTask = useCallback((id: string) => tasks?.find((task) => task.id === id), [tasks]);
  const findLabel = useCallback((id: string) => labels?.find((label) => label.id === id), [labels]);
  const dismissNotice = useCallback(() => setNotice(null), []);

  // A write the cloud refused after accepting it locally.
  useEffect(() => repository.subscribeWriteErrors(() => setWriteError(CLOUD_WRITE_ERROR)), []);

  /*
   * First run: an install with nothing in it gets sample tasks, so it isn't a
   * blank screen. Only here on this device — a shared cloud store is never
   * seeded — and only once: the settings document written alongside marks the
   * install as set up, so clearing the samples is final.
   */
  const firstRunDone = useRef(false);
  useEffect(() => {
    if (firstRunDone.current || !loaded || settings !== null) return;
    firstRunDone.current = true;
    const empty = tasks.length === 0 && projects.length === 0 && labels.length === 0;
    void report(
      (async () => {
        if (empty && syncMode === 'local') await actions.loadSamples();
        await actions.markInitialised(null);
      })(),
    );
  }, [loaded, settings, tasks, projects, labels, report]);

  const sampleCount = useMemo(
    () => countSamples(tasks ?? [], projects ?? [], labels ?? []),
    [tasks, projects, labels],
  );

  // ── Tasks ──

  const onAdd = useCallback(
    (title: string) => {
      if (!tasks || !list) return;
      const { dueDate, projectId, labelIds } = list.quickAdd;
      void report(actions.addTask(title, { dueDate, projectId, parentId: null, labelIds }, tasks));
    },
    [tasks, list, report],
  );

  const onToggle = useCallback(
    (id: string, done: boolean) => {
      const task = findTask(id);
      if (!task) return;
      // Only a toggle made from a list row moves focus — the row is about to
      // move and would take focus with it.
      const fromRow = list && document.activeElement?.getAttribute('data-check-task') === id;
      const next = fromRow ? focusAfterToggle(list, id, done) : undefined;
      // A repeating task moves on instead of closing; say where it went, and
      // offer the way back, because the tick undoes itself on screen.
      const moved = done ? completionNotice(task, today) : null;
      void report(actions.setTaskDone(task, done)).then((before) => {
        if (moved && before) {
          setNotice({
            text: moved,
            undo: () => {
              const current = tasksRef.current?.find((t) => t.id === id);
              void report(actions.restoreTask(before, current ?? before));
            },
          });
        }
      });
      if (next === undefined) return;
      focusAfterRender(
        () =>
          (next && document.querySelector<HTMLElement>(`[data-check-task="${next}"]`)) ||
          listHeadingRef.current,
      );
    },
    [findTask, list, today, report, focusAfterRender],
  );

  /** Runs an action against the current copy of a task, if it still exists. */
  const withTask = useCallback(
    (id: string, run: (task: NonNullable<ReturnType<typeof findTask>>) => Promise<unknown>) => {
      const task = findTask(id);
      if (task) void report(run(task));
    },
    [findTask, report],
  );

  const onUpdate = useCallback(
    (id: string, changes: TaskChanges) => withTask(id, (task) => actions.updateTask(task, changes)),
    [withTask],
  );
  const onSetProject = useCallback(
    (id: string, projectId: string | null) =>
      withTask(id, (task) => actions.setTaskProject(task, projectId, tasks ?? [])),
    [withTask, tasks],
  );
  const onReschedule = useCallback(
    (id: string, date: string) => withTask(id, (task) => actions.rescheduleTo(task, date)),
    [withTask],
  );
  const onSetRecurrence = useCallback(
    (id: string, rule: Recurrence | null) => withTask(id, (task) => actions.setRecurrence(task, rule)),
    [withTask],
  );
  const onAddLabelNames = useCallback(
    (id: string, names: string[]) =>
      withTask(id, (task) => actions.addLabelsByName(task, names, labels ?? [])),
    [withTask, labels],
  );
  const onAddLabel = useCallback(
    (id: string, labelId: string) => withTask(id, (task) => actions.addLabelById(task, labelId)),
    [withTask],
  );
  const onRemoveLabel = useCallback(
    (id: string, labelId: string) => withTask(id, (task) => actions.removeLabel(task, labelId)),
    [withTask],
  );

  const onAddSubtask = useCallback(
    (parentId: string, title: string) => {
      if (tasks) {
        void report(
          actions.addTask(title, { dueDate: null, projectId: null, parentId, labelIds: [] }, tasks),
        );
      }
    },
    [tasks, report],
  );

  const onMove = useCallback(
    (shown: string[], id: string, toIndex: number) => {
      if (!tasks || !list) return;
      const byId = new Map(tasks.map((t) => [t.id, t]));
      const ordered = shown.flatMap((sid) => {
        const t = byId.get(sid);
        return t ? [{ id: sid, order: t.order }] : [];
      });
      void report(actions.moveTask(ordered, id, toIndex, list.options.reverse, tasks));
    },
    [tasks, list, report],
  );

  const onOptions = useCallback(
    (changes: Partial<ViewOptions>) => {
      if (listSelection && settings !== undefined) {
        void report(actions.setViewOptions(settings, viewKey(listSelection), changes));
      }
    },
    [listSelection, settings, report],
  );

  const closeDetail = useCallback(() => {
    const id = selectedId;
    setSelectedId(null);
    // Back to the row that opened it, or — if that row is gone — the list.
    focusAfterRender(
      () =>
        (id && document.querySelector<HTMLElement>(`[data-open-task="${id}"]`)) ||
        listHeadingRef.current,
    );
  }, [selectedId, focusAfterRender]);

  const onDelete = useCallback(
    (id: string) => {
      const task = findTask(id);
      if (!task || !tasks) return;
      // Deleting a subtask returns to its parent; deleting a task closes the panel.
      setSelectedId(task.parentId);
      void report(actions.deleteTask(task, tasks));
      if (task.parentId === null) focusAfterRender(() => listHeadingRef.current);
    },
    [findTask, tasks, report, focusAfterRender],
  );

  // ── Projects ──

  const onCreateProject = useCallback(
    async (name: string) => {
      if (!projects) return;
      const id = await report(actions.addProject({ name, parentId: null }, projects));
      if (id) {
        navigate({ kind: 'project', projectId: id });
        setDrawerOpen(false);
      }
    },
    [projects, report, navigate],
  );

  const currentProject =
    selection.kind === 'project' ? projects?.find((p) => p.id === selection.projectId) : undefined;

  const closeProjectEditor = useCallback(() => {
    setEditingProject(false);
    focusAfterRender(() => listHeadingRef.current);
  }, [focusAfterRender]);

  const onSaveProject = useCallback(
    (changes: ProjectChanges) => {
      if (currentProject) void report(actions.updateProject(currentProject, changes));
      closeProjectEditor();
    },
    [currentProject, report, closeProjectEditor],
  );

  const onArchiveProject = useCallback(
    (archived: boolean) => {
      if (currentProject && projects) {
        void report(actions.setProjectArchived(currentProject, archived, projects));
      }
      closeProjectEditor();
    },
    [currentProject, projects, report, closeProjectEditor],
  );

  const onDeleteProject = useCallback(() => {
    if (currentProject) void report(actions.deleteProject(currentProject));
    navigate({ kind: 'today' }, true);
  }, [currentProject, report, navigate]);

  // ── Labels ──

  const onCreateLabel = useCallback(
    (name: string) => {
      if (labels) void report(actions.createLabel(name, labels));
    },
    [labels, report],
  );
  const onRenameLabel = useCallback(
    (id: string, name: string) => {
      const label = findLabel(id);
      if (label) void report(actions.updateLabel(label, { name }));
    },
    [findLabel, report],
  );
  const onRecolorLabel = useCallback(
    (id: string, colorId: ProjectColor) => {
      const label = findLabel(id);
      if (label) void report(actions.updateLabel(label, { colorId }));
    },
    [findLabel, report],
  );
  const onSwapLabels = useCallback(
    (id: string, withId: string) => {
      const a = findLabel(id);
      const b = findLabel(withId);
      if (a && b) void report(actions.swapLabels(a, b));
    },
    [findLabel, report],
  );
  const onDeleteLabel = useCallback(
    (id: string) => {
      const label = findLabel(id);
      if (label && tasks) void report(actions.deleteLabel(label, tasks));
    },
    [findLabel, tasks, report],
  );

  const onClearSamples = useCallback(() => {
    if (tasks && projects && labels) {
      setSelectedId(null);
      void report(actions.clearSamples(tasks, projects, labels));
    }
  }, [tasks, projects, labels, report]);

  // ── Paths ──

  /** Runs an action against the path being built, if it exists. */
  const withBuilderPath = useCallback(
    (act: (path: DayPath) => Promise<unknown>) => {
      const path = builder ? pathFor(builder.date) : null;
      if (path) void report(act(path));
    },
    [builder, pathFor, report],
  );

  const onStartPath = useCallback(() => {
    if (!builder || !tasks) return;
    const byId = new Map(tasks.map((task) => [task.id, task]));
    const from = dayTaskIds(builder.day, pathInput).flatMap((id) => byId.get(id) ?? []);
    void report(actions.startPath(builder.date, from));
  }, [builder, tasks, pathInput, report]);

  const onLockPath = useCallback(() => {
    if (!builder) return;
    withBuilderPath((path) => actions.lockInPath(path));
    if (builder.day === 'today') {
      setLockingDate(builder.date);
      navigate({ kind: 'run' });
    }
  }, [builder, withBuilderPath, navigate]);

  const leavePath = useCallback(() => {
    setStepUndo(null);
    navigate({ kind: 'today' });
  }, [navigate]);

  const onStepDone = useCallback(() => {
    if (!todayPath || !tasks || !run?.current) return;
    const text = `Done: ${run.current.title}.`;
    void report(actions.pathStepDone(todayPath, tasks)).then((undo) => {
      if (undo) setStepUndo({ undo, text });
    });
  }, [todayPath, tasks, run, report]);

  const onPassStep = useCallback(() => {
    if (!todayPath) return;
    setStepUndo(null);
    void report(actions.passPathStep(todayPath));
  }, [todayPath, report]);

  const onUndoStep = useCallback(() => {
    if (!stepUndo || !todayPath) return;
    const taskNow = stepUndo.undo.task ? tasksRef.current?.find((t) => t.id === stepUndo.undo.task!.id) : undefined;
    void report(actions.undoPathStep(stepUndo.undo, todayPath, taskNow));
    setStepUndo(null);
  }, [stepUndo, todayPath, report]);

  const onOpenFromPath = useCallback(
    (id: string) => {
      setStepUndo(null);
      navigate({ kind: 'today' });
      setSelectedId(id);
    },
    [navigate],
  );

  // ── The drawer ──

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    focusAfterRender(() => menuButtonRef.current);
  }, [focusAfterRender]);

  // The drawer only exists in the narrow layout; widening the window closes it.
  useEffect(() => {
    if (!narrow) setDrawerOpen(false);
  }, [narrow]);

  useEffect(() => {
    if (drawerOpen) drawerCloseRef.current?.focus();
  }, [drawerOpen]);

  // Escape closes whatever is on top: the drawer, then the open task.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (drawerOpen) closeDrawer();
      else if (detail) closeDetail();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, detail, closeDrawer, closeDetail]);

  // `/` goes to Search; `n` goes to the add-a-task box — on Today if this view has none.
  // None of them reach into a running path: it has the whole screen and its own keys.
  useShortcuts({
    onSearch: useCallback(() => {
      if (running) return;
      if (selection.kind === 'search') document.getElementById('search-query')?.focus();
      else navigate({ kind: 'search', query: '' });
    }, [running, selection, navigate]),
    onPath: useCallback(() => {
      if (!running) navigate({ kind: 'path', day: 'today' });
    }, [running, navigate]),
    onNewTask: useCallback(() => {
      if (running) return;
      setSelectedId(null);
      setDrawerOpen(false);
      if (!document.getElementById('quick-add-title')) navigate({ kind: 'today' });
      focusAfterRender(() => document.getElementById('quick-add-title'));
    }, [running, navigate, focusAfterRender]),
  });

  /*
   * A new view moves focus to its heading, so keyboard and screen-reader users
   * land at the top of what just opened — but only when focus has nowhere
   * better to be: a shortcut or a closing drawer may already have placed it.
   */
  // Typing a search changes the URL but not the view.
  const viewKeyNow = selection.kind === 'search' ? '#search' : selectionHref(selection);
  const lastView = useRef(viewKeyNow);
  useEffect(() => {
    if (lastView.current === viewKeyNow) return;
    lastView.current = viewKeyNow;
    // Search focuses its own box; a running path focuses its step.
    if (selection.kind === 'search' || selection.kind === 'run') return;
    const active = document.activeElement;
    const adrift = !active || active === document.body || !!active.closest('#sidebar');
    if (adrift) listHeadingRef.current?.focus();
  }, [viewKeyNow, selection.kind]);

  const drawerShown = narrow && drawerOpen;
  const overlayShown = narrow && detail !== null;

  // On a phone, the system Back gesture closes what's on top before leaving the view.
  useBackToClose(drawerShown, closeDrawer, 'drawer');
  useBackToClose(overlayShown, closeDetail, 'detail');
  const openMenu = narrow ? () => setDrawerOpen(true) : null;

  if (run) {
    return (
      <RunScreen
        run={run}
        dateLabel={fullDateLabel(today, today)}
        undoText={stepUndo?.text ?? null}
        suggestion={suggestion}
        onDone={onStepDone}
        onNotNow={onPassStep}
        onContinue={onPassStep}
        onUndo={onUndoStep}
        onLeave={leavePath}
        onOpenTask={onOpenFromPath}
      />
    );
  }

  return (
    <div className="app">
      {(!narrow || drawerOpen) && (
        <Sidebar
          build={BUILD}
          model={sidebar}
          syncText={syncStatusText(syncStatus).short}
          drawer={narrow}
          closeRef={drawerCloseRef}
          onClose={narrow ? closeDrawer : () => {}}
          onCreateProject={(name) => void onCreateProject(name)}
        />
      )}
      {drawerShown && <div className="drawer-backdrop" onClick={closeDrawer} />}

      <main className="app__main" inert={drawerShown || overlayShown} onKeyDown={moveAmongRows}>
        {writeError && (
          <div className="write-error" role="alert">
            <p className="write-error__text">{writeError}</p>
            <button type="button" className="button" onClick={() => setWriteError(null)}>
              Dismiss
            </button>
          </div>
        )}
        {update.needRefresh && <UpdatePrompt onReload={update.updateApp} onDismiss={update.dismiss} />}
        {notice && <Notice notice={notice} onDismiss={dismissNotice} />}

        {searchModel ? (
          <SearchScreen
            model={searchModel}
            selectedId={detail?.id ?? null}
            onOpenMenu={openMenu}
            menuButtonRef={menuButtonRef}
            headingRef={listHeadingRef}
            // Typing replaces the history entry, so Back leaves Search rather
            // than stepping back one letter at a time.
            onQuery={(query) => navigate({ kind: 'search', query }, true)}
            onToggle={onToggle}
            onOpen={setSelectedId}
          />
        ) : builder ? (
          <PathScreen
            model={builder}
            records={records}
            totals={totals}
            onOpenMenu={openMenu}
            menuButtonRef={menuButtonRef}
            headingRef={listHeadingRef}
            onStart={onStartPath}
            onAddTask={(taskId) => {
              const task = findTask(taskId);
              if (task) withBuilderPath((path) => actions.addTaskStep(path, task));
            }}
            onAddTyped={(text) => withBuilderPath((path) => actions.addTypedStep(path, text))}
            onAddRest={(label, minutes) => withBuilderPath((path) => actions.addRestStep(path, label, minutes))}
            onMove={(stepId, delta) => withBuilderPath((path) => actions.moveStep(path, stepId, delta))}
            onRemove={(stepId) => withBuilderPath((path) => actions.removeStep(path, stepId))}
            onFirstMove={(taskId, firstMove) => withTask(taskId, (task) => actions.setFirstMove(task, firstMove))}
            onLock={onLockPath}
            onRun={() => navigate({ kind: 'run' })}
            onClear={() => withBuilderPath((path) => actions.clearPath(path))}
          />
        ) : selection.kind === 'settings' ? (
          <SettingsScreen
            cloudAvailable={hasFirebaseConfig()}
            connected={syncMode === 'cloud'}
            statusText={syncStatusText(syncStatus).long}
            theme={settings?.theme ?? 'system'}
            sampleCount={sampleCount}
            build={BUILD}
            onOpenMenu={openMenu}
            menuButtonRef={menuButtonRef}
            headingRef={listHeadingRef}
            onTheme={(theme) => {
              if (settings !== undefined) void report(actions.setThemePreference(settings, theme));
            }}
            onConnect={actions.connectSync}
            onDisconnect={actions.disconnectSync}
            onLoadSamples={() => void report(actions.loadSamples())}
            onClearSamples={onClearSamples}
          />
        ) : selection.kind === 'labels' ? (
          <LabelsScreen
            rows={labelRows}
            onOpenMenu={openMenu}
            menuButtonRef={menuButtonRef}
            headingRef={listHeadingRef}
            onCreate={onCreateLabel}
            onRename={onRenameLabel}
            onRecolor={onRecolorLabel}
            onSwap={onSwapLabels}
            onDelete={onDeleteLabel}
          />
        ) : (
          <TaskListPanel
            list={list}
            fallbackTitle={FALLBACK_TITLES[selection.kind]}
            waitingText={syncStatus === 'refused' ? syncStatusText(syncStatus).long : 'Loading tasks…'}
            selectedId={detail?.id ?? null}
            onOpenMenu={openMenu}
            menuButtonRef={menuButtonRef}
            headingRef={listHeadingRef}
            notices={
              <>
                {selection.kind === 'today' && pathWaiting && <PathNotice started={todayPath.cursor > 0} />}
                {sampleCount > 0 && !samplesHidden && (
                  <SampleNotice onClear={onClearSamples} onHide={() => setSamplesHidden(true)} />
                )}
              </>
            }
            headerActions={
              projectModel && (
                <button
                  type="button"
                  className="button list-panel__action"
                  aria-expanded={editingProject}
                  aria-controls="project-editor"
                  onClick={() => (editingProject ? closeProjectEditor() : setEditingProject(true))}
                >
                  Edit project
                </button>
              )
            }
            beforeList={
              projectModel && (
                <>
                  {projectModel.archived && (
                    <p className="list-panel__notice">
                      This project is archived. It’s kept so its tasks can still say where they
                      came from.
                    </p>
                  )}
                  {editingProject && (
                    <div id="project-editor">
                      <ProjectEditor
                        key={projectModel.id}
                        model={projectModel}
                        onSave={onSaveProject}
                        onArchive={onArchiveProject}
                        onDelete={onDeleteProject}
                        onClose={closeProjectEditor}
                      />
                    </div>
                  )}
                </>
              )
            }
            onAdd={onAdd}
            onToggle={onToggle}
            onOpen={setSelectedId}
            onMove={onMove}
            onOptions={onOptions}
          />
        )}
      </main>

      {detail ? (
        <DetailPanel
          key={detail.id}
          detail={detail}
          labels={labels ?? []}
          overlay={narrow}
          onClose={closeDetail}
          onOpen={setSelectedId}
          onToggle={onToggle}
          onUpdate={onUpdate}
          onSetProject={onSetProject}
          onReschedule={onReschedule}
          onSetRecurrence={onSetRecurrence}
          onAddLabelNames={onAddLabelNames}
          onAddLabel={onAddLabel}
          onRemoveLabel={onRemoveLabel}
          onAddSubtask={onAddSubtask}
          onDelete={onDelete}
        />
      ) : (
        !narrow && <DetailPlaceholder />
      )}
    </div>
  );
}
