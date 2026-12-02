import { parseTasks } from '../core/parse';
import { isPlanFile, toPlanTaskSection } from '../core/plan';
import type { StateTemplate } from '../core/templates';
import { OBSIDIAN_TEMPLATE, STANDARD_TEMPLATE, parseJsonc, validateTemplate } from '../core/templates';
import type { SpecGroup } from '../core/types';
import { filterGitIgnored, inspectFile, isSkippedFolderName, resolveEntries, scanChecklistFiles } from './checklists';
import type { CandidateFile, ChecklistEntry, SavedChoice, ScanBase } from './checklists';
import { discover, join, pathKey, specPatternPrefix } from './discover';
import type { DiscoveredSpec, Disk } from './discover';
import type { Settings } from './settings';

/** How often the poll looks for new spec folders, in polls. Between those it only stats the known files. */
const REDISCOVER_EVERY = 10;

/**
 * What syncing needs from Claude Code. The hooks module builds one per event
 * as closures over `$`, because `$` itself may not cross an import.
 */
export interface Host extends Disk {
  read: (path: string) => Promise<string>;
  /** The shell's folder and those above it, nearest first (see `foldersUpward`). */
  shellFolders: () => Promise<string[]>;
  /** A folder and those above it up to the project root, nearest first (see `foldersUpward`). */
  foldersUpward: (start: string) => Promise<string[]>;
  /**
   * The folder above the spec area the project root sits in, or undefined (see `specAreaProject`). For a
   * session whose root is below its project (started or resumed inside `spec/<name>`, or moved there by `/cd`),
   * where no walk from the shell can pass the root.
   */
  projectAboveSpecs: (pattern: string) => Promise<string | undefined>;
  /** The working folders the settings keep for every session (`permissions.additionalDirectories`), absolute. */
  rememberedFolders: () => Promise<string[]>;
  /** Whether the session's permissions let Claude read a file outright, without asking anyone. */
  mayRead: (path: string) => Promise<boolean>;
  /** Writes the parsed groups to state, which redraws the pane. */
  setGroups: (groups: SpecGroup[]) => Promise<unknown>;
  /** Writes to state the folder the groups were found in, or null when it is the project root. */
  setSource: (folder: string | null) => Promise<unknown>;
  /** Writes the error line to state; null clears it. */
  setError: (message: string | null) => Promise<unknown>;
  toast: (text: string) => void;
  /** The project root as an absolute path with `/` separators, or undefined on a build that cannot say. */
  root: () => Promise<string | undefined>;
  /** Runs `git` in a folder (`.` for the project root) with arguments and standard input. */
  runGit: (folder: string, args: string[], stdin: string) => Promise<{ exitCode: number; stdout: string }>;
  /** The person's Other files choices for the checklist files below a folder, by path. */
  loadChoices: (folder: string) => Promise<Record<string, SavedChoice>>;
  /** Merges one change into a file's saved choice and keeps it. */
  saveChoice: (folder: string, path: string, change: SavedChoice) => Promise<unknown>;
  /** Writes the Other files list and its note to state. */
  setEntries: (entries: ChecklistEntry[], note: string | null) => Promise<unknown>;
  /** Writes to state whether a checklist search is running. */
  setScanning: (isScanning: boolean) => Promise<unknown>;
  /** Writes the groups of the checklist files that are switched on to state. */
  setOtherGroups: (groups: SpecGroup[]) => Promise<unknown>;
}

/**
 * What the module keeps between events. These are module variables, so a hot
 * reload starts them over; everything a drawing reads is in `$.state` instead.
 */
export interface Session {
  settings: Settings;
  template: StateTemplate;
  /** The task files as last read, with the modification times they had then. */
  specs: DiscoveredSpec[];
  polls: number;
  isPolling: boolean;
  /** The error last written to state, so an unchanged one does not redraw the pane. */
  shownError: string | null | undefined;
  /**
   * Folders Claude has worked in this session, most recent first: those added
   * with `/add-dir` and those it read or edited a file in. A module variable,
   * not `$.state`, so a `/clear` keeps it, as Claude Code keeps the session's
   * working folders.
   */
  workingFolders: string[];
  /** Whether the last refresh found task files in the project root, which then wins over every other folder. */
  isFromRoot: boolean;
  /** The checklist files the last search found below `scanBase`, kept up to date by later writes and polls. */
  candidates: CandidateFile[];
  /** The note the last search left for the Other files screen: the file limit, or git. */
  scanNote: string | null;
  /** The task files of the checklist files that are switched on, as last read; polled with `specs`. */
  otherSpecs: DiscoveredSpec[];
  /** The folder the last checklist search started from (`.` for the project root), or null before the first. */
  scanBase: string | null;
  /** True while a checklist search runs, so overlapping calls fold into one. */
  isScanning: boolean;
  /** Set when a search is asked for while one runs, so it runs again once that one ends. */
  isRescanQueued: boolean;
  /** The folder the last refresh found the spec groups in, or null for the project root. */
  source: string | null;
}

/** How many of the folders Claude worked in are remembered; the oldest is dropped past this. */
const MAX_WORKING_FOLDERS = 5;

export function createSession(settings: Settings): Session {
  return {
    settings,
    template: STANDARD_TEMPLATE,
    specs: [],
    polls: 0,
    isPolling: false,
    shownError: undefined,
    workingFolders: [],
    isFromRoot: false,
    candidates: [],
    scanNote: null,
    otherSpecs: [],
    scanBase: null,
    isScanning: false,
    isRescanQueued: false,
    source: null,
  };
}

/**
 * Notes a folder Claude has just worked in, moving it to the front of the
 * session's working folders.
 *
 * @returns Whether the most recent folder changed, so a refresh could show something new.
 */
export function noteWorkingFolder(session: Session, folder: string): boolean {
  const key = pathKey(folder);
  if (session.workingFolders[0] !== undefined && pathKey(session.workingFolders[0]) === key) return false;

  const rest = session.workingFolders.filter((known) => pathKey(known) !== key);
  session.workingFolders = [folder, ...rest].slice(0, MAX_WORKING_FOLDERS);
  return true;
}

/**
 * Picks the session's state template from the settings, reading a custom one
 * from disk. An unreadable or invalid custom template falls back to Standard.
 */
export async function loadTemplate(host: Host, session: Session): Promise<void> {
  const { stateTemplate, customTemplatePath } = session.settings;
  session.template = STANDARD_TEMPLATE;

  if (stateTemplate === 'Obsidian Tasks') {
    session.template = OBSIDIAN_TEMPLATE;
  } else if (stateTemplate === 'Custom' && customTemplatePath !== '') {
    const custom = await host
      .read(customTemplatePath)
      .then((text) => validateTemplate(parseJsonc(text)))
      .catch(() => null);
    if (custom) {
      session.template = custom;
    } else {
      host.toast('Markdown Tasks: invalid custom template, using Standard (GFM)');
    }
  }
}

/**
 * The places to look from when the project root has no spec folders, each
 * as a walk from where Claude is working up to the root, in order of
 * preference: the shell's folder, then the folders Claude worked in this
 * session (most recent first), then those the settings keep.
 *
 * The project above the spec area comes last. A root inside the spec area, as in a session started inside
 * `spec/<name>`, has no specs of its own, and every other walk stops at the root and so cannot reach that
 * project. The permission check still applies, so a folder the session may not read is not shown.
 */
async function walksFrom(host: Host, session: Session): Promise<string[][]> {
  const { settings } = session;
  const walks: string[][] = [];
  if (settings.followShellFolder) walks.push(await host.shellFolders());
  if (settings.followWorkingFolders) {
    for (const start of [...session.workingFolders, ...(await host.rememberedFolders())]) {
      walks.push(await host.foldersUpward(start));
    }
  }
  const project = await host.projectAboveSpecs(settings.specPathPattern);
  if (project !== undefined) walks.push([project]);
  return walks;
}

/**
 * Finds the task files to show: the project root's, or, when it has none,
 * those of the first place Claude is working that has spec folders (see
 * `walksFrom`). In each walk, the nearest folder with spec folders is the
 * project there. That covers an agent working in another repository, while
 * the session's root stays where it started.
 *
 * With `requireReadPermission` on, a file found that way is kept only when
 * the session's permissions let Claude read it outright: it is under one of
 * the session's working folders, or a permission rule allows it. A project
 * with none kept gives way to the next place.
 *
 * @returns The task files, and the folder they were found in when it is not the project root.
 */
export async function findSpecs(
  host: Host,
  session: Session
): Promise<{ specs: DiscoveredSpec[]; source: string | null }> {
  const { settings } = session;
  const atRoot = await discover(host, settings);
  if (atRoot.length > 0) return { specs: atRoot, source: null };

  const looked = new Set<string>();
  for (const walk of await walksFrom(host, session)) {
    for (const folder of walk) {
      // Walks run upward, so one that reaches a folder an earlier walk looked in has nothing new above it.
      if (looked.has(pathKey(folder))) break;
      looked.add(pathKey(folder));

      const found = await discover(host, settings, folder);
      if (found.length === 0) continue;

      const specs: DiscoveredSpec[] = [];
      for (const spec of found) {
        if (!settings.requireReadPermission || (await host.mayRead(spec.taskFilePath))) specs.push(spec);
      }
      if (specs.length > 0) return { specs, source: folder };
      // The folders above this project are other projects, so a project Claude may not read ends this walk.
      break;
    }
  }
  return { specs: atRoot, source: null };
}

/**
 * Re-reads every task file and hands the parsed groups to the host. On a read
 * or parse error the previous groups stay and the error is shown instead.
 */
export async function refresh(host: Host, session: Session): Promise<void> {
  try {
    const { specs, source } = await findSpecs(host, session);
    const parsed: SpecGroup[] = [];
    for (const spec of specs) {
      const content = await host.read(spec.taskFilePath);
      const group = parseTasks(content, spec.name, spec.taskFilePath, spec.folderPath, session.template);
      // A plan shows only its task section, as in the extension's tree.
      parsed.push(isPlanFile(spec.taskFilePath) ? toPlanTaskSection(group) : group);
    }

    session.specs = specs;
    session.isFromRoot = source === null && specs.length > 0;
    session.source = source;
    await host.setGroups(parsed);
    await host.setSource(source);
    await showError(host, session, null);

    // The checklist files belong to the folder the specs come from, so a move to another folder searches
    // that one. Before the first search there is nothing to replace; the session's start runs that one.
    if (session.scanBase !== null && pathKey(session.scanBase) !== pathKey(source ?? '.')) {
      // The search ends in a refresh of its own, which builds the other groups from what it found.
      await rescan(host, session);
      return;
    }
    await refreshOtherGroups(host, session);
  } catch (failure) {
    await showError(host, session, `Could not read the task files: ${describe(failure)}`);
  }
}

/** The name a scan base gives a checklist file found directly in it, when the root's own name is unknown. */
const UNNAMED_ROOT = 'project';

/** A folder to search from, with the name it gives the files found directly in it: its own folder name. */
async function scanBaseOf(host: Host, folder: string): Promise<ScanBase> {
  const absolute = folder === '.' ? await host.root() : folder;
  const name = absolute?.replace(/\/+$/, '').split('/').at(-1);
  return { folder, name: name === undefined || name === '' ? UNNAMED_ROOT : name };
}

/**
 * Notes a Markdown file Claude has just written or edited, so it joins, changes or leaves the Other files
 * list at once, without a full search.
 *
 * Only a file the search itself would find counts: under the scan base, within the search depth, outside
 * the folders the search leaves alone, the spec folders and, when that setting is on, what git ignores.
 * When the file's group is shown, or now should be, the tree is refreshed too.
 *
 * @param path The file as the tool named it: absolute, or relative to the project root, `/` separators.
 */
export async function noteMarkdownWrite(host: Host, session: Session, path: string): Promise<void> {
  const folder = session.scanBase;
  if (folder === null || !/\.md$/i.test(path)) return;
  const { settings } = session;

  const relative = await relativeToBase(host, folder, path);
  if (relative === undefined) return;
  const folders = relative.split('/').slice(0, -1);
  if (folders.length > settings.checklistScanDepth || folders.some(isSkippedFolderName)) return;
  const prefix = specPatternPrefix(settings.specPathPattern).toLowerCase();
  if (prefix !== '' && `${relative.toLowerCase()}/`.startsWith(`${prefix}/`)) return;
  const full = pathKey(join(folder, relative));
  if (session.specs.some((spec) => full === pathKey(spec.taskFilePath) || full.startsWith(`${pathKey(spec.folderPath)}/`))) {
    return;
  }
  if (settings.skipGitIgnoredFiles) {
    const kept = await filterGitIgnored([relative], (args, stdin) => host.runGit(folder, args, stdin));
    if (kept.paths.length === 0) return;
  }

  const before = await host.loadChoices(folder);
  const wasOn = resolveEntries(session.candidates, before, settings).some((entry) => entry.path === relative && entry.enabled);
  const candidate = await inspectFile(host, await scanBaseOf(host, folder), relative, session.template);
  const others = session.candidates.filter((known) => known.path !== relative);
  session.candidates = (candidate === undefined ? others : [...others, candidate]).sort((a, b) =>
    a.path.localeCompare(b.path)
  );

  const isOn = (await publishEntries(host, session)).some((entry) => entry.path === relative && entry.enabled);
  if (wasOn || isOn) await refresh(host, session);
}

/**
 * A path as the scan base sees it: relative to it, with `/` separators, or undefined when it is not below it.
 */
async function relativeToBase(host: Host, folder: string, path: string): Promise<string | undefined> {
  const isAbsolute = /^(?:[a-zA-Z]:\/|\/)/.test(path);
  if (!isAbsolute) return folder === '.' ? path.replace(/^\.\//, '') : undefined;

  const base = folder === '.' ? await host.root() : folder;
  if (base === undefined) return undefined;
  const baseKey = `${pathKey(base)}/`;
  return pathKey(path).startsWith(baseKey) ? path.replace(/\/+$/, '').slice(baseKey.length) : undefined;
}

/**
 * Searches for checklist files outside the spec folders, below the folder the spec groups came from, and
 * shows what it found.
 *
 * Not part of the poll, because a walk of the project costs far more than a stat: it runs when the session
 * starts, on Refresh, when the Other files screen opens, on its Rescan, and when the spec groups move to
 * another folder. A call while a search runs is folded into one more search after it, so a burst of calls
 * never runs searches side by side.
 */
export async function rescan(host: Host, session: Session): Promise<void> {
  if (session.isScanning) {
    session.isRescanQueued = true;
    return;
  }
  session.isScanning = true;
  await host.setScanning(true);

  try {
    do {
      session.isRescanQueued = false;
      const { settings } = session;
      const folder = session.source ?? '.';
      const found = await scanChecklistFiles(host, settings, session.template, await scanBaseOf(host, folder), session.specs);
      let files = found.files;
      let note = found.isCapped
        ? `Stopped after ${settings.checklistScanMaxFiles} Markdown files (the Checklist search limit setting)`
        : null;
      if (settings.skipGitIgnoredFiles) {
        const kept = await filterGitIgnored(
          files.map((file) => file.path),
          (args, stdin) => host.runGit(folder, args, stdin)
        );
        const keptPaths = new Set(kept.paths);
        files = files.filter((file) => keptPaths.has(file.path));
        note = kept.note ?? note;
      }

      session.candidates = files;
      session.scanNote = note;
      session.scanBase = folder;
    } while (session.isRescanQueued);
  } catch (failure) {
    await showError(host, session, `Could not search for checklist files: ${describe(failure)}`);
  } finally {
    session.isScanning = false;
    await host.setScanning(false);
  }

  await refresh(host, session);
}

/**
 * Reads the checklist files that are switched on into groups, after the spec groups, and shows them
 * with the Other files list.
 *
 * Each file is parsed as a spec file is, a plan narrowed to its task section, and named by its entry.
 * From a folder other than the project root, a file Claude may not read outright is left out when
 * `requireReadPermission` is on, as spec files are. A file that has gone since the search is dropped.
 */
async function refreshOtherGroups(host: Host, session: Session): Promise<void> {
  const base = session.scanBase;
  if (base === null) {
    session.otherSpecs = [];
    await host.setOtherGroups([]);
    return;
  }

  const entries = await publishEntries(host, session);
  const groups: SpecGroup[] = [];
  const files: DiscoveredSpec[] = [];
  const gone = new Set<string>();
  for (const entry of entries) {
    if (!entry.enabled) continue;
    const taskFilePath = join(base, entry.path);
    if (base !== '.' && session.settings.requireReadPermission && !(await host.mayRead(taskFilePath))) continue;

    const stat = await host.stat(taskFilePath).catch(() => undefined);
    const content = stat?.kind === 'file' ? await host.read(taskFilePath).catch(() => undefined) : undefined;
    if (stat === undefined || content === undefined) {
      gone.add(entry.path);
      continue;
    }

    const slash = taskFilePath.lastIndexOf('/');
    const folderPath = slash === -1 ? '.' : taskFilePath.slice(0, slash);
    const group = parseTasks(content, entry.name, taskFilePath, folderPath, session.template);
    groups.push(isPlanFile(taskFilePath) ? toPlanTaskSection(group) : group);
    files.push({ name: entry.name, folderPath, taskFilePath, mtimeMs: stat.mtimeMs });
  }

  if (gone.size > 0) {
    session.candidates = session.candidates.filter((candidate) => !gone.has(candidate.path));
    await publishEntries(host, session);
  }
  session.otherSpecs = files;
  await host.setOtherGroups(groups);
}

/**
 * Works out the Other files list from the last search and the person's saved choices, and shows it.
 *
 * @returns The entries, for the caller to build the switched-on groups from.
 */
export async function publishEntries(host: Host, session: Session): Promise<ChecklistEntry[]> {
  const saved = session.scanBase === null ? {} : await host.loadChoices(session.scanBase);
  const entries = resolveEntries(session.candidates, saved, session.settings);
  await host.setEntries(entries, session.scanNote);
  return entries;
}

/**
 * One tick of the live sync: refreshes only when a known task file's
 * modification time changed, or, every tenth tick, when discovery finds a
 * different set of spec folders. The mods API has no file watcher.
 */
export async function poll(host: Host, session: Session): Promise<void> {
  // A slow disk must not stack ticks up behind one another.
  if (session.isPolling) return;
  session.isPolling = true;

  try {
    session.polls += 1;
    const current =
      session.polls % REDISCOVER_EVERY === 0
        ? (await findSpecs(host, session)).specs
        : await restat(host, session.specs);
    // The checklist files that are switched on are watched as the spec files are.
    const others = await restat(host, session.otherSpecs);
    if (others.length < session.otherSpecs.length && session.scanBase !== null) {
      const base = session.scanBase;
      const kept = new Set(others.map((file) => pathKey(file.taskFilePath)));
      const gone = new Set(
        session.otherSpecs.filter((file) => !kept.has(pathKey(file.taskFilePath))).map((file) => pathKey(file.taskFilePath))
      );
      session.candidates = session.candidates.filter((candidate) => !gone.has(pathKey(join(base, candidate.path))));
    }
    if (signature(current) !== signature(session.specs) || signature(others) !== signature(session.otherSpecs)) {
      await refresh(host, session);
    }
  } catch (failure) {
    await showError(host, session, `Could not check the task files: ${describe(failure)}`);
  } finally {
    session.isPolling = false;
  }
}

/** The known task files with their modification times now; a file that has gone is left out. */
async function restat(disk: Disk, specs: DiscoveredSpec[]): Promise<DiscoveredSpec[]> {
  const current: DiscoveredSpec[] = [];
  for (const spec of specs) {
    const stat = await disk.stat(spec.taskFilePath).catch(() => undefined);
    if (stat?.kind === 'file') {
      current.push({ ...spec, mtimeMs: stat.mtimeMs });
    }
  }
  return current;
}

function signature(specs: DiscoveredSpec[]): string {
  return specs.map((spec) => `${spec.taskFilePath}@${spec.mtimeMs}`).join('|');
}

async function showError(host: Host, session: Session, message: string | null): Promise<void> {
  if (session.shownError === message) return;
  session.shownError = message;
  await host.setError(message);
}

function describe(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure);
}
