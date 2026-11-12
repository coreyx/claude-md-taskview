// The mod's state contract. Claude Code requires this file to be
// self-contained (no imports), so it repeats the task tree types of
// core/types.ts; hooks/state.ts fails to compile if the two drift apart.

export interface BracketRange {
  line: number;
  openBracketCol: number;
  charCol: number;
  closeBracketCol: number;
}

export interface TaskStats {
  totalCountable: number;
  completedCount: number;
  inProgressCount: number;
  cancelledCount: number;
}

export interface TaskNode {
  type: 'task';
  id: string;
  filePath: string;
  rawText: string;
  cleanText: string;
  char: string;
  bracketRange: BracketRange;
  line: number;
  indentation: number;
  subTasks: TaskNode[];
  isCompleted: boolean;
  parentHeadingId?: string;
}

export interface HeadingNode {
  type: 'heading';
  id: string;
  filePath: string;
  label: string;
  level: number;
  line: number;
  children: HeadingNode[];
  tasks: TaskNode[];
  stats: TaskStats;
}

export interface SpecGroup {
  type: 'specGroup';
  id: string;
  name: string;
  folderPath: string;
  taskFilePath: string;
  headings: HeadingNode[];
  rootTasks: TaskNode[];
  stats: TaskStats;
  /** First top-level '#' heading, kept for useH1AsGroupName after a plan's headings are trimmed. */
  h1Label?: string;
}

/** Where a checklist file's group name comes from, as hooks/checklists.ts defines it. */
export type NameSource = 'prop' | 'file' | 'dir-file' | 'dir';

/** One name a checklist file's group can take. */
export interface NameOption {
  source: NameSource;
  name: string;
  label: string;
}

/** A Markdown file with checklists outside the spec folders, as the Other files screen lists it. */
export interface ChecklistEntry {
  path: string;
  name: string;
  taskCount: number;
  enabled: boolean;
  source: NameSource;
  options: NameOption[];
}

declare module 'claude-code' {
  interface PluginState {
    'md-taskview': {
      /** One parsed task file per spec folder, in the order drawn. */
      groups: SpecGroup[];
      /** The groups of the checklist files outside the spec folders that are switched on, drawn after `groups`. */
      otherGroups: SpecGroup[];
      /** Which screen the pane shows: the task tree, or the Other files list. */
      view: 'tree' | 'files';
      /** Every checklist file the last search found, with the choices that apply to it. */
      checklistFiles: ChecklistEntry[];
      /** What the Other files screen says about the last search (the file limit, or git), or null. */
      checklistNote: string | null;
      /** True while a checklist search runs. */
      isScanning: boolean;
      /** Ids of the collapsed spec groups and headings. */
      collapsed: string[];
      hideCompleted: boolean;
      /** Why the last refresh failed, or null when it did not. */
      error: string | null;
      /** Element key of the task row whose state picker is open, or null when none is. */
      picker: string | null;
      /** The folder the groups were found in, when the shell's folder stood in for a project root without specs; else null. */
      source: string | null;
    };
  }
}
