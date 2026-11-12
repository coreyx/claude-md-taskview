import { readFrontmatter } from './frontmatter';
import type { StateTemplate } from './templates';

/**
 * Decides whether a Markdown file outside the spec folders is a task list worth offering.
 *
 * Written for the mod, with no upstream file yet (see UPSTREAM.md). It is stricter than `parseTasks`,
 * which reads any bracket, because here a false match puts a README or a link list on the Other files
 * screen.
 */

// A list item whose brackets hold one character and are followed by a space, as GFM requires of a task.
// The space rules out `- [x](url)`, a link whose text is one character.
const CHECKBOX = /^[ \t]*[-*+][ \t]+\[(.)\](?:\s|$)/;
// A fenced code block's opening or closing line: up to three spaces, then three or more backticks or tildes.
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/**
 * Counts the checklist items in `content` whose state character `template` knows.
 *
 * The frontmatter block and fenced code blocks are skipped, so a checklist quoted as an example in a
 * README does not count. `X` counts as `x`, as `getState` reads it.
 *
 * @param content the whole file
 * @param template the active state template
 * @returns how many items there are
 */
export function countChecklistItems(content: string, template: StateTemplate): number {
  const known = new Set(template.states.map((state) => state.char.toLowerCase()));
  const lines = content.split('\n');
  const start = (readFrontmatter(content)?.endLine ?? -1) + 1;

  let count = 0;
  // The fence that opened the block we are in: its character and length, or null outside one.
  let fence: { char: string; length: number } | null = null;
  for (let index = start; index < lines.length; index++) {
    const line = (lines[index] ?? '').replace(/\r$/, '');
    const fenceMatch = line.match(FENCE);

    if (fence !== null) {
      // A closing fence is the same character, at least as long, and has nothing after it.
      const run = fenceMatch?.[1] ?? '';
      if (run[0] === fence.char && run.length >= fence.length && (fenceMatch?.[2] ?? '').trim() === '') fence = null;
      continue;
    }

    if (fenceMatch !== null) {
      const run = fenceMatch[1] ?? '';
      // A backtick fence's info string may not hold a backtick, or it is inline code, not a fence.
      if (run[0] === '`' && (fenceMatch[2] ?? '').includes('`')) continue;
      fence = { char: run[0] ?? '`', length: run.length };
      continue;
    }

    const char = line.match(CHECKBOX)?.[1];
    if (char !== undefined && known.has(char.toLowerCase())) count++;
  }

  return count;
}
