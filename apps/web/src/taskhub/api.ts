// Client for the local taskhub service (~/.t3/projects/taskhub). See FORK.md.

export const TASKHUB_URL =
  (typeof localStorage !== "undefined" && localStorage.getItem("taskhub:url")) ||
  "http://127.0.0.1:4517";

export interface Column {
  stage: string;
  name: string;
  color: string;
}
export interface MrSummary {
  projectId: number;
  iid: number;
  ref: string;
  repo: string;
  title: string;
  url: string;
  state: "opened" | "merged" | "closed" | "locked";
  draft: boolean;
  sourceBranch: string;
  targetBranch: string;
  pipeline: string | null;
  unresolved: number;
  approved: boolean | null;
  needsRebase: boolean;
  labels: string[];
}
export interface TaskSummary {
  gid: string;
  name: string;
  url: string | null;
  stage: string | null;
  stageName: string | null;
  color: string | null;
  followsParent: boolean;
  parentGid: string | null;
  done: boolean;
  assignee: string | null;
  subtasks: { done: number; total: number };
  movedBy: { name: string; at: string | null; to: string | null } | null;
  blocked: { reason: string; kind: string; lastResult: string | null } | null;
  mrs: MrSummary[];
  suggestions: number;
  needsAttention: boolean;
}
/** One thing waiting on you. The key changes when the thing itself does. */
export interface Need {
  key: string;
  kind: "pipeline" | "comments" | "rebase" | "merge" | "suggestion" | "unblocked" | "moved";
  taskGid: string;
  text: string;
  url: string | null;
  count?: number;
}
export interface StartPlan {
  name: string;
  branch: string;
  repos: {
    project: string;
    label: string;
    worktree: { path: string; branch: string | null } | null;
  }[];
  brief: { name: string; url: string | null; notes: string };
}
export interface StartResult {
  project: string;
  label: string;
  path: string | null;
  error: string | null;
}
export interface CleanupPlan {
  allMerged: boolean;
  worktrees: {
    path: string;
    label: string;
    branch: string | null;
    merged: boolean;
    blockers: string[];
    onlyHere: string[];
  }[];
  dbs: string[];
  slot: number | null;
}
export interface MrDetail extends MrSummary {
  linkSource: string;
  pipelineId: number | null;
  alsoIn: { gid: string; name: string }[];
  diffUrl: string;
}
export interface Suggestion {
  id: number;
  kind: "stage_move" | "block_cleared" | string;
  payload: { to?: string; toName?: string; reason?: string; prompt?: string; result?: string };
  createdAt: string;
}
export interface ServiceInfo {
  name: string;
  project: string;
  worktree: string;
  command: string;
  state: "stopped" | "starting" | "running" | "crashed";
  exitCode: number | null;
  port: number | null;
  tail: string[];
}
export type RunState = "stopped" | "starting" | "running" | "crashed";
export interface RunApp {
  key: string;
  label: string;
  kind: "backend" | "vite" | "webpack";
  /** Has a worktree for this task; others can run from their repo's main checkout. */
  inFeature: boolean;
  source: "worktree" | "main" | null;
  branch: string | null;
  state: RunState;
  port: number | null;
  url: string | null;
}
export interface RunView {
  feature: string | null;
  slot: number | null;
  host: string | null;
  busy: string | null;
  error: string | null;
  missing: string[];
  db: { name: string; copy: boolean; pending: string[] } | null;
  /** Database copies made for this task, including the one in use. */
  copies: string[];
  apps: RunApp[];
}
export interface RunSummary {
  slot: number;
  feature: string;
  state: RunState | "preparing";
}
export interface TaskDetail extends Omit<TaskSummary, "mrs" | "suggestions"> {
  mrs: MrDetail[];
  activity: { at: string; kind: string; actor: string | null; text: string; url: string | null }[];
  suggestions: Suggestion[];
  services: ServiceInfo[];
  /** Null when taskhub has no featureRun config. */
  run: RunView | null;
  threads: { threadId: string | null; worktreePath: string | null; branch: string | null }[];
  matchHint: string;
}
export interface SourceStatus {
  lastSuccessAt: string | null;
  lastError: string | null;
  paused: boolean;
  rateLimited: boolean;
  retryAt: string | null;
}
export interface SyncStatus {
  running: boolean;
  sources: { asana: SourceStatus; gitlab: SourceStatus };
  focusedTask: string | null;
}
export interface TasksPayload {
  columns: Column[];
  /** T3 project folders that are work; the task layer shows only for their threads. */
  workRoots: string[];
  tasks: TaskSummary[];
  threadLinks: {
    threadId: string | null;
    taskGid: string;
    branch: string | null;
    worktreePath: string | null;
  }[];
  branches: Record<string, string>;
  /** Tasks whose feature is running (or starting / crashed), by task gid. */
  runs: Record<string, RunSummary>;
  needs: Need[];
  /** Fully merged tasks with worktrees or databases left on this machine. */
  cleanup: { taskGid: string; name: string }[];
  sync: SyncStatus;
}
export interface ThreadRefInput {
  threadId?: string | null;
  branch?: string | null;
  worktreePath?: string | null;
}

export async function th<T>(
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  const init: RequestInit =
    method === "GET"
      ? {}
      : {
          method,
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body ?? {}),
        };
  const res = await fetch(TASKHUB_URL + path, init);
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `taskhub ${res.status}`);
  return data;
}
