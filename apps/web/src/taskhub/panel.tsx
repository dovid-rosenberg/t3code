/* oxlint-disable t3code/no-untranslated-copy, t3code/no-native-title-tooltip -- personal fork layer: English-only copy, plain title hints (see FORK.md) */
import { PlayIcon, RotateCcwIcon, SquareIcon, XIcon } from "lucide-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ThreadId } from "@t3tools/contracts";
import { useEffect, useState, type RefObject } from "react";
import { openPreviewSession } from "~/components/preview/openPreviewSession";
import { readThreadPreviewState } from "~/previewStateStore";
import { useRightPanelStore } from "~/rightPanelStore";
import { previewEnvironment } from "~/state/preview";
import { useAtomCommand } from "~/state/use-atom-command";
import type { ChatComposerHandle } from "~/components/chat/ChatComposer";
import { cn } from "~/lib/utils";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import {
  th,
  type RunApp,
  type RunState,
  type RunView,
  type ServiceInfo,
  type Suggestion,
  type TaskDetail,
} from "./api";
import { CleanupPanel } from "./cleanup";
import { prompts } from "./prompts";
import { resolveTask, useIsWorkThread, type ThreadLike } from "./resolve";
import { TaskSearch } from "./search";
import { useTaskHubData } from "./sidebar";
import { refreshDetail, refreshTasks, useTaskHub, watchDetail } from "./store";

type Send = (text: string) => void;

/** Prompt chips put their message in the composer and send it. */
const composerSender =
  (ref: RefObject<ChatComposerHandle | null>): Send =>
  (text) => {
    if (ref.current?.insertTextAtEnd(text, { ensureLeadingBoundary: true })) {
      // The editor commits the insert on its next frame; sending earlier would send the old draft.
      requestAnimationFrame(() => ref.current?.submit());
    }
  };

export function useTaskDetail(thread: ThreadLike): TaskDetail | null {
  const gid = resolveTask(thread, useTaskHubData())?.gid ?? null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps this task's detail fresh from the taskhub event stream while shown
  useEffect(() => (gid ? watchDetail(gid) : undefined), [gid]);
  return useTaskHub((s) => (gid ? (s.details[gid] ?? null) : null));
}

async function act(gid: string, fn: () => Promise<unknown>) {
  await fn().catch((e: Error) => alert(e.message));
  await Promise.all([refreshTasks(), refreshDetail(gid)]);
}

type PanelProps = { thread: ThreadLike; composerRef: RefObject<ChatComposerHandle | null> };

export function TaskHubPanel(props: PanelProps) {
  return useIsWorkThread(props.thread) ? <Panel {...props} /> : null;
}

/** One-row task strip under the chat header; the Asana and GitLab pages open in T3's browser panel. */
function Panel(props: PanelProps) {
  const send = composerSender(props.composerRef);
  const open = useTaskHub((s) => s.prefs.panelOpen);
  const online = useTaskHub((s) => s.online);
  const task = useTaskDetail(props.thread);
  if (!open) return null;
  return (
    <div className="border-b bg-background px-3 py-1.5 text-xs">
      {online === false ? (
        <p className="text-muted-foreground">
          The taskhub service isn't reachable. Start it with{" "}
          <code>launchctl kickstart gui/$UID/com.taskhub.service</code>.
        </p>
      ) : task ? (
        <TaskStrip task={task} thread={props.thread} send={send} />
      ) : (
        <LinkTask thread={props.thread} />
      )}
    </div>
  );
}

function LinkTask({ thread }: { thread: ThreadLike }) {
  return (
    <div className="flex flex-col gap-2 p-3">
      <p className="font-medium">No Asana task</p>
      <p className="text-muted-foreground text-xs">
        Tasks link by the Asana link in an MR or task description, or by this thread's branch. Or
        pick one:
      </p>
      <TaskSearch
        onPick={(hit) =>
          void th("POST", `/threads/${encodeURIComponent(thread.id)}/link`, {
            taskGid: hit.gid,
            branch: thread.branch,
            worktreePath: thread.worktreePath,
          })
            .then(refreshTasks)
            .catch((e: Error) => alert(e.message))
        }
      />
    </div>
  );
}

export function Chip(props: { onClick: () => void; children: React.ReactNode; title?: string }) {
  return (
    <button
      type="button"
      title={props.title}
      onClick={props.onClick}
      className="rounded-full border border-primary/40 px-2 py-0.5 text-left text-primary text-xs hover:bg-primary/10"
    >
      {props.children}
    </button>
  );
}

const STRIP_BUTTON =
  "flex shrink-0 items-center gap-1.5 rounded border px-2 py-0.5 hover:bg-accent";

/** The run's overall state, worst first, for the strip button. */
function runState(run: RunView): RunState {
  const states = run.apps.map((a) => a.state);
  return (["crashed", "starting", "running"] as const).find((s) => states.includes(s)) ?? "stopped";
}
const RUN_LABEL: Record<RunState, string> = {
  crashed: "Crashed",
  starting: "Starting",
  running: "Running",
  stopped: "Run",
};

function TaskStrip({ task, thread, send }: { task: TaskDetail; thread: ThreadLike; send: Send }) {
  const openPages = useOpenTaskPages(task, thread);
  const canClean = useTaskHub((s) => !!s.data?.cleanup.some((c) => c.taskGid === task.gid));
  const worktree =
    thread.worktreePath ?? task.threads.find((t) => t.worktreePath)?.worktreePath ?? null;
  const servicesUp = task.services.filter((s) => s.state === "running").length;
  return (
    <>
      {/* One fixed-height line: a wrapping strip resized the chat on every width change. */}
      <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap [scrollbar-width:none]">
        <button type="button" className={STRIP_BUTTON} onClick={() => void openPages()}>
          Open Asana &amp; MRs
        </button>
        {worktree ? (
          <button
            type="button"
            className={STRIP_BUTTON}
            onClick={() => void act(task.gid, () => th("POST", "/open/editor", { path: worktree }))}
          >
            Zed
          </button>
        ) : null}
        {task.run ? (
          <Popover>
            <PopoverTrigger render={<button type="button" className={STRIP_BUTTON} />}>
              {runState(task.run) === "stopped" ? (
                <PlayIcon className="size-3" />
              ) : (
                <span className={stateDot(runState(task.run))} />
              )}
              {task.run.busy ?? RUN_LABEL[runState(task.run)]}
              {task.run.slot ? ` · slot ${task.run.slot}` : ""} ▾
            </PopoverTrigger>
            <PopoverPopup align="start" padding="compact" width="lg">
              <RunSection gid={task.gid} run={task.run} />
            </PopoverPopup>
          </Popover>
        ) : null}
        {task.services.length ? (
          <Popover>
            <PopoverTrigger render={<button type="button" className={STRIP_BUTTON} />}>
              Services
              {servicesUp ? <span className="text-success">· {servicesUp} up</span> : null} ▾
            </PopoverTrigger>
            <PopoverPopup align="start" padding="compact" width="lg">
              <div className="flex flex-col gap-1.5">
                {task.services.map((s) => (
                  <ServiceRow key={s.name} gid={task.gid} service={s} />
                ))}
              </div>
            </PopoverPopup>
          </Popover>
        ) : null}
        {task.blocked ? (
          <span
            className="flex items-center gap-1 text-warning"
            title={task.blocked.lastResult ?? undefined}
          >
            Blocked: {task.blocked.reason}
            <Chip
              onClick={() => void act(task.gid, () => th("DELETE", `/tasks/${task.gid}/block`))}
            >
              Unblock
            </Chip>
          </span>
        ) : null}
        {task.movedBy ? (
          <span className="text-warning">
            Moved to {task.movedBy.to} by {task.movedBy.name}
          </span>
        ) : null}
        <MrActionChips task={task} send={send} />
        {task.stage === "test" && !task.done ? (
          <Chip onClick={() => send(prompts.qaHandoff(task))}>Draft the QA handoff</Chip>
        ) : null}
        {canClean ? (
          <Popover>
            <PopoverTrigger render={<button type="button" className={STRIP_BUTTON} />}>
              Merged: clean up ▾
            </PopoverTrigger>
            <PopoverPopup align="start" padding="compact" width="lg">
              <CleanupPanel gid={task.gid} />
            </PopoverPopup>
          </Popover>
        ) : null}
      </div>
    </>
  );
}

/** Agent prompts for open MRs: failed pipeline, unresolved comments, rebase. */
function MrActionChips({ task, send }: { task: TaskDetail; send: Send }) {
  return task.mrs.flatMap((mr) => {
    if (mr.state !== "opened") return [];
    const chips = [];
    if (mr.pipeline === "failed")
      chips.push(
        <Chip key={`${mr.ref}:pipeline`} onClick={() => send(prompts.fixPipeline(mr))}>
          Fix pipeline ({mr.ref})
        </Chip>,
      );
    if (mr.unresolved > 0)
      chips.push(
        <Chip key={`${mr.ref}:comments`} onClick={() => send(prompts.fixComments(mr))}>
          Address {mr.unresolved} comment{mr.unresolved === 1 ? "" : "s"} ({mr.ref})
        </Chip>,
      );
    if (mr.needsRebase)
      chips.push(
        <Chip key={`${mr.ref}:rebase`} onClick={() => send(prompts.rebase(mr))}>
          Rebase {mr.ref} on {mr.targetBranch}
        </Chip>,
      );
    return chips;
  });
}

/** Tab each page was opened in, keyed by thread and page, so a tab redirected to a sign-in page is still reused. */
const openedTabs = new Map<string, string>();

/** Opens the task's Asana page and open MRs as browser-panel tabs, reusing tabs already on them. */
function useOpenTaskPages(task: TaskDetail, thread: ThreadLike) {
  const openPreview = useAtomCommand(previewEnvironment.open, { reportFailure: false });
  return async () => {
    const threadRef = scopeThreadRef(thread.environmentId, thread.id as ThreadId);
    const pages = [
      { url: task.url, key: task.gid },
      ...task.mrs
        .filter((m) => m.state === "opened")
        .map((m) => ({ url: m.url, key: `/merge_requests/${m.iid}` })),
    ];
    const sessions = readThreadPreviewState(threadRef).sessions;
    const tabs = Object.values(sessions);
    for (const { url, key } of pages) {
      if (!url) continue;
      const remembered = openedTabs.get(`${thread.id}|${key}`);
      // Otherwise match on the task gid or MR path: the user may have opened the page by hand.
      const existing =
        (remembered ? sessions[remembered] : undefined) ??
        tabs.find((t) => t.navStatus._tag !== "Idle" && t.navStatus.url.includes(key));
      if (existing) {
        useRightPanelStore.getState().openBrowser(threadRef, existing.tabId);
        continue;
      }
      const result = await openPreviewSession({ openPreview, threadRef, url });
      if (result._tag === "Success") {
        openedTabs.set(`${thread.id}|${key}`, result.value.tabId);
        useRightPanelStore.getState().openBrowser(threadRef, result.value.tabId);
      }
    }
  };
}

export function TaskHubSuggestions(props: PanelProps) {
  return useIsWorkThread(props.thread) ? <Suggestions {...props} /> : null;
}

/** Pending suggestions (stage moves, cleared blocks), shown above the composer. */
function Suggestions(props: PanelProps) {
  const task = useTaskDetail(props.thread);
  const send = composerSender(props.composerRef);
  if (!task || task.suggestions.length === 0) return null;
  const answer = (s: Suggestion, action: "accept" | "dismiss") =>
    act(task.gid, async () => {
      await th("POST", `/suggestions/${s.id}`, { action });
      if (action === "accept" && s.kind === "block_cleared" && s.payload.prompt)
        send(s.payload.prompt);
    });
  return (
    <div className="flex flex-col gap-1.5 px-1 pb-2">
      {task.suggestions.map((s) => (
        <div
          key={s.id}
          className="flex flex-col gap-1.5 rounded-md border border-primary/40 bg-background p-2 text-xs shadow-sm"
        >
          <p>
            {s.kind === "stage_move"
              ? `Move to ${s.payload.toName}? ${s.payload.reason ?? ""}`
              : s.kind === "block_cleared"
                ? `Unblocked: ${s.payload.reason ?? ""}${s.payload.result ? ` (${s.payload.result})` : ""}`
                : s.kind}
          </p>
          <div className="flex gap-1">
            <Chip onClick={() => void answer(s, "accept")}>
              {s.kind === "block_cleared" ? "Continue the work" : "Accept"}
            </Chip>
            <button
              type="button"
              className="px-2 text-muted-foreground hover:text-foreground"
              onClick={() => void answer(s, "dismiss")}
            >
              Not now
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

function ServiceRow({ gid, service: s }: { gid: string; service: ServiceInfo }) {
  const [logs, setLogs] = useState<string[] | null>(null);
  const running = s.state === "running" || s.state === "starting";
  const name = encodeURIComponent(s.name);
  return (
    <div className="flex flex-col gap-1 text-xs">
      <div className="flex items-center gap-1.5">
        <span
          className={cn(
            "size-1.5 rounded-full",
            s.state === "running"
              ? "bg-success"
              : s.state === "starting"
                ? "animate-pulse bg-warning"
                : s.state === "crashed"
                  ? "bg-destructive"
                  : "bg-muted-foreground/40",
          )}
        />
        <button
          type="button"
          className="min-w-0 flex-1 truncate text-left hover:underline"
          onClick={() =>
            logs
              ? setLogs(null)
              : void th<{ lines: string[] }>("GET", `/services/${gid}/${name}/logs`)
                  .then((r) => setLogs(r.lines))
                  .catch(() => setLogs(s.tail))
          }
          title={s.command}
        >
          {s.name}
          {s.state === "crashed" ? ` (exit ${s.exitCode})` : ""}
        </button>
        {s.port && running ? (
          <a
            href={`http://localhost:${s.port}`}
            target="_blank"
            rel="noreferrer"
            className="text-muted-foreground hover:underline"
          >
            :{s.port}
          </a>
        ) : null}
        <button
          type="button"
          title={running ? "Stop" : "Start"}
          className="rounded p-0.5 hover:bg-accent"
          onClick={() =>
            void act(gid, () =>
              th("POST", `/services/${gid}/${name}/${running ? "stop" : "start"}`),
            )
          }
        >
          {running ? <SquareIcon className="size-3" /> : <PlayIcon className="size-3" />}
        </button>
      </div>
      {logs ? (
        <div className="relative">
          <button
            type="button"
            className="absolute top-1 right-1"
            onClick={() => setLogs(null)}
            title="Hide logs"
          >
            <XIcon className="size-3" />
          </button>
          <pre className="max-h-48 overflow-auto rounded bg-muted p-1.5 font-mono text-3xs leading-tight">
            {logs.join("\n") || "No output yet"}
          </pre>
        </div>
      ) : null}
    </div>
  );
}

const stateDot = (state: RunState) =>
  cn(
    "size-1.5 shrink-0 rounded-full",
    state === "running"
      ? "bg-success"
      : state === "starting"
        ? "animate-pulse bg-warning"
        : state === "crashed"
          ? "bg-destructive"
          : "bg-muted-foreground/40",
  );

const isUp = (a: RunApp) => a.state === "running" || a.state === "starting";

/** Run this task's feature locally in its own port slot (backend + frontends from its worktrees). */
function RunSection({ gid, run }: { gid: string; run: RunView }) {
  const path = `/runs/${gid}`;
  const anyUp = run.apps.some(isUp);
  const feature = run.apps.filter((a) => a.inFeature || isUp(a));
  const extra = run.apps.filter((a) => !a.inFeature && !isUp(a));
  const unusedCopies = run.copies.filter((c) => c !== run.db?.name);
  const canRun = run.apps.some((a) => a.inFeature);
  const button =
    "flex items-center gap-1 rounded border px-1.5 py-0.5 hover:bg-accent disabled:opacity-50";
  return (
    <div className="flex flex-col gap-2 text-xs">
      <div className="flex items-center gap-2">
        <span
          className="min-w-0 flex-1 truncate font-mono text-muted-foreground"
          title={run.host ?? ""}
        >
          {run.host ?? "Run locally"}
        </span>
        {run.busy ? <span className="shrink-0 text-warning">{run.busy}</span> : null}
        {canRun ? (
          <span className="flex shrink-0 items-center gap-1">
            {anyUp ? (
              <>
                <button
                  type="button"
                  className={button}
                  disabled={!!run.busy}
                  title="Stop everything, then start the feature again"
                  onClick={() =>
                    void act(gid, async () => {
                      await th("POST", `${path}/stop`, {});
                      await th("POST", `${path}/start`, {});
                    })
                  }
                >
                  <RotateCcwIcon className="size-3" /> Restart
                </button>
                <button
                  type="button"
                  className={button}
                  disabled={!!run.busy}
                  onClick={() => void act(gid, () => th("POST", `${path}/stop`, {}))}
                >
                  <SquareIcon className="size-3" /> Stop
                </button>
              </>
            ) : (
              <button
                type="button"
                className={cn(button, "border-success/50 text-success")}
                disabled={!!run.busy}
                onClick={() => void act(gid, () => th("POST", `${path}/start`, {}))}
              >
                <PlayIcon className="size-3" /> Run
              </button>
            )}
          </span>
        ) : null}
      </div>
      {!canRun ? (
        <p className="text-muted-foreground text-xs">
          {run.missing.length
            ? `No local worktree for ${run.missing.join(", ")}. Create one with wt.`
            : (run.error ?? "No worktree found for this task.")}
        </p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {run.error ? (
            <pre className="whitespace-pre-wrap rounded bg-destructive/10 p-1.5 font-mono text-3xs text-destructive">
              {run.error}
            </pre>
          ) : null}
          {feature.map((a) => (
            <RunAppRow key={a.key} gid={gid} app={a} />
          ))}
          {extra.length && run.slot ? (
            <p className="flex flex-wrap items-center gap-1 border-t pt-1.5 text-muted-foreground">
              {feature.every((a) => a.kind === "backend")
                ? "No portal in this feature. Run one from the main checkout:"
                : "Also run from the main checkout:"}
              {extra.map((a) => (
                <button
                  key={a.key}
                  type="button"
                  className="rounded border px-1 hover:bg-accent"
                  onClick={() => void act(gid, () => th("POST", `${path}/apps/${a.key}/start`, {}))}
                >
                  + {a.label}
                </button>
              ))}
            </p>
          ) : null}
          {run.db ? (
            <p className="flex flex-wrap items-center gap-1 text-muted-foreground">
              Database: <span className="font-mono text-foreground">{run.db.name}</span>
              {run.db.copy ? (
                <>
                  <span title={run.db.pending.join("\n")}>
                    · own copy ({run.db.pending.length} migration
                    {run.db.pending.length === 1 ? "" : "s"} not in the shared database)
                  </span>
                  <button
                    type="button"
                    className="rounded border px-1 hover:bg-accent disabled:opacity-50"
                    disabled={!!run.busy}
                    title="Drop this copy and make a fresh one from the shared database"
                    onClick={() =>
                      confirm(`Drop ${run.db!.name} and copy the shared database again?`) &&
                      void act(gid, () => th("POST", `${path}/db/reset`, {}))
                    }
                  >
                    Reset
                  </button>
                </>
              ) : (
                " (shared)"
              )}
            </p>
          ) : null}
          {unusedCopies.map((name) => (
            <p key={name} className="flex items-center gap-1 text-muted-foreground">
              Unused copy <span className="font-mono">{name}</span>
              <button
                type="button"
                className="rounded border px-1 hover:bg-accent"
                onClick={() =>
                  confirm(`Delete the database ${name}?`) &&
                  void act(gid, () => th("POST", `${path}/db/delete`, { name }))
                }
              >
                Delete
              </button>
            </p>
          ))}
          {run.missing.length ? (
            <p className="text-muted-foreground">No local worktree for {run.missing.join(", ")}</p>
          ) : null}
        </div>
      )}
    </div>
  );
}

function RunAppRow({ gid, app: a }: { gid: string; app: RunApp }) {
  const [logs, setLogs] = useState<string[] | null>(null);
  const up = isUp(a);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5">
        <span className={stateDot(a.state)} title={a.state} />
        <button
          type="button"
          className="shrink-0 hover:underline"
          title="Show logs"
          onClick={() =>
            logs
              ? setLogs(null)
              : void th<{ lines: string[] }>("GET", `/runs/${gid}/logs/${a.key}?lines=200`)
                  .then((r) => setLogs(r.lines))
                  .catch(() => setLogs([]))
          }
        >
          {a.label}
        </button>
        <span className="min-w-0 flex-1 truncate text-muted-foreground" title={a.branch ?? ""}>
          {a.source === "main" ? `${a.branch ?? "main"} (main checkout)` : a.branch}
          {a.state === "crashed" ? " · crashed, see logs" : ""}
        </span>
        {a.kind === "backend" && a.port && a.state === "running" ? (
          <span
            className="shrink-0 text-muted-foreground"
            title={`API only, no web page. Point Postman at ${a.url ?? `port ${a.port}`}`}
          >
            :{a.port}
          </span>
        ) : a.url && a.state === "running" ? (
          <a
            href={a.url}
            target="_blank"
            rel="noreferrer"
            className="shrink-0 text-muted-foreground hover:underline"
            title={a.url}
          >
            :{a.port}
          </a>
        ) : null}
        <button
          type="button"
          title={up ? `Stop ${a.label}` : `Start ${a.label}`}
          className="rounded p-0.5 hover:bg-accent"
          onClick={() =>
            void act(gid, () =>
              th("POST", `/runs/${gid}/apps/${a.key}/${up ? "stop" : "start"}`, {}),
            )
          }
        >
          {up ? <SquareIcon className="size-3" /> : <PlayIcon className="size-3" />}
        </button>
      </div>
      {logs ? (
        <div className="relative">
          <button
            type="button"
            className="absolute top-1 right-1"
            onClick={() => setLogs(null)}
            title="Hide logs"
          >
            <XIcon className="size-3" />
          </button>
          <pre className="max-h-48 overflow-auto rounded bg-muted p-1.5 font-mono text-3xs leading-tight">
            {logs.join("\n") || "No output yet"}
          </pre>
        </div>
      ) : null}
    </div>
  );
}
