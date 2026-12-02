import type { FsEntry, FsStat } from 'claude-code';

import type { Settings } from './settings';

/**
 * The file calls discovery needs. Claude Code only follows `$` inside the
 * hooks module's own file, so the module hands these in as closures over
 * `$.fs` rather than passing `$` itself.
 */
export interface Disk {
  list: (path: string) => Promise<FsEntry[]>;
  stat: (path: string) => Promise<FsStat>;
}

/**
 * A spec folder that holds a task file. Paths use `/` separators and are
 * relative to the project root, or absolute when found from another folder.
 */
export interface DiscoveredSpec {
  name: string;
  folderPath: string;
  taskFilePath: string;
  mtimeMs: number;
}

/** Folders that never hold a project's own specs or task lists: dependencies, build output, git's store. */
export const SKIPPED_FOLDERS: ReadonlySet<string> = new Set(['node_modules', 'dist', '.git']);

/**
 * The fixed part of the spec path pattern: its segments before the first one holding `*`, joined with
 * `/`. `spec` for `spec/*`, empty for `*`, the whole pattern when it has no `*`.
 *
 * Everything below it is spec territory, which the search for other checklist files leaves alone, so a
 * spec folder's other documents are never offered as extra task lists.
 */
export function specPatternPrefix(pattern: string): string {
  const segments = pattern
    .replace(/\\/g, '/')
    .split('/')
    .filter((segment) => segment !== '' && segment !== '.');
  const wild = segments.findIndex((segment) => segment.includes('*'));
  return (wild === -1 ? segments : segments.slice(0, wild)).join('/');
}

/**
 * The project a folder inside the spec area belongs to: the folder above the pattern's fixed part, found in
 * the folder's own path. For `spec/*` and `/work/app/spec/auth` that is `/work/app`.
 *
 * A session started or resumed inside a spec folder, or moved there with `/cd`, has a project root with no
 * `spec/*` of its own. This names the one folder to look in instead, without climbing blindly: a folder whose
 * path does not pass through the spec area gets nothing, so a project with no specs never borrows those of
 * a folder above it, and no Git repository is needed.
 *
 * @param folder The session's project root, absolute.
 * @param pattern The spec path pattern, such as `spec/*` or `docs/specs/*`.
 * @returns The folder above the nearest match of the pattern's fixed part, with `/` separators; undefined when the folder is not inside the spec area, or the pattern has no fixed part.
 */
export function specAreaProject(folder: string, pattern: string): string | undefined {
  const fixed = specPatternPrefix(pattern)
    .split('/')
    .filter((segment) => segment !== '')
    .map((segment) => segment.toLowerCase());
  if (fixed.length === 0) return undefined;

  const parts = normalize(folder).split('/');
  const lower = parts.map((part) => part.toLowerCase());
  // Nearest match first, and never at index 0, which is the drive or the top of the file system.
  for (let start = parts.length - fixed.length; start >= 1; start--) {
    if (fixed.every((segment, offset) => lower[start + offset] === segment)) {
      const project = parts.slice(0, start).join('/');
      return project === '' ? undefined : project;
    }
  }
  return undefined;
}

/**
 * Finds every task file in the spec folders: each of the configured names, in
 * each folder.
 *
 * `$.fs` has no glob and `list` does not recurse, so the pattern is expanded
 * one path segment at a time: a segment with `*` lists the folders found so
 * far and keeps the names it matches, any other segment is appended as is.
 *
 * A folder holding more than one task file (both `tasks.md` and
 * `implementation_plan.md`, say) gives one group per file, each named
 * `<folder> (<file name>)` so they can be told apart, as in the extension.
 *
 * @param disk Lists a folder and stats a path.
 * @param settings Supplies `specPathPattern` and `taskFileNames`.
 * @param base The folder the pattern starts from: `.` for the project root, or an absolute folder, which the paths found then start with.
 * @returns The task files, sorted by name.
 */
export async function discover(
  disk: Disk,
  settings: Pick<Settings, 'specPathPattern' | 'taskFileNames'>,
  base = '.'
): Promise<DiscoveredSpec[]> {
  const segments = settings.specPathPattern
    .replace(/\\/g, '/')
    .split('/')
    .filter((segment) => segment !== '' && segment !== '.');

  let folders = [base];
  for (const segment of segments) {
    if (!segment.includes('*')) {
      folders = folders.map((folder) => join(folder, segment));
      continue;
    }

    const matches = segmentMatcher(segment);
    const expanded: string[] = [];
    for (const folder of folders) {
      // A folder named by the pattern but absent on disk is not an error: it holds no specs.
      const entries = await disk.list(folder).catch(() => []);
      for (const entry of entries) {
        if (entry.kind === 'dir' && !SKIPPED_FOLDERS.has(entry.name) && matches(entry.name)) {
          expanded.push(join(folder, entry.name));
        }
      }
    }
    folders = expanded;
  }

  const specs: DiscoveredSpec[] = [];
  for (const folder of folders) {
    const found: DiscoveredSpec[] = [];
    for (const fileName of settings.taskFileNames) {
      const taskFilePath = join(folder, fileName);
      const stat = await disk.stat(taskFilePath).catch(() => undefined);
      if (stat?.kind === 'file') {
        found.push({ name: baseName(folder), folderPath: folder, taskFilePath, mtimeMs: stat.mtimeMs });
      }
    }
    for (const spec of found) {
      specs.push(found.length > 1 ? { ...spec, name: `${spec.name} (${baseName(spec.taskFilePath)})` } : spec);
    }
  }

  return specs.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The folders to look in from a place Claude is working when the project root
 * holds no spec folders: that folder and each folder above it, nearest first.
 *
 * Claude works below the project it is on (its shell in `packages/app/src`, or
 * deep in `node_modules`; a file it reads in `src/`), so the project is the
 * nearest of these with spec folders, not the folder itself. A walk that starts
 * inside `node_modules`, `.git` or `dist` starts above it, as those never hold a
 * project's specs. It stops at the project root, which was looked in already,
 * and below the top of the drive.
 *
 * @param start Where Claude is working: the shell's folder, a working folder, or a folder Claude touched a file in.
 * @param root The session's project root, if known.
 * @returns Absolute folders with `/` separators; empty when the start is the root.
 */
export function foldersUpward(start: string, root: string | undefined): string[] {
  const parts = normalize(start).split('/');
  const skipped = parts.findIndex((part) => SKIPPED_FOLDERS.has(part));
  let folder = (skipped === -1 ? parts : parts.slice(0, skipped)).join('/');
  const stop = root === undefined ? undefined : pathKey(root);

  const folders: string[] = [];
  // A path with no separator after its first character is a drive or the top of the file system.
  while (folder.lastIndexOf('/') > 0) {
    if (pathKey(folder) === stop) break;
    folders.push(folder);
    folder = folder.slice(0, folder.lastIndexOf('/'));
  }
  return folders;
}

/**
 * A path in a form that compares equal for the same folder: `/` separators,
 * no trailing one, and lower case on a Windows drive, where case does not
 * tell paths apart.
 */
export function pathKey(path: string): string {
  const normalized = normalize(path);
  return /^[a-zA-Z]:/.test(normalized) ? normalized.toLowerCase() : normalized;
}

function normalize(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/+$/, '');
}

/** Turns one pattern segment into a whole-name test; any run of `*` matches any characters. */
function segmentMatcher(segment: string): (name: string) => boolean {
  const source = segment
    .split(/\*+/)
    .map((literal) => literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  const pattern = new RegExp(`^${source}$`, 'i');
  return (name) => pattern.test(name);
}

/** Appends a name to a folder path, leaving out the `.` of the project root. */
export function join(folder: string, name: string): string {
  return folder === '.' ? name : `${folder}/${name}`;
}

function baseName(folder: string): string {
  return folder.split('/').at(-1) ?? folder;
}
