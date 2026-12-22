/* oxlint-disable t3code/no-untranslated-copy, t3code/no-native-title-tooltip -- personal fork layer: English-only copy, plain title hints (see FORK.md) */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { BriefcaseIcon, LayersIcon, PlayIcon, PlusIcon, SirenIcon } from "lucide-react";
import { type CSSProperties, useEffect, useState } from "react";
import { cn } from "~/lib/utils";
import type { MrSummary, RunSummary, TaskSummary, TasksPayload } from "./api";
import { FromAsanaTask } from "./fromAsana";
import { TaskHubNeeds } from "./needs";
import { isWorkRoot, resolveTask, useIsWorkThread, type ThreadLike } from "./resolve";
import { resync, startTaskHub, useTaskHub } from "./store";

const STALE_MS = 2 * 60_000;
const PIPELINE_DOT: Record<string, string> = {
  success: "bg-success",
  failed: "bg-destructive",
  canceled: "bg-destructive",
  running: "bg-warning",
  pending: "bg-warning",
  created: "bg-warning",
  waiting_for_resource: "bg-warning",
  preparing: "bg-warning",
};

export function useTaskHubData(): TasksPayload | null {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the one shared SSE connection to the local taskhub service
  useEffect(startTaskHub, []);
  return useTaskHub((s) => s.data);
}

export interface WorkScope {
  key: string | null;
  active: boolean;
  toggle: () => void;
}

/** The sidebar's "Work" switch: T3's own project filter, set to the work project (or cleared). */
export function useTaskHubWorkScope(
  groups: ReadonlyArray<{ projectKey: string; workspaceRoot: string }>,
  scopeKeys: readonly string[],
  setScopeKeys: (keys: readonly string[]) => void,
): WorkScope {
  const data = useTaskHubData();
  const key = groups.find((g) => isWorkRoot(g.workspaceRoot, data))?.projectKey ?? null;
  const active = key !== null && scopeKeys.length === 1 && scopeKeys[0] === key;
  return { key, active, toggle: () => key && setScopeKeys(active ? [] : [key]) };
}

/**
 * Sidebar header strip. Off work: the Work switch and what needs you, so the rest of T3 stays stock.
 * On work: sync health, attention filter, grouping toggle, start-from-task.
 */
const SOURCE_NAMES = { asana: "Asana", gitlab: "GitLab" };

export function TaskHubSidebarBar({ work }: { work: WorkScope }) {
  const data = useTaskHubData();
  const online = useTaskHub((s) => s.online);
  const prefs = useTaskHub((s) => s.prefs);
  const setPref = useTaskHub((s) => s.setPref);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- re-evaluates staleness against the wall clock every 30s
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const sources = data ? Object.entries(data.sync.sources) : [];
  const error = sources.find(([, s]) => s.lastError || s.paused);
  const oldest = Math.min(
    ...sources.map(([, s]) => (s.lastSuccessAt ? Date.parse(s.lastSuccessAt) : 0)),
  );
  const state =
    online === false
      ? "offline"
      : error?.[1].rateLimited
        ? "limited"
        : error
          ? "error"
          : data && now - oldest > STALE_MS
            ? "stale"
            : data
              ? "ok"
              : "loading";
  const source = error ? SOURCE_NAMES[error[0] as keyof typeof SOURCE_NAMES] : "";
  const retry = error?.[1].retryAt
    ? ` · retrying ${new Date(error[1].retryAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
    : "";
  const label =
    state === "offline"
      ? "taskhub offline"
      : state === "limited"
        ? `${source} rate limited${retry}`
        : state === "error"
          ? `${source}: ${error![1].paused ? "token rejected, click to retry" : error![1].lastError}${retry}`
          : state === "stale"
            ? "sync stale"
            : state === "ok"
              ? `synced ${ago(oldest, now)}`
              : "connecting…";

  if (!work.key) return null;
  const workToggle = (
    <IconToggle on={work.active} title="Show only work threads (Asana tasks)" onClick={work.toggle}>
      <BriefcaseIcon className="size-3.5" />
    </IconToggle>
  );
  if (!work.active)
    return (
      <div className="flex items-center justify-end gap-1 px-2 pt-1 text-muted-foreground text-xs">
        {data ? <TaskHubNeeds data={data} /> : null}
        {workToggle}
      </div>
    );

  return (
    <div className="flex items-center gap-1 px-2 pt-1 text-muted-foreground text-xs">
      {workToggle}
      <button
        type="button"
        className="flex min-w-0 flex-1 items-center gap-1.5 truncate rounded px-1 py-0.5 text-left hover:bg-accent"
        title={`${label}: click to resync`}
        onClick={async () => {
          setBusy(true);
          await resync();
          setBusy(false);
        }}
      >
        <span
          className={cn(
            "size-1.5 shrink-0 rounded-full",
            state === "ok" && "bg-success",
            (state === "stale" || state === "limited") && "bg-warning",
            (state === "error" || state === "offline") && "bg-destructive",
            (state === "loading" || busy) && "animate-pulse bg-muted-foreground",
          )}
        />
        <span
          className={cn(
            "truncate",
            state === "error" && "text-destructive",
            (state === "stale" || state === "limited") && "text-warning",
          )}
        >
          {busy ? "syncing…" : label}
        </span>
      </button>
      {data ? <TaskHubNeeds data={data} /> : null}
      <IconToggle
        on={prefs.attention}
        title="Show only threads that need attention"
        onClick={() => setPref("attention", !prefs.attention)}
      >
        <SirenIcon className="size-3.5" />
      </IconToggle>
      <IconToggle
        on={prefs.grouped}
        title="Group threads by Asana stage"
        onClick={() => setPref("grouped", !prefs.grouped)}
      >
        <LayersIcon className="size-3.5" />
      </IconToggle>
      <FromAsanaTask>
        <PlusIcon className="size-3.5" />
      </FromAsanaTask>
    </div>
  );
}

function IconToggle(props: {
  on: boolean;
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={props.title}
      aria-pressed={props.on}
      onClick={props.onClick}
      className={cn("rounded p-1 hover:bg-accent", props.on ? "bg-accent text-foreground" : "")}
    >
      {props.children}
    </button>
  );
}

function ago(ms: number, now: number) {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  return s < 60
    ? "just now"
    : s < 3600
      ? `${Math.round(s / 60)}m ago`
      : `${Math.round(s / 3600)}h ago`;
}

interface Stage {
  key: string;
  name: string;
  color: string | null;
  rank: number;
}

function stageOf(thread: EnvironmentThreadShell, data: TasksPayload): Stage {
  const task = resolveTask(thread, data);
  const n = data.columns.length;
  if (task?.done) return { key: "done", name: "Done", color: null, rank: n + 1 };
  const i = task?.stage ? data.columns.findIndex((c) => c.stage === task.stage) : -1;
  const column = data.columns[i];
  return column
    ? { key: column.stage, name: column.name, color: column.color, rank: i }
    : { key: "other", name: "Other", color: null, rank: n };
}

/**
 * Grouped mode reorders T3's Active section by Asana column (stable, so T3's own order holds
 * within a column); pinned, working, snoozed and settled shelves stay T3's. Identity when off.
 */
export function useTaskHubActiveOrder(workActive: boolean) {
  const grouped = useTaskHub((s) => s.prefs.grouped);
  const attention = useTaskHub((s) => s.prefs.attention);
  const data = useTaskHub((s) => s.data);
  return <P extends { activeThreads: ReadonlyArray<EnvironmentThreadShell> }>(
    partition: P,
    routeKey: string | null,
  ): P => {
    if (!workActive || !data || (!grouped && !attention)) return partition;
    let threads = partition.activeThreads;
    if (attention) {
      threads = threads.filter(
        (t) =>
          t.hasPendingApprovals ||
          t.hasPendingUserInput ||
          resolveTask(t, data)?.needsAttention ||
          scopedThreadKey(scopeThreadRef(t.environmentId, t.id)) === routeKey,
      );
    }
    if (grouped) {
      const rank = new Map(threads.map((t) => [t, stageOf(t, data).rank]));
      threads = threads.toSorted((a, b) => rank.get(a)! - rank.get(b)!);
    }
    return { ...partition, activeThreads: threads };
  };
}

/** Column heading above the first Active row of each Asana column; renders nothing otherwise. */
export function TaskHubStageHeader(props: {
  thread: EnvironmentThreadShell;
  previous: EnvironmentThreadShell | null;
}) {
  const grouped = useTaskHub((s) => s.prefs.grouped);
  const data = useTaskHub((s) => s.data);
  if (!grouped || !data) return null;
  const stage = stageOf(props.thread, data);
  if (props.previous && stageOf(props.previous, data).key === stage.key) return null;
  return (
    <li className="mt-2 flex list-none items-center gap-1.5 px-2 py-1 font-medium text-muted-foreground text-xs first:mt-0">
      <span
        className="size-2 rounded-full"
        style={{ background: stage.color ?? "var(--muted-foreground)" }}
      />
      {stage.name}
    </li>
  );
}

/** Mounted in T3's own SidebarThreadRow, so the ungrouped list and search results show the same chips. */
export function TaskHubRowChips(props: { thread: ThreadLike }) {
  const data = useTaskHub((s) => s.data);
  const task = useIsWorkThread(props.thread) ? resolveTask(props.thread, data) : null;
  return task ? <TaskHubChips task={task} run={data?.runs[task.gid]} withStage /> : null;
}

/** A faint wash of the task's Asana column color, layered over T3's own row background. */
export function useTaskHubRowTint(thread: ThreadLike): CSSProperties | undefined {
  const data = useTaskHub((s) => s.data);
  const color = useIsWorkThread(thread) ? resolveTask(thread, data)?.color : null;
  return color ? { backgroundImage: `linear-gradient(${color}1f, ${color}1f)` } : undefined;
}

/** Card rows: only the "running locally" marker; T3's own row already shows the MR. */
export function TaskHubRunChip(props: { thread: ThreadLike }) {
  const data = useTaskHub((s) => s.data);
  const task = useIsWorkThread(props.thread) ? resolveTask(props.thread, data) : null;
  const run = task ? data?.runs[task.gid] : undefined;
  return run ? <RunChip run={run} /> : null;
}

function RunChip({ run }: { run: RunSummary }) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-0.5 rounded px-1 text-2xs",
        run.state === "crashed"
          ? "bg-destructive/15 text-destructive"
          : run.state === "running"
            ? "bg-success/15 text-success"
            : "bg-warning/15 text-warning",
      )}
      title={`Running locally (${run.state}) in slot ${run.slot}: ${run.feature}.localhost`}
    >
      <PlayIcon className="size-2.5" />
      {run.slot}
    </span>
  );
}

function TaskHubChips({
  task,
  run,
  withStage,
}: {
  task: TaskSummary;
  run?: RunSummary | undefined;
  withStage?: boolean;
}) {
  const mrs = task.mrs.filter((m) => m.state !== "closed");
  if (!withStage && !run && mrs.length === 0 && !task.blocked && !task.movedBy) return null;
  return (
    <span className="flex flex-wrap items-center gap-1 text-2xs text-muted-foreground">
      {run ? <RunChip run={run} /> : null}
      {withStage && task.stageName ? (
        <span
          className="rounded px-1"
          style={{
            color: task.color ?? undefined,
            background: task.color ? `${task.color}22` : undefined,
          }}
        >
          {task.stageName}
        </span>
      ) : null}
      {mrs.map((m) => (
        <MrChip key={m.ref} mr={m} />
      ))}
      {task.blocked ? (
        <span
          className="rounded bg-destructive/15 px-1 text-destructive"
          title={task.blocked.reason}
        >
          Blocked
        </span>
      ) : null}
      {task.movedBy ? (
        <span
          className="text-warning"
          title={`Moved to ${task.movedBy.to} by ${task.movedBy.name}`}
        >
          moved by {task.movedBy.name.split(" ")[0]}
        </span>
      ) : null}
    </span>
  );
}

export function MrChip({ mr }: { mr: MrSummary }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded border border-border/60 px-1"
      title={`${mr.ref} ${mr.title}${mr.draft ? " (draft)" : ""} · pipeline ${mr.pipeline ?? "none"}`}
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          PIPELINE_DOT[mr.pipeline ?? ""] ?? "bg-muted-foreground/40",
        )}
      />
      <span className={cn(mr.state === "merged" && "line-through opacity-70")}>
        {mr.repo}!{mr.iid}
      </span>
      {mr.unresolved > 0 ? <span className="text-warning">💬{mr.unresolved}</span> : null}
      {mr.approved ? <span className="text-success">✓</span> : null}
    </span>
  );
}
