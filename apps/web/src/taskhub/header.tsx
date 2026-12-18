/* oxlint-disable t3code/no-untranslated-copy, t3code/no-native-title-tooltip -- personal fork layer: English-only copy, plain title hints (see FORK.md) */
import { ChevronDownIcon, GitBranchIcon, PanelRightIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { cn } from "~/lib/utils";
import { th } from "./api";
import { resolveTask, useIsWorkThread, type ThreadLike } from "./resolve";
import { focusThread, refreshTasks, useTaskHub } from "./store";
import { useTaskHubData } from "./sidebar";

export function TaskHubStagePill({ thread }: { thread: ThreadLike }) {
  return useIsWorkThread(thread) ? <StagePill thread={thread} /> : null;
}

/** Stage pill + branch in the chat header. Opening a thread also tells taskhub to focus (and mark seen). */
function StagePill({ thread }: { thread: ThreadLike }) {
  const data = useTaskHubData();
  const panelOpen = useTaskHub((s) => s.prefs.panelOpen);
  const setPref = useTaskHub((s) => s.setPref);
  const [error, setError] = useState<string | null>(null);
  const task = resolveTask(thread, data);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the local service which thread is on screen (fast polling, clears "moved by")
  useEffect(() => {
    void focusThread({
      threadId: thread.id,
      branch: thread.branch,
      worktreePath: thread.worktreePath,
    });
  }, [thread.id, thread.branch, thread.worktreePath]);

  const move = async (stage: string) => {
    if (!task) return;
    setError(null);
    try {
      await th("POST", `/tasks/${task.gid}/stage`, { stage });
      await refreshTasks();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    // mr-10: ChatHeader reserves room for three titlebar buttons; the maximize button makes four.
    <div className="mr-10 flex shrink-0 items-center gap-1.5 text-xs">
      {thread.branch ? (
        <span
          className="hidden max-w-48 items-center gap-1 truncate text-muted-foreground lg:flex"
          title={thread.worktreePath ?? thread.branch}
        >
          <GitBranchIcon className="size-3 shrink-0" />
          <span className="truncate">{thread.branch}</span>
        </span>
      ) : null}
      {task ? (
        task.followsParent || !task.stage ? (
          <span
            className="rounded-full border px-2 py-0.5 text-muted-foreground"
            title={task.followsParent ? "Subtask: follows its parent's column" : undefined}
          >
            {task.stageName ?? "No column"}
          </span>
        ) : (
          <Menu>
            <MenuTrigger
              render={<button type="button" />}
              title={error ?? `${task.name}: move to another column`}
              className={cn(
                "flex items-center gap-1 rounded-full px-2 py-0.5 font-medium",
                error && "ring-1 ring-destructive",
              )}
              style={{ color: task.color ?? undefined, background: `${task.color ?? "#888888"}26` }}
            >
              <span
                className="size-1.5 rounded-full"
                style={{ background: task.color ?? undefined }}
              />
              {task.stageName}
              <ChevronDownIcon className="size-3" />
            </MenuTrigger>
            <MenuPopup align="end">
              {data?.columns.map((c) => (
                <MenuItem
                  key={c.stage}
                  disabled={c.stage === task.stage}
                  onClick={() => void move(c.stage)}
                >
                  <span className="size-2 rounded-full" style={{ background: c.color }} />
                  {c.name}
                </MenuItem>
              ))}
            </MenuPopup>
          </Menu>
        )
      ) : null}
      <button
        type="button"
        title="Task panel (⌘\\)"
        aria-pressed={panelOpen}
        onClick={() => setPref("panelOpen", !panelOpen)}
        className={cn(
          "rounded p-1 text-muted-foreground hover:bg-accent",
          panelOpen && "text-foreground",
        )}
      >
        <PanelRightIcon className="size-3.5" />
      </button>
    </div>
  );
}
