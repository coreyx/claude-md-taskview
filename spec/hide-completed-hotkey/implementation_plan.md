---
status: approved
---

# Hide completed on `h`, not `f`

The toolbar's Hide completed button answers `f`, a letter taken from its internal name ("the completed filter") rather than from its label. This moves it to `h`, so every toolbar hotkey is the first letter of its button's label (`r` Refresh, `h` Hide completed, `e` Expand all, `c` Collapse all). The rule was adopted while planning [checklist-file-discovery](../checklist-file-discovery/implementation_plan.md), whose new buttons follow it.

**Related documents**
- [Product](https://github.com/coreyx/vscode-md-taskview/blob/main/spec/vscode-md-taskview/product.md)

## User Review Required

> [!IMPORTANT]
> **`f` stops working.** A Button takes one hotkey, so `f` is not kept as an alias. Anyone used to `f` presses `h` from this release on. The plan treats this as a breaking change: the commit is `feat(pane)!` with a `BREAKING CHANGE:` footer, so `prepare-release` reads it as one.

> [!NOTE]
> The label still flips to "Show completed" while completed tasks are hidden, and the key stays `h` in both states. It is the hide/show toggle either way.

## Open Questions

None at this time.

## Proposed Changes

### Pane

#### [MODIFY] `hooks/register.tsx`
- [x] **TASK-1:** Change the `filter` toolbar Button's `hotkey` from `"f"` to `"h"`. Add a one-line comment above the toolbar stating the rule: each hotkey is the first letter of its button's label, and a toggled label keeps the key of its first form.

#### [MODIFY] `hooks/register.test.ts`
- [x] **TASK-2:** Assert that the toolbar Buttons carry the hotkeys `r`, `h`, `e` and `c`, and that pressing `h` hides completed tasks and pressing it again shows them.

### Docs

#### [MODIFY] `README.md`
- [ ] **TASK-3:** In Use, change "hides or shows completed tasks (`f`)" to (`h`).

## Verification Plan

### Automated Tests

`hooks/register.test.ts` (`npm run test:mod`):
1. The `filter` Button's `hotkey` prop is `h`, and `refresh`, `expand` and `collapse` keep `r`, `e` and `c`.
2. Pressing the `h` hotkey hides a completed task, and pressing it again brings the task back.

The existing pane tests still pass.

### Manual Verification

1. Run `/md-tasks` in a folder with a completed task, and focus the pane.
2. Press `h`. Completed tasks disappear and the button reads "Show completed". Press `h` again: they come back.
3. Press `f`. Nothing happens.
4. Repeat steps 1 and 2 in the Desktop Code tab.

## Visual design application

No `design-system.md` or `art-bible.md` exists for this product. Only a hotkey changes, so nothing visual is affected.
