/**
 * Reads the YAML frontmatter block at the top of a Markdown file, as far as task lists need it.
 *
 * Written for the mod, with no upstream file yet (see UPSTREAM.md). It is not a YAML parser: only the
 * flat `key: value` lines are read, which is all a group name and the `tasklist` flag need, and it keeps
 * `core/` free of dependencies.
 */

/** The frontmatter block of a file: its flat fields, and where the block ends. */
export interface Frontmatter {
  /** Each top-level `key: value` line's value, by key, with matching quotes removed. */
  fields: Record<string, string>;
  /** Zero-based index of the line that closes the block. */
  endLine: number;
}

// The fence lines, allowing what an editor or a Windows checkout leaves after them.
const OPEN_FENCE = /^---[ \t\r]*$/;
const CLOSE_FENCE = /^(?:---|\.\.\.)[ \t\r]*$/;
// A top-level key: no indent, so nested mappings are left out, and a value after the colon.
const FIELD = /^([A-Za-z_][\w-]*):[ \t]+(.*?)[ \t\r]*$/;

/**
 * Finds the frontmatter block of `content` and reads its flat fields.
 *
 * A block opens with `---` on the first line and closes at the next `---` or `...` line. Indented
 * lines, list items, comments and keys with nothing after the colon (which open a nested value) are
 * skipped.
 *
 * @param content the whole file
 * @returns the block, or `undefined` when the file has none or its block never closes
 */
export function readFrontmatter(content: string): Frontmatter | undefined {
  const lines = content.split('\n');
  if (!OPEN_FENCE.test(lines[0] ?? '')) return undefined;

  const fields: Record<string, string> = {};
  for (let index = 1; index < lines.length; index++) {
    const line = lines[index] ?? '';
    if (CLOSE_FENCE.test(line)) return { fields, endLine: index };

    const match = line.match(FIELD);
    if (match === null) continue;
    const value = scalarValue(match[2] ?? '');
    if (value !== undefined) fields[match[1] ?? ''] = value;
  }

  // An unclosed block is ordinary text that happens to start with a rule, as Markdown renderers read it.
  return undefined;
}

/**
 * The text of a YAML scalar as written after a key: matching quotes removed, or an unquoted value's
 * trailing ` # comment` dropped.
 *
 * @returns the value, or `undefined` when nothing is left once a comment is removed
 */
function scalarValue(raw: string): string | undefined {
  const quote = raw[0];
  if ((quote === '"' || quote === "'") && raw.length >= 2 && raw.endsWith(quote)) return raw.slice(1, -1);
  if (raw.startsWith('#')) return undefined;

  return raw.replace(/[ \t]+#.*$/, '');
}

/**
 * The group name a file's frontmatter gives itself: `title`, else `name`.
 *
 * @returns the name, or `undefined` when neither is set to more than whitespace
 */
export function frontmatterName(fields: Record<string, string>): string | undefined {
  const title = fields.title?.trim();
  if (title) return title;
  const name = fields.name?.trim();
  return name ? name : undefined;
}

/** Whether the frontmatter asks for the file to be shown as a task list (`tasklist: true`). */
export function isTasklist(fields: Record<string, string>): boolean {
  return fields.tasklist?.trim().toLowerCase() === 'true';
}

/** Whether the frontmatter asks for the file never to be offered as a task list (`tasklist: false`). */
export function isTasklistOptOut(fields: Record<string, string>): boolean {
  return fields.tasklist?.trim().toLowerCase() === 'false';
}
