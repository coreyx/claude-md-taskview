# Markdown Tasks for Claude Code (`claude-md-taskview`)

A Claude Code mod that draws the milestone and task tree of your `spec/*/tasks.md` and `spec/*/implementation_plan.md` files in a pane beside the transcript, in the terminal and in the Claude Desktop Code tab. It lets you follow an agent's progress through a task list, and tick tasks yourself, without opening an editor.

It is the same product as the [Markdown Tasks View extension for VS Code](https://github.com/coreyx/vscode-md-taskview), on a second host. The parser is a copy of the extension's, so both read a task file the same way.

## Requirements

Claude Code v2.1.287 or newer. Mods are an early-access part of Claude Code and their API may change between releases.

## Install

Try it from a clone, for one session:

```bash
git clone https://github.com/coreyx/claude-md-taskview.git
claude --plugin-dir ./claude-md-taskview
```

Install it for every session:

```text
/plugin install md-taskview --marketplace coreyx/claude-md-taskview
```

The Desktop Code tab takes no `--plugin-dir` flag. To try a clone there, name its absolute path in `CLAUDE_CODE_PLUGIN_DIRS`, in the environment the app starts from or in the `env` block of `~/.claude/settings.json`, then restart the app.

## Use

Run `/md-tasks` in a folder that holds `spec/<name>/tasks.md` or `spec/<name>/implementation_plan.md` files. The pane opens beside the transcript; it never opens by itself.

For an `implementation_plan.md`, the pane shows only the tasks under its `## Proposed Changes` heading, with its areas as the top level; the plan's other sections and any checkbox outside that heading are left out and not counted. A plan without that heading is shown whole, minus headings with no tasks. A spec folder holding both files gets a group for each, named `<folder> (tasks.md)` and `<folder> (implementation_plan.md)`.

- Each spec folder is a group, with its headings and tasks nested beneath it and a `(done/total)` count.
- Press a group or a heading to collapse or expand it.
- Press a task to move it to its next state. The file on disk changes by exactly one character. In the Desktop Code tab, press a task or heading by its label: its glyph is drawn beside the pressable part there, so that colours show.
  - With the **Standard (GFM)** template a press toggles not done `[ ]` and done `[x]`, and nothing else is ever written.
  - With the **Obsidian Tasks** template a press goes not started `[ ]`, in progress `[/]`, done `[x]`, then back to not started.
- An in-progress task shows a turning spinner, in blue. It is a static `◐` when `animateTaskIcons` is off or Claude Code's `prefersReducedMotion` setting is on. At most twelve spinners turn at once; in-progress tasks past the twelfth show the static `◐`.
- Press the `↗` at the end of a heading or task row to open the file at that line in VS Code. This needs the `code` command on your `PATH`.
- Headings that start with a milestone keyword show a flag, filled once every task beneath is done. A keyword later in a heading, or in the plural, does not count, so `## Notes on Milestone 1` and `## Milestones` stay plain headings. The only keyword by default is `Milestone`.
- The toolbar refreshes (`r`), hides or shows completed tasks (`h`), expands or collapses everything (`e` / `c`), and opens the Other files screen (`o`). Each hotkey is the first letter of its button's label.
- With a multi-state template, each task row ends with a `▾`. Press it to open a row of buttons beneath the task, one per state, and press one to set it directly; the task is not changed until you pick. While the picker is open the arrow points up (`▴`); press it again to close the picker.

The pane re-reads a task file within about two seconds of it changing on disk, and at once after Claude edits one.

The pane looks for spec folders in the session's project folder, where it started, wherever Claude's shell `cd`s to within it. If the project folder has none, the pane looks where Claude is working, in this order:

1. The folder the shell has moved to.
2. The folders Claude has read or edited a file in, or added with `/add-dir`, most recent first.
3. The working folders kept in settings (`permissions.additionalDirectories`).
4. The folder above the spec area, when the project folder is inside it: for `spec/*`, a session launched from `spec/<name>` or moved there with `/cd` looks in the folder above `spec/`. A project folder outside the spec area never looks above itself.

From each of these it looks in that folder and each one above it, and the nearest with spec folders is that project. The pane shows the first project it finds, and a dim line at the top names it. This covers a session that works on another repository, for example one added with `/add-dir` or a permission grant. By default those tasks are shown only when the session's permissions let Claude read them outright (see `followShellFolder`, `followWorkingFolders` and `requireReadPermission` below).

A folder added for one session is forgotten when the session restarts, by Claude Code and the pane alike. After a restart, add the folder again with `/add-dir`, or start the session in that folder.

### Checklist files outside the spec folders

The pane also finds the other Markdown files in the project that hold a checklist, such as a `TODO.md` or a `docs/release-plan.md`. A file you switch on shows in the tree as a group of its own, after the spec groups and under an "Other files" line, and works like a spec group: you can collapse it, tick tasks, and see counts and milestones, and it updates as the file changes.

Press **Other files** (`o`) to see them. Each file is listed by its path, with a checkbox and, beneath it, the name its group takes:

- Press the path to switch the file on or off. New files start off.
- Pick the group's name from the **Name:** dropdown, with the arrow keys and Enter. It offers the name from the file's frontmatter (`title`, else `name`), the file name when no other file found has the same one, the folder and file name (`notes/todo`), and the folder name. By default a file takes the first of these it has, except the folder name alone. In the terminal a click opens the dropdown, but picking needs the keys.
- **← Tasks** (`t`) goes back to the tree, and **Rescan** (`r`) searches again.

Your choices are kept per project and survive restarts. They are kept by path, so a file you move or rename starts again as a new file.

**`tasklist: true`.** A file whose frontmatter says `tasklist: true` is switched on without being asked for, so a tool or a template can write a task list that shows up by itself. Switch it off on the Other files screen and it stays off. `tasklist: false` keeps a file off the list altogether. Turn the convention off with `autoEnableTasklistFiles`.

```markdown
---
title: Release plan
tasklist: true
---

- [ ] Write the notes
- [ ] Tag the release
```

What the search looks at:

- Only items in a state the active template knows count as a checklist, so `stateTemplate` decides which files are found. Under the default **Standard (GFM)** template only `[ ]` and `[x]` count: a file whose items are all in progress (`[/]`) is listed only under **Obsidian Tasks**. A copy loaded with `--plugin-dir` keeps its settings under its own key (see Settings), so set the template there too.
- Checklists inside fenced code blocks or frontmatter do not count, so a README with an example is not listed.
- The search starts in the folder the spec groups come from, and goes up to `checklistScanDepth` folders deep, stopping after `checklistScanMaxFiles` Markdown files.
- It leaves out the spec folders, `node_modules`, `dist`, any folder whose name starts with `.` (`.github`, `.venv` and the like), files over 1 MiB and, with `skipGitIgnoredFiles` on, what git ignores.
- It runs when the session starts, on Refresh, when the Other files screen opens and on Rescan. A Markdown file Claude writes or edits is checked at once.

A checkbox inside a file's frontmatter is not a task, in spec files as well.

## Settings

The settings mirror the extension's settings of the same names. There are two ways to change one.

**In Claude Code.** Run `/config` and find the mod's rows. There is one per setting, labelled with its title: "State template" for `stateTemplate`, "Animate task icons" for `animateTaskIcons`, and so on. `stateTemplate` is a picker over its three values. A change made here reloads the mod with the new value, so no restart is needed.

**In the settings file.** Edit `~/.claude/settings.json` and set the value under `pluginConfigs`. This example switches to the Obsidian Tasks template:

```json
{
  "pluginConfigs": {
    "md-taskview@claude-md-taskview": {
      "options": {
        "stateTemplate": "Obsidian Tasks"
      }
    }
  }
}
```

The key is the mod's name and its marketplace. A copy loaded with `--plugin-dir` or `CLAUDE_CODE_PLUGIN_DIRS` has no marketplace, so its settings are kept under `md-taskview@inline` instead (`/config` writes that key; `md-taskview` is read too). An edit to the file takes effect in the next session you start.

The dialog shown at install does not fill in the defaults of the text settings: those fields start empty. Leave one empty and its default applies; you do not have to type it.

| Setting | Default | Description |
| :--- | :--- | :--- |
| `specPathPattern` | `spec/*` | Where spec folders are, relative to the working directory. `*` matches one folder level. |
| `taskFileNames` | `tasks.md, implementation_plan.md` | Comma-separated task file names looked for in each spec folder. For `implementation_plan.md`, only the tasks under `## Proposed Changes` are shown. |
| `taskFileName` | (empty) | Deprecated: use `taskFileNames`. A name set here is added to that list. |
| `followShellFolder` | `true` | When the project folder has no spec folders, show the specs of the folder Claude's shell has moved to, or of the nearest folder above it that has any. The walk starts above any `node_modules`, `.git` or `dist` folder the shell is in. |
| `followWorkingFolders` | `true` | When the project folder has no spec folders, also look from the folders Claude reads or edits files in, folders added with `/add-dir`, and working folders kept in settings, after the shell's folder. |
| `requireReadPermission` | `true` | Show another folder's tasks only when the session's permissions let Claude read them outright. That is a folder added with `/add-dir` or a "don't ask again" grant, or one a permission rule allows. A folder Claude would have to ask about is not shown, in auto mode too. |
| `stateTemplate` | `Standard (GFM)` | `Standard (GFM)`: done and not done only. `Obsidian Tasks`: also in progress `[/]`, cancelled `[-]`, needs clarification `[?]` and important `[!]`. `Custom`: your own template. |
| `customTemplatePath` | (empty) | Path to a `*.jsonc` state template, used when `stateTemplate` is `Custom`. |
| `strikeThroughCompleted` | `true` | Strike through and dim completed and cancelled tasks. |
| `animateTaskIcons` | `true` | Show a turning spinner for in-progress tasks. When off, or when Claude Code's `prefersReducedMotion` is on, a static icon is shown instead. |
| `showProgressCount` | `true` | Show `(done/total)` beside groups and headings. |
| `hideCompletedByDefault` | `false` | Start with completed tasks hidden. |
| `useH1AsGroupName` | `false` | Name a group after the first level-1 heading in its task file instead of its folder. |
| `milestoneKeywords` | `Milestone` | Comma-separated keywords that mark a heading as a milestone when the heading starts with one (any case, whole word). A keyword later in the heading, or in the plural, does not count. |
| `autoEnableTasklistFiles` | `true` | Show a checklist file whose frontmatter says `tasklist: true` without switching it on by hand. A file switched off on the Other files screen stays off. |
| `checklistScanDepth` | `6` | How many folders deep the search for checklist files goes, from 1 to 20. |
| `checklistScanMaxFiles` | `2000` | How many Markdown files the search for checklist files reads before it stops, from 1 to 20000. The Other files screen says when it stopped. |
| `skipGitIgnoredFiles` | `false` | Leave out of the search the files git ignores. If git cannot be asked, every file is listed, with a note. |
| `showOtherFilesDivider` | `true` | Draw an "Other files" line between the spec groups and the checklist files' groups. |

A custom template uses the same `*.jsonc` format as the extension; see [its README](https://github.com/coreyx/vscode-md-taskview#-custom-state-template-example-jsonc). Give a state an `animatedIcon` (any value, such as `"loading~spin"`) and it draws with the spinner. A press follows each state's own `nextState`.

## Differences from the VS Code extension

- **Toggling writes straight to disk, with no undo.** There is no editor buffer or undo stack. A toggle re-reads the file, checks the bracket is still where it was parsed, and writes the file back. If something else edits the same file in the milliseconds between that read and write, one of the two edits is lost.
- **Live sync is polling.** Mods have no file watcher, so the pane checks modification times about every 1.5 seconds.
- **No right-click menus.** The `▾` control at the end of a task row opens the state picker, which replaces "Set Task State"; the toolbar replaces the section menus.
- **No editor task actions.** The extension's Start, Continue and Mark done actions are CodeLens in its text editor and entries in its tree menu. A pane has neither; pressing a task does the same job.
- **In-progress tasks are blue**, where the extension draws them yellow.
- **Reduced motion follows Claude Code**, through its `prefersReducedMotion` setting, not VS Code's `accessibility.reducedMotion`. The spinner needs the terminal or the Desktop Code tab; other surfaces show the static icon.
- **Jump-to-source opens VS Code only**, at the line, in its text editor. There are no Markdown-preview navigation modes and no "Create Sample Spec" command.
- **Spec folders are found one level per `*`.** `spec/*` finds `spec/<name>/tasks.md`; it does not search deeper folders, as the extension's `spec/**` patterns do,, and there are no separate include and exclude patterns.
- **Strikethrough is drawn two ways.** The terminal strikes a completed task's label through as a text style; on builds too old to style a pressable row's label, it is only dimmed there. The Desktop Code tab ignores that style, so there the label carries a stroke on each character, the way the extension draws it.
- **Checklist files outside the spec folders are the mod's first.** The extension's version of the Other files screen, the `tasklist: true` convention and the frontmatter skip is planned with the same name sources and defaults, but has not shipped yet.
- The pane exists only in Claude Code surfaces (terminal, Desktop Code tab), not in regular Claude chat.

## Develop

```bash
npm install
npm test            # parser, templates and mutation (vitest, core/*.spec.ts)
npm run validate    # claude plugin validate .
npm run test:mod    # the pane, under claude plugin test . (hooks/*.test.ts)
npm run typecheck   # needs the types Claude Code lays on first load
```

Claude Code writes its type definitions to `.claude-plugin/types/` the first time it loads the mod from this folder in an interactive session (`claude --plugin-dir .`), so run that once before `npm run typecheck`.

`claude plugin test .` runs every `*.test.ts` under the folder and cannot import vitest, which is why the vitest file is `core/core.spec.ts`.

`core/` holds the parser copied from the extension; `core/UPSTREAM.md` records the source commit and what was changed, so fixes can be ported between the two repositories by hand.

Two rules of the mods API shape `hooks/`: `$` may only be passed to functions declared at the top of `hooks/register.tsx`, never into another file, so `sync.ts` and `discover.ts` take closures; and `types/index.d.ts` must be self-contained, so it repeats the types in `core/types.ts`.

## License

MIT License.
