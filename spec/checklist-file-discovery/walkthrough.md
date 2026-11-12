# Walkthrough: Show checklist files from outside the spec folders

The pane now finds the Markdown files outside the spec folders that hold a checklist, and lists them on a new Other files screen (`o`). There, each file can be switched on to show as a group after the spec groups, and its group name is picked from a dropdown of four sources. A file whose frontmatter says `tasklist: true` is switched on by itself. The parser now skips a file's frontmatter, in spec files too.

Every automated check passes. The owner ran the manual steps in the terminal: 1 to 5, 8 and 10 passed. In step 6 long names were cut off rather than wrapped. Step 9 was checked by watching the file, not with `git diff`. Step 7, the Desktop Code tab, was skipped. A spike checked the dropdown by hand in the terminal before the plan was approved.

## What Was Implemented

### 0. Spike (throwaway, `scratch/select-spike/`, untracked)
- A `/selects` pane of rows, each with a `Select`, run by the owner in the terminal on 2026-11-12.
- Keyboard picking, Tab order and scrolling with 40 rows all worked.
- A click opens a dropdown, but a click on an option only selects its text, so a pick needs the arrow keys and Enter.
- A name that wraps kept its indent only when the indent was padding on the Box, not leading spaces.
- Once a `Select` had been opened, the pane's hotkeys stopped answering until the pane was reopened. Moving the focus to a Button with `$.ui.focus` after a pick brought them back.
- Esc closes the whole pane while a dropdown is open, as it does in the real pane (`closeOnEscape`).
- Its test is parked as `register.test.ts.txt`, because `claude plugin test .` collects every `*.test.ts` under the repo.

### 1. Core
- **`core/frontmatter.ts`** (new): `readFrontmatter` reads the flat `key: value` fields of a `---` block. It accepts `---` or `...` to close the block and ignores a carriage return after either. It reads no block that never closes. `frontmatterName` takes `title`, else `name`, and `isTasklist` and `isTasklistOptOut` read `tasklist`.
- **`core/checklist.ts`** (new): `countChecklistItems` counts list items whose brackets hold one character the template knows, followed by a space. It leaves out frontmatter and fenced code blocks, following CommonMark's fence rules, so `- [a link](url)` lists and README examples don't count.
- **`core/parse.ts`**: `parseTasks` starts below the frontmatter, keeping the file's line numbers, so toggling still writes the right character.
- **`core/UPSTREAM.md`**: the two new modules are recorded as candidates to port, under the names the extension's plan uses. The frontmatter skip is recorded as a known difference until the extension makes the same change.

### 2. Settings
- **`.claude-plugin/plugin.json`**: `autoEnableTasklistFiles`, `checklistScanDepth`, `checklistScanMaxFiles`, `skipGitIgnoredFiles` and `showOtherFilesDivider`. Validation accepts the `number` type, so the two limits are numbers.
- **`hooks/settings.ts`**: reads them. The limits are clamped to 1–20 and 1–20000, and a whole number written as a string is accepted.

### 3. Finding the files
- **`hooks/discover.ts`**: exports `SKIPPED_FOLDERS` and `join`, and adds `specPatternPrefix`, the fixed part of the spec pattern (`spec` for `spec/*`).
- **`hooks/checklists.ts`** (new):
  - `inspectFile` describes one candidate. It skips files over 1 MiB, files with no checklist and files with `tasklist: false`. It also takes the scan base, and records `propKey`, so the screen can say whether a name came from `title` or `name`.
  - `scanChecklistFiles` walks breadth-first, nearest folders first, within the depth and file limits. It leaves out the spec territory, `node_modules`, `dist`, dot-folders and the task files.
  - `filterGitIgnored` runs `git check-ignore --stdin`. It keeps every file, with a note, when git can't be asked.
  - `resolveEntries` works out each file's options in the order title, file name (when unique among all files found), folder and file name, folder. Its default is the first of those except the folder. A file is on when the person said so, else when `tasklist: true` and the setting allow it.

### 4. Sync
- **`hooks/sync.ts`**:
  - `Host` gains `root`, `runGit`, `loadChoices`, `saveChoice`, `setEntries`, `setScanning` and `setOtherGroups`. `Session` gains the candidates, the scan base and the other files' task files.
  - `rescan` searches below the folder the spec groups come from. A call made while a search runs folds into one more search. A move of the spec groups to another folder searches there.
  - `refresh` builds the groups of the files that are on, narrowing a plan to its task section and applying `requireReadPermission` outside the root.
  - `poll` watches those files as it watches spec files, and drops one that has gone.
  - `noteMarkdownWrite` adds, updates or drops a Markdown file Claude writes, at once, by the same rules as the search.

### 5. The pane
- **`types/index.d.ts`**: the new state (`otherGroups`, `view`, `checklistFiles`, `checklistNote`, `isScanning`) and the `ChecklistEntry`, `NameOption` and `NameSource` types. `Same<>` checks in `register.tsx` keep them in step with `hooks/checklists.ts`.
- **`hooks/rows.ts`**: the other groups follow the spec groups, under an `Other files` divider row when the setting is on. Their indices carry on from the spec groups', so row keys and `findTask` work over both lists. They keep the name picked for them when `useH1AsGroupName` is on. Expand all and Collapse all cover them.
- **`hooks/register.tsx`**:
  - Choices are kept in `$.store` under `checklistChoices:<the scan base's absolute path>`, so a shell `cd` finds them. A malformed value is dropped field by field.
  - A search runs at session start and on Refresh. The `tool.call` hook passes Claude's Markdown writes on.
  - The tree has an **Other files** button (`o`).
  - The Other files screen has **← Tasks** (`t`) and **Rescan** (`r`), status lines, and one entry per file:
    - one Button holding the checkbox and the path, which is shortened from the left;
    - a dim task count;
    - an indented **Name:** `Select`, after which the focus goes back to the entry's Button.

  Plain text replaces a dropdown with one option, and stands in on a surface without `Select`.
- **`hooks/register.tsx`** (separate fix, `1eebd9e`): the `tool.call` hook reads its arguments by name. The tool types Claude Code 2.1.322 generated this morning include connected MCP tools that take an argument named `tool`. That argument collided with the envelope's own, so `e.tool` stopped narrowing and the type-check failed, though the code ran correctly.

### 6. Docs
- **`README.md`**: the `o` key, a section on checklist files outside the spec folders with a `tasklist: true` example, the five settings, and a note that the extension's version hasn't shipped yet.

### Deviations from the plan, all small
- **TASK-14 and TASK-20 landed in one commit.** Neither type-checks without the other, so TASK-18 was done first.
- **`Host.root` replaces the planned `rootName`.** `noteMarkdownWrite` needs the root's path to turn a tool's absolute path into a relative one.
- **TASK-19 also draws the divider row.** The row drawer has to handle every row kind for the type-check to pass. TASK-22 had listed this.
- **The checkbox and the path are one Button.** Clicking the path then switches the file, as in the spike, and a row costs one focus stop before its dropdown.

## Verification & Test Results

### Automated Tests
- `npm test` (`core/core.spec.ts`, vitest): 70 passed, 10 of them new. **Passed**
  - `readFrontmatter` reads fields, strips quotes and inline comments, and finds no block when there is none or it never closes.
  - `frontmatterName`, `isTasklist` and `isTasklistOptOut` behave as specified.
  - `countChecklistItems` handles templates, links, empty brackets, fences of both kinds and lengths, and frontmatter.
  - `parseTasks` leaves out a checkbox in frontmatter and keeps line numbers and bracket columns.
- `npm run test:mod` (`hooks/register.test.ts`): 93 passed, 24 of them new, 12 cases on each of `terminal` and `desktop`. **Passed**
  1. The screen lists exactly `docs/todo.md` and `notes/todo.md`. It leaves out `README.md` (a fenced example), `node_modules`, `.github` and the `tasklist: false` file.
  2. Option order and labels are right: the shared `todo` file name is not offered, and the default is `docs/todo  (folder and file name)`. A `title` comes first.
  3. Switching a file on adds its group after the spec groups, under the divider. With `showOtherFilesDivider` off there is no divider.
  4. A pick renames the group and is saved. Choices are read back from the store, and a stale source or a wrongly typed value falls back to the default.
  5. A `tasklist: true` file is on without a press and stays off once switched off. With `autoEnableTasklistFiles` off it is off.
  6. Pressing a task in an other file writes one character.
  7. The file limit shows its note.
  8. A `Write` tool call creating a `tasklist: true` file adds its group without a Rescan.
  9. The hotkeys are `o`, `t` and `r`.
  10. Git-ignored files are left out, and every file is kept, with the note, when git fails.
- `npm run typecheck`: clean. **Passed**
- `claude plugin validate .`: passed. **Passed**
- Scratch checks, `npx vitest run --config scratch/vitest.config.ts` (`scratch/`, untracked): 57 passed. **Passed**
  - They cover the hooks below the pane against a fake host: the walk's depth, limit, base and spec exclusions, `resolveEntries`, `rescan` folding overlapping calls and following a move of the specs, the poll, `requireReadPermission`, and `noteMarkdownWrite`.

The test kit does not answer a mod's own `$.ui.focus`. So the focus move after a pick is covered only by the spike and manual step 5, and the code ignores a refused move.

### Regression Testing
- The 69 pane tests from before this spec still pass. One changed: the check that every path is read under the project root now accepts the root itself, which the search lists.
- The 60 core tests from before this spec still pass.

## Manual Verification

Run from the branch with `claude --plugin-dir .`, in a folder with spec folders. Disable the installed copy of the mod first, so its toolbar doesn't double up.

1. In this repository, run `/md-tasks` and press `o`. The Other files screen lists the Markdown files with checklists outside `spec/`, which may include `scratch/` content, and none is switched on.
2. Ask Claude to write `docs/try.md` with a `title: Try` frontmatter and two `- [ ]` items. Without a Rescan, the screen lists it, switched off, with `Name: Try  (title)`. The tree has no `Try` group yet.
3. Add `tasklist: true` to that file's frontmatter, by hand in an editor, then press Refresh. A `Try` group appears under `Other files` without being switched on. Switch it off on the Other files screen and press Refresh again: it stays off.
4. Switch it on again. Tab to its dropdown, open it with Enter, pick `docs  (folder)` with the arrows and Enter, then go back with `t`. The group is now called `docs`. Restart the session: it is still `docs`, and still on.
5. On the Other files screen, pick a name from a dropdown, then press `r`: it rescans, and `t` then goes back to the tree. Open a dropdown and press Esc: the pane closes. Reopen it with `/md-tasks`: the hotkeys work.
6. Narrow the pane or the terminal until a long name wraps. Its wrapped lines stay indented under the path.
7. Repeat steps 1, 2 and 4 in the Desktop Code tab.
8. Turn on `skipGitIgnoredFiles` in `/config`, make a `scratch/notes.md` with a checklist (`scratch/` is ignored), and Rescan. It is not listed. Turn the setting off and Rescan: it is.
9. Tick a task in an other-files group. `git diff` shows one character changed.
10. Delete `docs/try.md`. Within a few seconds its group is gone from the tree and its row from the Other files screen.

Remove `docs/try.md` and `scratch/notes.md` afterwards.

Result (2026-11-12), in the terminal, from the branch with `claude --plugin-dir .`:

- Steps 1 to 5: passed.
- Step 6: long names in the dropdown did not wrap; the terminal cut them off at the pane's edge. In the spike, with no fixed width on the pane's outer Box, they wrapped. The real pane sets one (`width={columns}`), which is the likely difference.
- Step 7: skipped.
- Step 8: passed. A git-ignored file was left out with `skipGitIgnoredFiles` on and listed with it off.
- Step 9: the tick changed the file on disk. `git diff` showed nothing, because the test files were not tracked. The one-character write is also checked by automated pane case 6.
- Step 10: passed.

Also in step 1, a file whose items were all `[/]` was not listed: that copy of the mod read its settings from the `md-taskview@inline` key, where the template was still Standard (GFM), which has no `[/]` state. That is as designed, and the README now says that the template decides which files are found.

## Follow-ups
- **The extension's side.** Its plan for the same feature is approved, with the same sources, order and defaults, and implementation has not started. Once it lands, port its `src/parser/Frontmatter.ts` and `src/parser/ChecklistCount.ts` changes, or check they match, and remove the frontmatter entry from `UPSTREAM.md`'s known differences.
- **A rename or move loses a file's choices**, since they are kept by path. The extension's plan does the same.
- **Leaving an open dropdown by Tab or a click elsewhere was not tried.** It may leave the hotkeys dead until the pane is reopened, since the focus fix runs only on a pick.
- **The generated tool types depend on the connected MCP servers.** The `tool.call` fix keeps this mod's type-check independent of them. A report of the collision to Claude Code is worth making.
