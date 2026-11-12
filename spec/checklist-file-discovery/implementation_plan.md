---
status: approved
---

# Show checklist files from outside the spec folders

The pane finds Markdown files outside the spec folders that hold at least one checklist item, and lists them on a second screen of the pane, where each can be switched on to show as an ordinary task group after the spec groups. Each file's group name comes from its frontmatter (`title`, else `name`), its file name, its folder and file name together, or its folder's name, picked per file from a dropdown of the names themselves. A file whose frontmatter says `tasklist: true` is switched on without being asked for, so tools can write task lists that show up by themselves.

**Related documents**
- [Product](https://github.com/coreyx/vscode-md-taskview/blob/main/spec/vscode-md-taskview/product.md)
- [The mod's founding plan](../claude-md-taskview/implementation_plan.md)

## User Review Required

> [!IMPORTANT]
> **The parser starts skipping frontmatter, in every file, spec files included.** A `---` block at the top of a file is no longer read for headings or tasks. Spec documents only keep `status:` there, so nothing they show changes, but `core/parse.ts` then differs from the extension's parser until the extension makes the same change. The VS Code session has been sent a brief for the same feature that includes this; `core/UPSTREAM.md` records the difference until then.

> [!IMPORTANT]
> **`tasklist: true` switches a file on with nobody pressing anything.** That is what the convention is for, and it is governed by the new `autoEnableTasklistFiles` setting (on by default). A file switched off by hand stays off, whatever its frontmatter says. From a folder other than the project root, `requireReadPermission` still applies to these files, as it does to spec files.

> [!IMPORTANT]
> **In the terminal, a dropdown leaves the pane's hotkeys dead.** The spike (`scratch/select-spike`) found that once any `Select` has been opened, the pane's Button hotkeys stop responding, even after it closes, until the pane is reopened. A mod cannot change how the `Select` handles keys. The plan works around it by moving the focus back to the row's checkbox after each pick (`$.ui.focus`), and the spike confirmed that this brings the hotkeys back. Esc while a dropdown is open closes the whole pane, as Esc always does here (`closeOnEscape`), and reopening it restores the hotkeys. Leaving an open list any other way, by Tab or a click elsewhere, was not tried and may leave the hotkeys dead until the pane is reopened. Buttons can still be pressed with Tab and Enter, or clicked, either way.

> [!NOTE]
> **A dropdown option is picked with the keyboard.** In the terminal a click opens the list, but a click on an option only selects its text. The arrow keys and Enter pick.

> [!NOTE]
> **The search is not part of the 1.5-second poll.** A full walk of the project runs when the session starts, on the toolbar's Refresh, when the Other files screen opens, and on its Rescan. A Markdown file Claude writes or edits is checked on its own straight away, through the `tool.call` hook that already exists. A file another program creates appears at the next of those. Files that are switched on are then polled like spec files.

> [!NOTE]
> **Only explicit choices are saved.** A press on a file's checkbox, or a pick of its name, is kept in `$.store`, per project folder, and survives restarts. What is saved is the name's source, not the name, so a renamed file or a changed `title` shows up in the tree. Being on because of `tasklist: true`, and the default name, are worked out each time. So turning `autoEnableTasklistFiles` off removes every file that was on only for that reason.

> [!NOTE]
> **What counts as a checklist item when searching** is a list item whose brackets hold exactly one character that the active template knows (`[ ]`, `[x]`, and the others in Obsidian Tasks), outside fenced code blocks and frontmatter. So `- [a link](url)` lists and checklist examples inside code blocks don't qualify a README. Once a file is switched on it is parsed as spec files are, which still reads every bracket.

> [!NOTE]
> Two groups can still end up with the same name, say `a/docs/todo.md` and `b/docs/todo.md`, which both give `docs/todo`. The pane allows that. The Other files screen shows each file's path, and a `title` in the frontmatter tells them apart.

## Open Questions

None at this time.

Decided on 2026-11-11:

- **No file-name pattern for task lists.** The frontmatter convention is the only automatic route. Knowing whether a file holds a checklist means reading it, so the frontmatter check costs nothing extra. A path pattern would only save time by giving up auto-detection.
- **`tasklist: false` hides a file** from the Other files screen altogether.
- **Folders whose names start with `.` are not searched.** Their checklists are PR templates and skill instructions, not task lists, and folders such as `.venv` and `.cache` can be large.

Decided on 2026-11-12, after the spike:

- **The name is picked from a dropdown of the names**, each labelled with its source, in place of File/Dir/Prop radios. It sits on its own line, indented under the path, as the spike showed reads best. This follows the VS Code session's redesign.
- **A fourth source, folder and file name** (`notes/todo`), is offered for every file, and is the default once the file name is not unique.
- **Moving the focus after a pick brings the hotkeys back.** In the spike, after a pick the focus went to the row's checkbox and the `p` hotkey worked again. So the dropdown stays, and a Button that steps through the names on each press was not needed.
- **TASK-24 is dropped.** It collapsed the radio labels to `F D P` on a narrow pane, and there are no radios now. Its number is not reused.

## Proposed Changes

### 1. Core

#### [NEW] `core/frontmatter.ts`
- [ ] **TASK-1:** Add `readFrontmatter(content: string): { fields: Record<string, string>; endLine: number } | undefined`. A block opens with `---` on the first line and closes at the next `---` or `...` line; trailing spaces, tabs and a carriage return on those lines are ignored. A block that never closes is no block, and the result is `undefined`. Only top-level `key: value` scalar lines are read. Matching single or double quotes are stripped from a value, and nested, list and comment lines are skipped. `endLine` is the zero-based index of the closing line.
- [ ] **TASK-2:** Add `frontmatterName(fields)`, which returns `title` when it is non-empty after trimming, else `name`, else `undefined`. Add `isTasklist(fields)`, true when `tasklist` is `true` in any case, and `isTasklistOptOut(fields)`, true when it is `false` in any case.

#### [NEW] `core/checklist.ts`
- [ ] **TASK-3:** Add `countChecklistItems(content: string, template: StateTemplate): number`. It counts the lines that are list items (`-`, `*` or `+`, any indent) whose brackets hold exactly one character that names one of `template.states` (`X` counts as `x`). It skips the frontmatter block from `readFrontmatter` and lines inside fenced code blocks: a fence opens with three or more backticks or tildes, and closes with at least as many of the same character.

#### [MODIFY] `core/parse.ts`
- [ ] **TASK-4:** In `parseTasks`, start the line loop after `readFrontmatter(content)?.endLine` when there is a block. Line numbers, ids and bracket ranges stay those of the whole file, so toggling still writes the right character.

#### [MODIFY] `core/core.spec.ts`
- [ ] **TASK-5:** Cover `readFrontmatter`, `frontmatterName`, `isTasklist`, `countChecklistItems`, and a `parseTasks` input with a checkbox inside its frontmatter. The cases are listed under Automated Tests below.

#### [MODIFY] `core/UPSTREAM.md`
- [ ] **TASK-6:** Record `frontmatter.ts` and `checklist.ts` as written in the mod, with no upstream file, and as candidates to port. Under "Known differences in behaviour", record that `parseTasks` skips frontmatter here and not upstream, until the extension's version of this feature lands.

### 2. Settings

#### [MODIFY] `.claude-plugin/plugin.json`
- [ ] **TASK-7:** Add five `userConfig` fields:
  - `autoEnableTasklistFiles`: boolean, default `true`, title "Turn on tasklist files". Shows a file whose frontmatter has `tasklist: true` without it being switched on by hand.
  - `checklistScanDepth`: number, default `6`, title "Checklist search depth". How many folders deep below the project folder to look.
  - `checklistScanMaxFiles`: number, default `2000`, title "Checklist search limit". How many Markdown files to look at before stopping.
  - `skipGitIgnoredFiles`: boolean, default `false`, title "Skip git-ignored files".
  - `showOtherFilesDivider`: boolean, default `true`, title "Show Other files divider".

  Use the manifest's `number` type if `claude plugin validate .` accepts it in `userConfig`. Otherwise make them strings, as `specPathPattern` is, and say so in the descriptions.

#### [MODIFY] `hooks/settings.ts`
- [ ] **TASK-8:** Add the five fields to `Settings` and read them in `readSettings`. A number, or a string holding a whole number, is clamped to 1–20 for the depth and 1–20000 for the file limit. Anything else falls back to the default.

### 3. Finding the files

#### [MODIFY] `hooks/discover.ts`
- [ ] **TASK-9:** Export `SKIPPED_FOLDERS`. Add `specPatternPrefix(pattern)`, which returns the segments of `specPathPattern` before the first one holding `*` (`spec` for `spec/*`, empty for `*`). Everything under that prefix is treated as spec territory.

#### [NEW] `hooks/checklists.ts`
- [ ] **TASK-10:** Add the `CandidateFile` type: `{ path, fileName, dirName, propName?, isTasklist, taskCount, mtimeMs }`. `path` is relative to the scan base with `/` separators. `fileName` has its `.md` removed. `dirName` is the containing folder's name, or the base folder's own name for a file at the top. Add `inspectFile(host, path, template)`, which stats the file, skips one over 1 MiB, reads it, and returns a `CandidateFile` when `countChecklistItems` is at least 1 and the frontmatter does not opt out (`isTasklistOptOut`), else `undefined`.
- [ ] **TASK-11:** Add `scanChecklistFiles(host, settings, template, base, specFolders): Promise<{ files: CandidateFile[]; isCapped: boolean }>`. It walks breadth-first from `base` with `host.list`, down to `checklistScanDepth` levels. It skips `SKIPPED_FOLDERS`, any folder whose name starts with `.`, the `specPatternPrefix` folder, every folder in `specFolders`, and the task files themselves. It takes `.md` files in any letter case, stops after `checklistScanMaxFiles` of them and sets `isCapped`, and keeps what `inspectFile` returns. The results are sorted by path.
- [ ] **TASK-12:** Add `filterGitIgnored(paths, runGit)`. It runs `git check-ignore --stdin` in the base folder with the paths on stdin, one per line. Exit 0 drops the paths it prints. Exit 1 means none are ignored. Any other result keeps every path and returns a note for the Other files screen ("Could not ask git which files are ignored; showing all").
- [ ] **TASK-13:** Add the `NameSource` type, `'prop' | 'file' | 'dir-file' | 'dir'`, and `resolveEntries(files, saved, settings): ChecklistEntry[]`, which is pure. For each file it works out:
  - the options it offers, in this order, each a `{ source, name }`:
    - `prop` with `propName`, when it is set;
    - `file` with `fileName`, when no other found file has the same `fileName` (compared without regard to case);
    - `dir-file` with `<dirName>/<fileName>`, always;
    - `dir` with `dirName`, always.
  - the effective source: the saved one if still offered, else `prop`, then `file`, then `dir-file`;
  - whether it is on: the saved `enabled`, else `autoEnableTasklistFiles && isTasklist`;
  - and the resulting display name, the effective option's `name`.

### 4. Sync

#### [MODIFY] `hooks/sync.ts`
- [ ] **TASK-14:** Extend `Host` with:
  - `runGit(args, stdin)`;
  - `loadChoices(base)` and `saveChoice(base, path, change)`;
  - `setEntries(entries, note)`, `setScanning(flag)` and `setOtherGroups(groups)`.

  Extend `Session` with `candidates`, `otherSpecs: DiscoveredSpec[]`, `scanBase: string | null` and `isScanning`.
- [ ] **TASK-15:** Add `rescan(host, session)`. Its base is the folder the spec groups came from (`source`, or the project root). It runs `scanChecklistFiles`, then `filterGitIgnored` when `skipGitIgnoredFiles` is on, stores the candidates and their entries, and calls `refresh`. Overlapping calls fold into one (`isScanning`). `refresh` calls it when the base differs from `scanBase`.
- [ ] **TASK-16:** In `refresh`, after the spec groups, parse each candidate that is on, in path order, into a `SpecGroup` named by its entry. Plan files keep the `toPlanTaskSection` rule. From a base other than the project root, each file must pass `host.mayRead` when `requireReadPermission` is on. The groups go to `setOtherGroups` and the files to `session.otherSpecs`. `poll` restats `otherSpecs` with the spec files, and its signature covers both. A file that has gone is dropped from the candidates at that poll.
- [ ] **TASK-17:** Add `noteMarkdownWrite(host, session, path)`. For a `.md` path under the scan base and outside every folder the scan skips (spec territory, `SKIPPED_FOLDERS`, folders starting with `.`), it runs `inspectFile` again, then adds, updates or removes the candidate. When the set of files that are on changed, it refreshes.

### 5. The pane

#### [MODIFY] `types/index.d.ts`
- [ ] **TASK-18:** Add to `PluginState['md-taskview']`:
  - `otherGroups: SpecGroup[]`;
  - `view: 'tree' | 'files'`;
  - `checklistFiles: ChecklistEntry[]`, where an entry is `{ path, name, taskCount, enabled, source, options }` and `options` is the `{ source, name }[]` from TASK-13;
  - `checklistNote: string | null`, for the limit-reached or git note;
  - `isScanning: boolean`.

  `ChecklistEntry` and `NameSource` are repeated in the file, as the contract requires, with `Same<>` checks against `hooks/checklists.ts` in `register.tsx`.

#### [MODIFY] `hooks/rows.ts`
- [ ] **TASK-19:** `buildRows` takes `otherGroups` and `showOtherFilesDivider`. After the spec groups' rows it emits a `DividerRow` (`{ kind: 'divider', key: 'other-files', label: 'Other files' }`) when the setting is on and there are other groups, then their rows. `collapsibleIds` takes both lists, so Expand all and Collapse all cover them.

#### [MODIFY] `hooks/register.tsx`
- [ ] **TASK-20:** Add atoms for the new state. Add top-level `loadChoices($, base)` and `saveChoice($, base, path, change)` over `$.store` key `checklistChoices:<pathKey(base)>`, holding `{ [path]: { enabled?: boolean; source?: NameSource } }`. A saved source that is not a `NameSource` is ignored. Add `runGit` over `$.process.run(['git', ...args], { cwd: base, stdin })`, and wire all of these into `hostOf`.
- [ ] **TASK-21:** Run `rescan` after the first `refresh` on `session.start`, and from the toolbar's Refresh. In the existing `tool.call` hook, pass a written or edited `.md` path to `noteMarkdownWrite`.
- [ ] **TASK-22:** In the tree view:
  - add a toolbar Button `Other files` (hotkey `o`), which sets `view` to `files` and starts `rescan`;
  - draw the divider row as dim Text;
  - show the "No … found" line only when there are neither spec groups nor other groups.
- [ ] **TASK-23:** Draw the Other files view when `view` is `files`.
  - **Toolbar:** `← Tasks` (hotkey `t`, back to the tree) and `Rescan` (hotkey `r`). Each hotkey is the first letter of its label, which is the rule for every new button.
  - **Status lines:** a dim `Scanning…` line while `isScanning`, the `checklistNote` if there is one, and when nothing was found, "No Markdown files with checklists found outside the spec folders."
  - **First line of each entry:**
    - a `☑`/`☐` Button, which saves `enabled` flipped;
    - the path, shortened from the left with `…` so its end stays visible;
    - a dim `<n> tasks`.
  - **Second line**, in a Box with left padding under the path, so a name that wraps keeps the indent:
    - a `Select` labelled `Name:`, keyed after the entry's path. Its options are the entry's `options`, each labelled `<name>  (<source label>)`, where the source labels are `title` (or `name` when the frontmatter had only `name`), `file name`, `folder and file name` and `folder`. Its value is the effective source.
    - A pick saves `source`, then calls `$.ui.focus` onto the entry's checkbox Button, to give the pane's hotkeys back (see User Review Required). A refused or failed focus move is ignored.
    - An entry with a single option shows `Name: <name>  (<source label>)` as dim Text instead. With `dir-file` and `dir` always offered this does not happen today, but it keeps a one-option dropdown from ever being drawn.
  - Rows follow the surface rules `drawPressable` already applies for the terminal and the Desktop Code tab.

#### [MODIFY] `hooks/register.test.ts`
- [ ] **TASK-25:** Cover the pane cases listed under Automated Tests below, looped over `terminal` and `desktop`.

### 6. Docs

#### [MODIFY] `README.md`
- [ ] **TASK-26:** Under Use, describe the Other files screen, the four name sources and the `tasklist: true` convention, and that a name is picked with the arrow keys and Enter. Add the five settings to the Settings table, and note under "Differences from the VS Code extension" anything still differing when this ships.

## Verification Plan

### Automated Tests

`core/core.spec.ts` (vitest, `npm test`):
1. `readFrontmatter` reads `title`, `name` and `tasklist` from a block. It strips quotes, ignores a trailing carriage return on the `---` lines, and returns `undefined` for a block that never closes and for a file with no block.
2. `frontmatterName` prefers `title` to `name`, and skips an empty `title`. `isTasklist` and `isTasklistOptOut` read `true`, `True` and `false`, and are both false when the key is absent.
3. `countChecklistItems` counts `- [ ]`, `* [x]` and `+ [/]` under the Obsidian template. It counts `[/]` as 0 under Standard, `- [a link](url)` as 0, checkboxes inside a fenced code block as 0, and a checkbox inside frontmatter as 0.
4. `parseTasks` ignores a checkbox inside frontmatter, and keeps the original line number and bracket columns for a task below it.

`hooks/register.test.ts` (`npm run test:mod`):
1. A project with `spec/a/tasks.md`, `docs/todo.md` (a checklist), `notes/todo.md` (a checklist), `README.md` (a fenced example only), `node_modules/x/list.md` (a checklist), `.github/pull_request_template.md` (a checklist) and `drafts/skip.md` (a checklist, `tasklist: false`) lists exactly the two `todo.md` files on the Other files screen.
2. Both `todo.md` files offer no file name option, because the name isn't unique, and default to folder and file name: their groups are `docs/todo` and `notes/todo`. Their options are, in order, `docs/todo  (folder and file name)` and `docs  (folder)`. A file with `title: Release` defaults to its title and names its group `Release`, with options for title, file name, folder and file name, and folder.
3. Pressing a file's `☐` adds its group after the spec groups, under an `Other files` divider. With `showOtherFilesDivider` off there is no divider.
4. Picking another name in the dropdown renames the group. Both the pick and the checkbox survive a reload of the mod, because they are read back from the store. A saved source no longer offered (a file name that stopped being unique) falls back to the default.
5. A file with `tasklist: true` is on without a press. With `autoEnableTasklistFiles` off it is off. Switched off by hand, it stays off with the setting on.
6. Pressing a task in an other-files group writes one character to that file.
7. With `checklistScanMaxFiles` at 1, the Other files screen shows the limit note.
8. A `Write` tool call creating `plans/new.md` with `tasklist: true` adds its group without a Rescan.
9. The toolbar buttons on the Other files screen carry the hotkeys `t` and `r`, and the tree's `Other files` button carries `o`.
10. With `skipGitIgnoredFiles` on and `runGit` answering that a path is ignored, that file is not listed. When `runGit` fails, every file is listed with the note.

The test kit does not answer a mod's own `$.ui.focus`, so the focus move after a pick is checked by hand (Manual Verification, step 5).

Also, `claude plugin validate .` reports no refusals, and `npm run typecheck` passes.

### Manual Verification

1. In this repository, run `/md-tasks` and press `o`. The Other files screen lists the Markdown files with checklists outside `spec/`, which includes `scratch/` content if any qualifies, and none is switched on.
2. Create `docs/try.md` with a `title: Try` frontmatter and two `- [ ]` items, by asking Claude to write it. Without a Rescan, the Other files screen lists it, switched off, with `Name: Try  (title)`. The tree has no `Try` group yet.
3. Add `tasklist: true` to that file's frontmatter, by hand in an editor, then press Refresh. A `Try` group appears under `Other files` without being switched on. Switch it off on the Other files screen and Refresh again: it stays off.
4. Switch it on again. Tab to its dropdown, open it with Enter, pick `docs  (folder)` with the arrows and Enter, then go back with `t`. The group is now called `docs`. Restart the session: it is still `docs`, and still off or on as left.
5. On the Other files screen, pick a name from a dropdown, then press `r`: it rescans, and `t` then goes back to the tree. Open a dropdown and press Esc: the pane closes. Reopen it with `/md-tasks`: the hotkeys work.
6. Narrow the pane or the terminal until a long name wraps. Its wrapped lines stay indented under the path, and the first line of the entry does not wrap.
7. Repeat steps 1, 2 and 4 in the Desktop Code tab.
8. Turn on `skipGitIgnoredFiles` in `/config`, then make a `scratch/notes.md` with a checklist (`scratch/` is ignored) and Rescan. It is not listed. Turn the setting off and Rescan: it is.
9. Tick a task in an other-files group. `git diff` shows one character changed.
10. Delete `docs/try.md`. Within a few seconds its group is gone from the tree and its row from the Other files screen.

## Visual design application

No `design-system.md` or `art-bible.md` exists for this product, so there is nothing to apply. The Other files screen reuses the pane's existing toolbar, dim text and pressable-row styles, `☑ ☐` follow the glyph style the tree already uses, and the name dropdown is the surface's own `Select`, as the spike drew it.
