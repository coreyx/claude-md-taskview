# Walkthrough: Hide completed on `h`, not `f`

The toolbar's Hide completed button now answers `h` instead of `f`, so every toolbar hotkey is the first letter of its button's label: `r` Refresh, `h` Hide completed, `e` Expand all, `c` Collapse all. `f` no longer does anything, and this ships as a breaking change.

All automated checks pass. The owner ran the manual steps in the terminal and they passed. The Desktop Code tab was not checked.

## What Was Implemented

### 1. Pane
- **`hooks/register.tsx`**: the `filter` Button's `hotkey` is `"h"`. A comment above the toolbar states the rule: each hotkey is the first letter of its button's label, and a label that flips ("Hide completed" / "Show completed") keeps the key of its first form. Committed as `feat(pane)!` with a `BREAKING CHANGE:` footer.
- **`hooks/register.test.ts`**: a new test, run on the terminal and Desktop surfaces, checks that the four toolbar Buttons carry `r`, `h`, `e` and `c`. It then presses the single Button bound to `h`, sees a completed task hidden and the label turn to "Show completed", and presses it again to bring the task back. The test harness presses Buttons by key and has no call for pressing a hotkey, so the test finds the Button whose `hotkey` prop is `h` and presses that, which is the Button a keypress would reach.

### 2. Docs
- **`README.md`**: the Use section gives the hotkey as (`h`).

## Verification & Test Results

### Automated Tests
- `npm run test:mod` (`hooks/register.test.ts`): 69 pass, 0 fail, including the new hotkey test on both surfaces. **Passed**
  - The four toolbar hotkeys are `r`, `h`, `e`, `c`. **Passed**
  - Pressing `h` hides a completed task, and pressing it again shows it. **Passed**

### Regression Testing
- `npm test` (core vitest suite): 60 passed. **Passed**
- `npm run typecheck`: clean. **Passed**
- `claude plugin validate .`: validation passed. **Passed**

## Manual Verification

1. Run `/md-tasks` in a folder with a completed task, and focus the pane.
2. Press `h`. Completed tasks disappear and the button reads "Show completed". Press `h` again: they come back.
3. Press `f`. Nothing happens.
4. Repeat steps 1 and 2 in the Desktop Code tab.

Result: steps 1 to 3 passed in Claude Code in the terminal, run from the branch with `claude --plugin-dir .`. Step 4 was skipped, because the owner doesn't use the pane in the Desktop Code tab. The automated test covers the Desktop surface.

## Follow-ups

- The new buttons in [checklist-file-discovery](../checklist-file-discovery/implementation_plan.md) follow the same rule: `o` Other files, `t` ← Tasks, `r` Rescan.
