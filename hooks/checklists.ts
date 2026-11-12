import { countChecklistItems } from '../core/checklist';
import { frontmatterName, isTasklist, isTasklistOptOut, readFrontmatter } from '../core/frontmatter';
import type { StateTemplate } from '../core/templates';
import { join } from './discover';
import type { Disk } from './discover';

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
