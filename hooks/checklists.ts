import { countChecklistItems } from '../core/checklist';
import { frontmatterName, isTasklist, isTasklistOptOut, readFrontmatter } from '../core/frontmatter';
import type { StateTemplate } from '../core/templates';
import { SKIPPED_FOLDERS, join, pathKey, specPatternPrefix } from './discover';
import type { DiscoveredSpec, Disk } from './discover';
import type { Settings } from './settings';

/** The file calls the checklist search needs, as closures over `$.fs` (see Disk). */
export interface ChecklistDisk extends Disk {
  read: (path: string) => Promise<string>;
}

/**
 * The folder a checklist search starts from: `.` for the project root or an absolute folder, as discovery
 * takes it, and that folder's own name, which names a file found directly in it.
 */
export interface ScanBase {
  folder: string;
  name: string;
}

/**
 * A Markdown file outside the spec folders that holds at least one checklist item, as the search found it.
 */
export interface CandidateFile {
  /** Relative to the scan base, with `/` separators. */
  path: string;
  /** The file's name without `.md`. */
  fileName: string;
  /** The name of the folder holding it, or the scan base's own name for a file directly in it. */
  dirName: string;
  /** The name its frontmatter gives it (`title`, else `name`), when it gives one. */
  propName?: string;
  /** Which frontmatter field `propName` came from, so the Other files screen can say so. */
  propKey?: 'title' | 'name';
  /** Whether its frontmatter says `tasklist: true`. */
  isTasklist: boolean;
  /** How many checklist items it holds, by `countChecklistItems`. */
  taskCount: number;
  mtimeMs: number;
}

/** Files larger than this are not read: a checklist that size is a log or a dump, not a task list. */
const MAX_FILE_BYTES = 1024 * 1024;

/**
 * Reads one Markdown file and says whether it is a candidate task list.
 *
 * @param disk Stats and reads paths relative to the project root, or absolute.
 * @param base Where the search started; `path` is relative to it.
 * @param path The file, relative to `base.folder`.
 * @param template The active state template, which decides what counts as a checklist item.
 * @returns The candidate, or `undefined` for a file that is too large, unreadable, holds no checklist
 *   item, or opts out with `tasklist: false`.
 */
export async function inspectFile(
  disk: ChecklistDisk,
  base: ScanBase,
  path: string,
  template: StateTemplate
): Promise<CandidateFile | undefined> {
  const full = join(base.folder, path);
  const stat = await disk.stat(full).catch(() => undefined);
  if (stat?.kind !== 'file' || stat.size > MAX_FILE_BYTES) return undefined;

  const content = await disk.read(full).catch(() => undefined);
  if (content === undefined) return undefined;

  const fields = readFrontmatter(content)?.fields ?? {};
  if (isTasklistOptOut(fields)) return undefined;
  const taskCount = countChecklistItems(content, template);
  if (taskCount === 0) return undefined;

  const parts = path.split('/');
  const fileName = (parts.at(-1) ?? path).replace(/\.md$/i, '');
  const dirName = parts.length > 1 ? (parts.at(-2) ?? base.name) : base.name;
  const propName = frontmatterName(fields);
  const propKey = propName === undefined ? undefined : fields.title?.trim() ? 'title' : 'name';

  return {
    path,
    fileName,
    dirName,
    ...(propName === undefined ? {} : { propName }),
    ...(propKey === undefined ? {} : { propKey }),
    isTasklist: isTasklist(fields),
    taskCount,
    mtimeMs: stat.mtimeMs,
  };
}

/** What a checklist search found, and whether it stopped at the file limit before looking everywhere. */
export interface ScanResult {
  files: CandidateFile[];
  isCapped: boolean;
}

/**
 * Whether the checklist search leaves a folder alone wherever it meets it: dependencies and build output,
 * and any folder whose name starts with `.`, whose checklists are PR templates and tool instructions, not
 * task lists, and which can be large (`.venv`, `.cache`).
 */
export function isSkippedFolderName(name: string): boolean {
  return name.startsWith('.') || SKIPPED_FOLDERS.has(name);
}

/**
 * Finds the Markdown files below `base` that hold a checklist, outside the spec folders.
 *
 * `$.fs` cannot search, so this walks breadth-first with `list`, nearest folders first, which keeps the
 * file limit from being spent deep in one corner. It leaves out the folders `isSkippedFolderName` names,
 * the spec pattern's fixed part (`spec` for `spec/*`) and every spec folder discovery found, and the task
 * files themselves. Links are not followed, so a link loop cannot hold the walk.
 *
 * @param disk Lists, stats and reads paths relative to the project root, or absolute.
 * @param settings The search limits and the spec pattern.
 * @param template The active state template.
 * @param base Where to start; the candidates' paths are relative to it.
 * @param specs The task files discovery found, whose folders are left out.
 * @returns The candidates sorted by path, and whether the file limit cut the search short.
 */
export async function scanChecklistFiles(
  disk: ChecklistDisk,
  settings: Pick<Settings, 'specPathPattern' | 'checklistScanDepth' | 'checklistScanMaxFiles'>,
  template: StateTemplate,
  base: ScanBase,
  specs: readonly DiscoveredSpec[]
): Promise<ScanResult> {
  const prefix = specPatternPrefix(settings.specPathPattern);
  const skippedFolders = new Set(specs.map((spec) => pathKey(spec.folderPath)));
  if (prefix !== '') skippedFolders.add(pathKey(join(base.folder, prefix)));
  const taskFiles = new Set(specs.map((spec) => pathKey(spec.taskFilePath)));

  const files: CandidateFile[] = [];
  let looked = 0;
  let isCapped = false;
  // The folders at the current depth, relative to the base ('' for the base itself).
  let level: string[] = [''];
  for (let depth = 0; level.length > 0 && !isCapped; depth++) {
    const next: string[] = [];
    for (const folder of level) {
      const entries = await disk.list(folder === '' ? base.folder : join(base.folder, folder)).catch(() => []);
      const sorted = [...entries].sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of sorted) {
        const path = folder === '' ? entry.name : `${folder}/${entry.name}`;
        const full = join(base.folder, path);
        if (entry.kind === 'dir') {
          if (depth < settings.checklistScanDepth && !isSkippedFolderName(entry.name) && !skippedFolders.has(pathKey(full))) {
            next.push(path);
          }
          continue;
        }
        if (entry.kind !== 'file' || !/\.md$/i.test(entry.name) || taskFiles.has(pathKey(full))) continue;

        if (looked >= settings.checklistScanMaxFiles) {
          isCapped = true;
          break;
        }
        looked++;
        const candidate = await inspectFile(disk, base, path, template);
        if (candidate !== undefined) files.push(candidate);
      }
      if (isCapped) break;
    }
    level = next;
  }

  return { files: files.sort((a, b) => a.path.localeCompare(b.path)), isCapped };
}

/** Runs `git` with arguments and standard input in the scan base, as `$.process.run` reports it. */
export type RunGit = (args: string[], stdin: string) => Promise<{ exitCode: number; stdout: string }>;

/** What the Other files screen says when git could not be asked which files it ignores. */
export const GIT_IGNORE_FAILED_NOTE = 'Could not ask git which files are ignored; showing all';

/**
 * Drops the paths git ignores, by `git check-ignore --stdin`, run in the scan base.
 *
 * check-ignore exits 0 when it printed ignored paths and 1 when none are ignored. Anything else (no git,
 * not a repository, a timeout) keeps every path, with a note, so the setting never hides files because git
 * failed.
 *
 * @param paths Relative to the scan base, with `/` separators.
 * @returns The paths git does not ignore, in the order given, and a note when git could not be asked.
 */
export async function filterGitIgnored(paths: string[], runGit: RunGit): Promise<{ paths: string[]; note: string | null }> {
  if (paths.length === 0) return { paths, note: null };

  const ran = await runGit(['check-ignore', '--stdin'], `${paths.join('\n')}\n`).catch(() => undefined);
  if (ran?.exitCode === 1) return { paths, note: null };
  if (ran?.exitCode !== 0) return { paths, note: GIT_IGNORE_FAILED_NOTE };

  // git echoes each ignored path as it was given; a Windows build may hand back backslashes.
  const ignored = new Set(
    ran.stdout
      .split('\n')
      .map((line) => line.replace(/\r$/, '').replace(/\\/g, '/'))
      .filter((line) => line !== '')
  );
  return { paths: paths.filter((path) => !ignored.has(path)), note: null };
}

/**
 * Where a checklist file's group name comes from: its frontmatter, its file name, its folder and file name
 * together, or its folder. Saved per file, rather than the name, so a changed title shows up in the tree.
 */
export type NameSource = 'prop' | 'file' | 'dir-file' | 'dir';

/** The sources a saved choice may name; anything else read back from the store is ignored. */
export const NAME_SOURCES: readonly NameSource[] = ['prop', 'file', 'dir-file', 'dir'];

/** One name a checklist file's group can take: where it comes from, the name, and how the source reads. */
export interface NameOption {
  source: NameSource;
  name: string;
  /** `title` or `name` (whichever field gave it), `file name`, `folder and file name` or `folder`. */
  label: string;
}

/** A checklist file as the Other files screen lists it, with the choices that apply to it worked out. */
export interface ChecklistEntry {
  /** Relative to the scan base, with `/` separators. */
  path: string;
  /** The group name the effective source gives. */
  name: string;
  taskCount: number;
  /** Whether its group is shown in the tree. */
  enabled: boolean;
  /** The source the name comes from now. */
  source: NameSource;
  /** Every name it can take, in the order the screen offers them. */
  options: NameOption[];
}

/** What the person chose for one file, as kept in `$.store`; a field left out was never chosen. */
export interface SavedChoice {
  enabled?: boolean;
  source?: NameSource;
}

/**
 * Works out, for each candidate, the names it can take, which one it has, and whether it is on.
 *
 * A file name is offered only when no other file found shares it, compared without regard to case, among
 * all the candidates, not only those switched on: otherwise switching one on would rename another. The
 * folder and file name, and the folder, are always offered. A saved source no longer offered falls back to
 * the default: the frontmatter name, else the file name, else the folder and file name. A file is on when
 * the person said so, else when its frontmatter says `tasklist: true` and the setting allows that.
 *
 * @param files The candidates, in the order to list them.
 * @param saved The person's choices, by path.
 */
export function resolveEntries(
  files: readonly CandidateFile[],
  saved: Readonly<Record<string, SavedChoice>>,
  settings: Pick<Settings, 'autoEnableTasklistFiles'>
): ChecklistEntry[] {
  const fileNameCounts = new Map<string, number>();
  for (const file of files) {
    const key = file.fileName.toLowerCase();
    fileNameCounts.set(key, (fileNameCounts.get(key) ?? 0) + 1);
  }

  return files.map((file) => {
    const options: NameOption[] = [];
    if (file.propName !== undefined) options.push({ source: 'prop', name: file.propName, label: file.propKey ?? 'title' });
    if (fileNameCounts.get(file.fileName.toLowerCase()) === 1) {
      options.push({ source: 'file', name: file.fileName, label: 'file name' });
    }
    options.push({ source: 'dir-file', name: `${file.dirName}/${file.fileName}`, label: 'folder and file name' });
    options.push({ source: 'dir', name: file.dirName, label: 'folder' });

    const choice = saved[file.path] ?? {};
    const chosen = options.find((option) => option.source === choice.source);
    // The options are built in the default's order of preference, and the last two are always there.
    const effective = chosen ?? options.find((option) => option.source !== 'dir') ?? options[0];

    return {
      path: file.path,
      name: effective?.name ?? file.dirName,
      taskCount: file.taskCount,
      enabled: choice.enabled ?? (settings.autoEnableTasklistFiles && file.isTasklist),
      source: effective?.source ?? 'dir',
      options,
    };
  });
}
