/* oxlint-disable t3code/no-untranslated-copy, t3code/no-native-title-tooltip -- personal fork layer: English-only copy, plain title hints (see FORK.md) */
import {
  ChevronRightIcon,
  ExternalLinkIcon,
  PlayIcon,
  RotateCcwIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useState, type RefObject } from "react";
import type { ChatComposerHandle } from "~/components/chat/ChatComposer";
import { cn } from "~/lib/utils";
import {
  th,
  type MrDetail,
  type RunApp,
  type RunState,
  type RunView,
  type ServiceInfo,
  type Suggestion,
  type TaskDetail,
} from "./api";
import { prompts } from "./prompts";
import { resolveTask, useIsWorkThread, type ThreadLike } from "./resolve";
import { TaskSearch } from "./search";
import { MrChip, useTaskHubData } from "./sidebar";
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

/** Collapsible right-hand task panel, beside T3's own right panel. */
function Panel(props: PanelProps) {
  const send = composerSender(props.composerRef);
  const open = useTaskHub((s) => s.prefs.panelOpen);
  const online = useTaskHub((s) => s.online);
  const task = useTaskDetail(props.thread);
  if (!open) return null;
  return (
    <aside className="flex w-80 shrink-0 flex-col overflow-y-auto border-l bg-background pt-12 text-sm">
      {online === false ? (
        <p className="p-3 text-muted-foreground text-xs">
          The taskhub service isn't reachable. Start it with{" "}
          <code>launchctl kickstart gui/$UID/com.taskhub.service</code>.
        </p>
      ) : task ? (
        <TaskBody task={task} thread={props.thread} send={send} />
      ) : (
        <LinkTask thread={props.thread} />
      )}
    </aside>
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

function Section(props: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5 border-t px-3 py-2.5">
      <h3 className="flex items-center justify-between font-medium text-muted-foreground text-xs uppercase tracking-wide">
        {props.title}
        {props.right}
      </h3>
      {props.children}
    </section>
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

function TaskBody({ task, thread, send }: { task: TaskDetail; thread: ThreadLike; send: Send }) {
  const worktree =
    thread.worktreePath ?? task.threads.find((t) => t.worktreePath)?.worktreePath ?? null;
  const openMrs = task.mrs.filter((m) => m.state !== "closed");
  return (
    <>
      <header className="flex flex-col gap-1 p-3">
        <a
          href={task.url ?? undefined}
          target="_blank"
          rel="noreferrer"
          className="font-medium leading-snug hover:underline"
        >
          {task.name}
        </a>
        <p className="flex flex-wrap items-center gap-x-2 text-muted-foreground text-xs">
          <span style={{ color: task.color ?? undefined }}>{task.stageName ?? "No column"}</span>
          {task.assignee ? <span>{task.assignee}</span> : null}
          {task.subtasks.total ? (
            <span>
              {task.subtasks.done}/{task.subtasks.total} subtasks
            </span>
          ) : null}
          {task.followsParent ? <span>follows parent</span> : null}
        </p>
        {task.movedBy ? (
          <p className="text-warning text-xs">
            Moved to {task.movedBy.to} by {task.movedBy.name}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-1 pt-1">
          {worktree ? (
            <button
              type="button"
              className="rounded border px-2 py-0.5 text-xs hover:bg-accent"
              onClick={() =>
                void act(task.gid, () => th("POST", "/open/editor", { path: worktree }))
              }
            >
              Open in Zed
            </button>
          ) : null}
          <button
            type="button"
            className="rounded border px-2 py-0.5 text-xs hover:bg-accent"
            onClick={() => void act(task.gid, () => th("POST", `/tasks/${task.gid}/open-links`))}
          >
            Open all links
          </button>
        </div>
      </header>

      {task.blocked ? (
        <Section title="Blocked">
          <p className="text-xs">{task.blocked.reason}</p>
          {task.blocked.lastResult ? (
            <p className="text-muted-foreground text-xs">Last check: {task.blocked.lastResult}</p>
          ) : null}
          <div>
            <Chip
              onClick={() => void act(task.gid, () => th("DELETE", `/tasks/${task.gid}/block`))}
            >
              Unblock
            </Chip>
          </div>
        </Section>
      ) : null}

      {task.done || task.stage === "test" ? (
        <Section title={task.done ? "Done" : "Test"}>
          <div className="flex flex-wrap gap-1">
            {task.stage === "test" && !task.done ? (
              <Chip onClick={() => send(prompts.qaHandoff(task))}>Draft the QA handoff</Chip>
            ) : null}
            {task.done ? (
              <Chip onClick={() => send(prompts.cleanup(task))}>Clean up this task</Chip>
            ) : null}
          </div>
        </Section>
      ) : null}

      <Section title={`Merge requests${openMrs.length ? ` (${openMrs.length})` : ""}`}>
        {task.mrs.length === 0 ? (
          <p className="text-muted-foreground text-xs">No MRs yet. {task.matchHint}</p>
        ) : (
          <MrCards mrs={task.mrs} send={send} />
        )}
      </Section>

      {task.run ? <RunSection gid={task.gid} run={task.run} /> : null}

      {task.services.length ? (
        <Section title="Services">
          {task.services.map((s) => (
            <ServiceRow key={s.name} gid={task.gid} service={s} />
          ))}
        </Section>
      ) : null}

      {task.activity.length ? (
        <Section title="Activity">
          <ul className="flex flex-col gap-1 text-xs">
            {task.activity.slice(0, 25).map((a) => (
              <li key={`${a.at}:${a.kind}:${a.text}`} className="flex gap-2">
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {shortTime(a.at)}
                </span>
                <span className="min-w-0">
                  {a.url ? (
                    <a href={a.url} target="_blank" rel="noreferrer" className="hover:underline">
                      {a.text}
                    </a>
                  ) : (
                    a.text
                  )}
                  {a.actor && a.actor !== "you" ? (
                    <span className="text-muted-foreground"> · {a.actor}</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}

const shortTime = (iso: string) => {
  const d = new Date(iso);
  return Date.now() - d.getTime() < 86_400_000
    ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString([], { month: "short", day: "numeric" });
};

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

function MrCards({ mrs, send }: { mrs: MrDetail[]; send: Send }) {
  const needy = mrs.find(
    (m) => m.state === "opened" && (m.pipeline === "failed" || m.unresolved > 0),
  );
  const [openRef, setOpenRef] = useState<string | null | undefined>(undefined);
  const current = openRef === undefined ? (needy?.ref ?? null) : openRef;
  return (
    <div className="flex flex-col gap-1.5">
      {mrs.map((mr) => (
        <MrCard
          key={mr.ref}
          mr={mr}
          open={current === mr.ref}
          onToggle={() => setOpenRef(current === mr.ref ? null : mr.ref)}
          send={send}
        />
      ))}
    </div>
  );
}

function MrCard({
  mr,
  open,
  onToggle,
  send,
}: {
  mr: MrDetail;
  open: boolean;
  onToggle: () => void;
  send: Send;
}) {
  const failed = mr.jobs.filter((j) => j.status === "failed");
  const closed = mr.state === "closed";
  return (
    <div className={cn("rounded-md border", closed && "opacity-60")}>
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-start gap-1.5 p-2 text-left"
      >
        <ChevronRightIcon
          className={cn("mt-0.5 size-3 shrink-0 transition-transform", open && "rotate-90")}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate text-xs">
            {mr.draft && !/^draft:/i.test(mr.title) ? (
              <span className="text-muted-foreground">Draft: </span>
            ) : null}
            {mr.title}
          </span>
          <span className="flex flex-wrap items-center gap-1 text-2xs text-muted-foreground">
            <MrChip mr={mr} />
            {mr.state !== "opened" ? <span>{mr.state}</span> : null}
            {mr.needsRebase && mr.state === "opened" ? (
              <span className="text-warning">needs rebase</span>
            ) : null}
          </span>
        </span>
      </button>
      {open ? (
        <div className="flex flex-col gap-2 border-t p-2 text-xs">
          <p className="flex flex-wrap gap-x-2 text-muted-foreground">
            <span>
              {mr.sourceBranch} → {mr.targetBranch}
            </span>
            {mr.additions !== null ? (
              <span>
                <span className="text-success">+{mr.additions}</span>{" "}
                <span className="text-destructive">−{mr.deletions}</span> · {mr.filesChanged} files
              </span>
            ) : null}
            {mr.behind ? <span className="text-warning">{mr.behind} behind</span> : null}
          </p>
          <p className="flex gap-2">
            <a
              href={mr.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 hover:underline"
            >
              Open MR <ExternalLinkIcon className="size-3" />
            </a>
            <a href={mr.diffUrl} target="_blank" rel="noreferrer" className="hover:underline">
              Changes
            </a>
            <span className="text-muted-foreground">
              linked by {mr.linkSource.replace(/_/g, " ")}
            </span>
          </p>
          {mr.labels.length ? (
            <p className="flex flex-wrap gap-1">
              {mr.labels.map((l) => (
                <span key={l} className="rounded bg-muted px-1">
                  {l}
                </span>
              ))}
            </p>
          ) : null}

          {mr.jobs.length ? (
            <div className="flex flex-col gap-1">
              <p className="text-muted-foreground">
                Pipeline {mr.pipeline} · {mr.jobs.filter((j) => j.status === "success").length}{" "}
                passed{failed.length ? `, ${failed.length} failed` : ""}
              </p>
              {failed.map((j) => (
                <div key={j.id} className="flex flex-col gap-1 rounded bg-destructive/5 p-1.5">
                  <a
                    href={j.url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-destructive hover:underline"
                  >
                    ✗ {j.name}
                  </a>
                  {j.failureSummary ? (
                    <pre className="max-h-40 overflow-auto whitespace-pre-wrap font-mono text-3xs leading-tight">
                      {j.failureSummary}
                    </pre>
                  ) : null}
                  {closed ? null : (
                    <div>
                      <Chip onClick={() => send(prompts.fixJob(mr, j))}>Fix {j.name} failure</Chip>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : null}

          {mr.approvers.length ? (
            <p>
              <span className="text-muted-foreground">Approvals: </span>
              {mr.approvers.map((a) => a.name).join(", ")}
            </p>
          ) : mr.state === "opened" ? (
            <p className="text-muted-foreground">No approvals yet</p>
          ) : null}

          {mr.discussions.map((d) => (
            <div key={d.id} className="flex flex-col gap-1 rounded bg-warning/5 p-1.5">
              <a
                href={d.url}
                target="_blank"
                rel="noreferrer"
                className="text-muted-foreground hover:underline"
              >
                {d.author}
                {d.filePath ? ` · ${d.filePath}${d.line ? `:${d.line}` : ""}` : ""}
              </a>
              <p className="line-clamp-4 whitespace-pre-wrap">{d.body}</p>
              <div className="flex gap-1">
                <Chip onClick={() => send(prompts.fixComment(mr, d))}>Fix comment</Chip>
                <Chip onClick={() => send(prompts.draftReply(mr, d))}>Draft a reply</Chip>
              </div>
            </div>
          ))}

          {mr.state === "opened" && mr.needsRebase ? (
            <div>
              <Chip onClick={() => send(prompts.rebase(mr))}>Rebase on {mr.targetBranch}</Chip>
            </div>
          ) : null}
          {mr.alsoIn.length ? (
            <p className="text-muted-foreground">
              Also in: {mr.alsoIn.map((t) => t.name).join(", ")}
            </p>
          ) : null}
        </div>
      ) : null}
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
    <Section
      title="Run locally"
      right={
        canRun ? (
          <span className="flex items-center gap-1 text-xs">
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
        ) : null
      }
    >
      {!canRun ? (
        <p className="text-muted-foreground text-xs">
          {run.missing.length
            ? `No local worktree for ${run.missing.join(", ")}. Create one with wt.`
            : (run.error ?? "No worktree found for this task.")}
        </p>
      ) : (
        <div className="flex flex-col gap-1.5 text-xs">
          <p className="text-muted-foreground">
            {run.slot ? `Slot ${run.slot} · ` : ""}
            {run.host}
            {run.busy ? <span className="ml-1 text-warning">{run.busy}</span> : null}
          </p>
          {run.error ? (
            <pre className="whitespace-pre-wrap rounded bg-destructive/10 p-1.5 font-mono text-3xs text-destructive">
              {run.error}
            </pre>
          ) : null}
          {feature.map((a) => (
            <RunAppRow key={a.key} gid={gid} app={a} />
          ))}
          {extra.length && run.slot ? (
            <p className="flex flex-wrap items-center gap-1 text-muted-foreground">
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
    </Section>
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
