/* oxlint-disable t3code/no-untranslated-copy, t3code/no-native-title-tooltip -- personal fork layer: English-only copy, plain title hints (see FORK.md) */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
  type ThreadListStatus,
} from "@t3tools/client-runtime/state/thread-status";
import { type AnyRouter, useRouter } from "@tanstack/react-router";
import {
  BotIcon,
  CircleXIcon,
  GitBranchIcon,
  InboxIcon,
  type LucideIcon,
  MessageSquareIcon,
  MoveRightIcon,
  SquareArrowOutUpRightIcon,
  UnlockIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { PullRequestGlyph } from "~/components/pullRequest/pullRequestIcons";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { cn } from "~/lib/utils";
import { readThreadShells, useProjects, useQuietThreadShells } from "~/state/entities";
import { buildThreadRouteParams } from "~/threadRoutes";
import { th, type Need, type TasksPayload } from "./api";
import { CleanupPanel } from "./cleanup";
import { canNotify, enableNotifications } from "./notify";
import { isWorkRoot, resolveTaskGid } from "./resolve";
import { onNewNeeds, refreshTasks, useTaskHub } from "./store";

const ICON: Record<Need["kind"], [LucideIcon, string]> = {
  pipeline: [CircleXIcon, "text-destructive"],
  comments: [MessageSquareIcon, "text-warning"],
  rebase: [GitBranchIcon, "text-warning"],
  merge: [PullRequestGlyph.merged, "text-success"],
  suggestion: [MoveRightIcon, "text-primary"],
  unblocked: [UnlockIcon, "text-success"],
  moved: [MoveRightIcon, "text-warning"],
};

const AGENT_NEEDS: Partial<Record<ThreadListStatus, string>> = {
  approval: "Agent needs your approval",
  input: "Agent asked you a question",
  action: "Agent waits for something only you can do",
  request: "A guest message waits for you",
  failed: "Agent run failed",
  limited: "Agent hit a usage limit",
};

function agentNeed(t: EnvironmentThreadShell): string | null {
  if (t.archivedAt || t.settledOverride === "settled") return null;
  if (t.lineage.relationshipToParent === "subagent") return null; // its parent thread reports it
  if (t.snoozedUntil && Date.parse(t.snoozedUntil) > Date.now()) return null;
  const status = resolveThreadListRowStatus(t);
  return (
    AGENT_NEEDS[status] ??
    (status === "ready" && hasUnseenCompletion(t) ? "Agent finished, not read yet" : null)
  );
}

const openThread = (router: AnyRouter, t: EnvironmentThreadShell) =>
  router.navigate({
    to: "/$environmentId/$threadId",
    params: buildThreadRouteParams(scopeThreadRef(t.environmentId, t.id)),
  });

/** The task's latest thread, or its page when it has none. */
function openTask(router: AnyRouter, gid: string, url: string | null) {
  const data = useTaskHub.getState().data;
  const thread = data
    ? readThreadShells()
        .filter((t) => t.archivedAt === null && resolveTaskGid(t, data) === gid)
        .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
    : undefined;
  if (thread) void openThread(router, thread);
  else if (url) window.open(url, "_blank", "noopener");
}

/** Everything waiting on you, in one list: agents, MRs, suggestions, and merged tasks to clean up. */
export function TaskHubNeeds({ data }: { data: TasksPayload }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const threads = useQuietThreadShells();
  const projects = useProjects();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- gives the taskhub event stream a router to open threads with
  useEffect(() => onNewNeeds((gid, url) => openTask(router, gid, url)), [router]);

  const work = new Set(
    projects
      .filter((p) => isWorkRoot(p.workspaceRoot, data))
      .map((p) => `${p.environmentId}:${p.id}`),
  );
  const agents = threads.flatMap((thread) => {
    const text = work.has(`${thread.environmentId}:${thread.projectId}`) ? agentNeed(thread) : null;
    return text ? [{ thread, text }] : [];
  });
  const count = agents.length + data.needs.length;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            title="Everything waiting on you"
            className={cn(
              "flex shrink-0 items-center gap-1 rounded px-1 py-0.5 hover:bg-accent",
              count > 0 && "font-medium text-foreground",
            )}
          />
        }
      >
        <InboxIcon className="size-3.5" />
        {count > 0 ? count : null}
      </PopoverTrigger>
      <PopoverPopup side="bottom" align="start" padding="compact" width="lg">
        <NeedsList
          data={data}
          agents={agents}
          go={(run) => {
            setOpen(false);
            run(router);
          }}
        />
      </PopoverPopup>
    </Popover>
  );
}

function NeedsList(props: {
  data: TasksPayload;
  agents: { thread: EnvironmentThreadShell; text: string }[];
  go: (run: (router: AnyRouter) => void) => void;
}) {
  const { data, agents, go } = props;
  const [cleaning, setCleaning] = useState<string | null>(null);
  const [notify, setNotify] = useState(canNotify);
  const [error, setError] = useState<string | null>(null);
  const gids = [...new Set(data.needs.map((n) => n.taskGid))];
  const act = (path: string, body: unknown = {}) =>
    th("POST", path, body)
      .then(refreshTasks)
      .catch((e: Error) => setError(e.message));
  return (
    <div className="flex flex-col gap-3 text-xs">
      {notify ? null : (
        <button
          type="button"
          className="rounded border px-2 py-1 text-muted-foreground hover:bg-accent"
          onClick={() =>
            void enableNotifications().then((on) => {
              setNotify(on);
              if (!on)
                setError("Notifications are blocked for this site in the browser's settings.");
            })
          }
        >
          Turn on Mac notifications for these
        </button>
      )}
      {error ? <p className="px-1 text-destructive">{error}</p> : null}
      {agents.length + data.needs.length === 0 ? (
        <p className="text-muted-foreground">Nothing is waiting on you.</p>
      ) : null}
      {agents.length ? (
        <section className="flex flex-col gap-0.5">
          <h3 className="px-1 font-medium">Agents</h3>
          {agents.map(({ thread, text }) => (
            <Row
              key={`${thread.environmentId}:${thread.id}`}
              icon={[BotIcon, "text-primary"]}
              onClick={() => go((router) => void openThread(router, thread))}
            >
              <span className="block truncate">{thread.title}</span>
              <span className="block text-muted-foreground">{text}</span>
            </Row>
          ))}
        </section>
      ) : null}
      {gids.map((gid) => (
        <section key={gid} className="flex flex-col gap-0.5">
          <h3
            className="truncate px-1 font-medium"
            title={data.tasks.find((t) => t.gid === gid)?.name}
          >
            {data.tasks.find((t) => t.gid === gid)?.name}
          </h3>
          {data.needs
            .filter((n) => n.taskGid === gid)
            .map((n) => (
              <Row
                key={n.key}
                icon={ICON[n.kind]}
                onClick={() => go((router) => openTask(router, gid, n.url))}
                actions={
                  n.kind === "suggestion" ? (
                    <>
                      {(["accept", "dismiss"] as const).map((action) => (
                        <SmallButton
                          key={action}
                          onClick={() => act(`/suggestions/${n.key.split(":")[1]}`, { action })}
                        >
                          {action === "accept" ? "Move" : "Not now"}
                        </SmallButton>
                      ))}
                    </>
                  ) : n.kind === "moved" ? (
                    <SmallButton onClick={() => act(`/tasks/${gid}/seen`)}>Got it</SmallButton>
                  ) : n.url ? (
                    <a
                      href={n.url}
                      target="_blank"
                      rel="noreferrer"
                      title="Open in the browser"
                      className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      <SquareArrowOutUpRightIcon className="size-3" />
                    </a>
                  ) : null
                }
              >
                {n.text}
              </Row>
            ))}
        </section>
      ))}
      {data.cleanup.length ? (
        <section className="flex flex-col gap-0.5 border-t pt-2">
          <h3 className="px-1 font-medium text-muted-foreground">Merged, can be cleaned up</h3>
          {data.cleanup.map((c) => (
            <div key={c.taskGid}>
              <button
                type="button"
                aria-expanded={cleaning === c.taskGid}
                className="w-full truncate rounded px-1 py-1 text-left hover:bg-accent"
                onClick={() => setCleaning(cleaning === c.taskGid ? null : c.taskGid)}
              >
                {cleaning === c.taskGid ? "▾" : "▸"} {c.name}
              </button>
              {cleaning === c.taskGid ? (
                <div className="px-2 py-1.5">
                  <CleanupPanel gid={c.taskGid} />
                </div>
              ) : null}
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}

function Row(props: {
  icon: [LucideIcon, string];
  onClick: () => void;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [Icon, color] = props.icon;
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={props.onClick}
        className="flex min-w-0 flex-1 items-start gap-2 rounded px-1 py-1 text-left hover:bg-accent"
      >
        <Icon className={cn("mt-0.5 size-3 shrink-0", color)} />
        <span className="min-w-0 flex-1">{props.children}</span>
      </button>
      {props.actions}
    </div>
  );
}

function SmallButton(props: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className="shrink-0 rounded border px-1.5 py-0.5 hover:bg-accent"
    >
      {props.children}
    </button>
  );
}
