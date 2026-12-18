import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { useProject } from "~/state/entities";
import type { TaskSummary, TasksPayload } from "./api";
import { useTaskHub } from "./store";

export interface ThreadLike extends Pick<EnvironmentThreadShell, "environmentId" | "projectId"> {
  readonly id: string;
  readonly branch: string | null;
  readonly worktreePath: string | null;
}

/** Thread → task, in the service's order: thread id, linked branch, worktree, then an MR's source branch. */
export function resolveTaskGid(thread: ThreadLike, data: TasksPayload): string | null {
  const links = data.threadLinks;
  return (
    links.find((l) => l.threadId === thread.id)?.taskGid ??
    (thread.branch ? links.find((l) => l.branch === thread.branch)?.taskGid : undefined) ??
    (thread.worktreePath
      ? links.find((l) => l.worktreePath === thread.worktreePath)?.taskGid
      : undefined) ??
    (thread.branch ? data.branches[thread.branch] : undefined) ??
    null
  );
}

export const isWorkRoot = (root: string | undefined, data: TasksPayload | null) =>
  !!root && !!data?.workRoots.includes(root);

/** Work threads (in a configured work folder) get the task layer; everything else stays stock T3. */
export function useIsWorkThread(thread: Pick<ThreadLike, "environmentId" | "projectId">) {
  const project = useProject(scopeProjectRef(thread.environmentId, thread.projectId));
  return isWorkRoot(
    project?.workspaceRoot,
    useTaskHub((s) => s.data),
  );
}

export function resolveTask(thread: ThreadLike, data: TasksPayload | null): TaskSummary | null {
  if (!data) return null;
  const gid = resolveTaskGid(thread, data);
  return gid ? (data.tasks.find((t) => t.gid === gid) ?? null) : null;
}
