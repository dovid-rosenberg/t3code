/* oxlint-disable t3code/no-untranslated-copy -- personal fork layer: English-only copy (see FORK.md) */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useNavigate } from "@tanstack/react-router";
import { KanbanSquareIcon, RefreshCwIcon } from "lucide-react";
import { useEffect } from "react";
import type {
  CommandPaletteActionItem,
  CommandPaletteSubmenuItem,
} from "~/components/CommandPalette.logic";
import { useProjects, useQuietThreadShells } from "~/state/entities";
import { registerCommands } from "~/shortcuts/dispatcher";
import { buildThreadRouteParams } from "~/threadRoutes";
import { useStartTaskThread } from "./fromAsana";
import { resolveTaskGid } from "./resolve";
import { resync, useTaskHub } from "./store";

const ICON = "size-4 text-icon-muted";

/** Palette rows: jump to an active task's thread (or start one), resync, toggle the panel. */
export function useTaskHubPaletteItems(): Array<
  CommandPaletteActionItem | CommandPaletteSubmenuItem
> {
  const data = useTaskHub((s) => s.data);
  const prefs = useTaskHub((s) => s.prefs);
  const setPref = useTaskHub((s) => s.setPref);
  const threads = useQuietThreadShells();
  const navigate = useNavigate();
  const projects = useProjects();
  const start = useStartTaskThread();
  const tasks: CommandPaletteActionItem[] = [];
  const items: Array<CommandPaletteActionItem | CommandPaletteSubmenuItem> = [
    {
      kind: "action",
      value: "taskhub:resync",
      searchTerms: ["taskhub", "asana", "gitlab", "sync"],
      title: "Taskhub: Resync Asana and GitLab",
      icon: <RefreshCwIcon className={ICON} />,
      run: resync,
    },
    {
      kind: "action",
      value: "taskhub:panel",
      searchTerms: ["taskhub", "task panel", "asana"],
      title: prefs.panelOpen ? "Taskhub: Hide task panel" : "Taskhub: Show task panel",
      icon: <KanbanSquareIcon className={ICON} />,
      run: async () => setPref("panelOpen", !prefs.panelOpen),
    },
  ];
  if (!data) return items;
  const live = threads
    .filter((t) => t.archivedAt === null && t.deletedAt === null)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  // A task with no thread starts one in the project of your latest task-linked thread.
  const workThread = live.find((t) => resolveTaskGid(t, data) !== null);
  const workProject =
    projects.find(
      (p) => p.id === workThread?.projectId && p.environmentId === workThread.environmentId,
    ) ?? projects.find((p) => !p.isScratch);
  for (const task of data.tasks) {
    if (task.done) continue;
    const thread = live.find((t) => resolveTaskGid(t, data) === task.gid);
    tasks.push({
      kind: "action",
      value: `taskhub:task:${task.gid}`,
      searchTerms: ["task", task.name, ...task.mrs.map((m) => `!${m.iid}`)],
      title: task.name,
      searchTitle: task.name,
      description: `${task.stageName ?? "No column"}${thread ? "" : " · start a thread"}`,
      icon: (
        <span
          className="mx-1 size-2 rounded-full"
          style={{ background: task.color ?? "var(--muted-foreground)" }}
        />
      ),
      run: async () => {
        if (thread)
          await navigate({
            to: "/$environmentId/$threadId",
            params: buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id)),
          });
        else if (workProject) await start(workProject, task);
      },
    });
  }
  items.unshift({
    kind: "submenu",
    value: "taskhub:jump",
    searchTerms: ["taskhub", "task", "asana", "jump"],
    title: "Jump to task…",
    icon: <KanbanSquareIcon className={ICON} />,
    addonIcon: <KanbanSquareIcon className="size-4" />,
    groups: [{ value: "taskhub-tasks", label: "Tasks", items: tasks }],
  });
  return items;
}

/** ⌘⇧Y resyncs (⌘⇧R is Force Reload), ⌘\ toggles the task panel. */
export function useTaskHubShortcuts() {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers global key handlers with T3's shortcut dispatcher
  useEffect(
    () =>
      registerCommands(
        {},
        {
          onKeyDown: (e) => {
            if (!(e.metaKey || e.ctrlKey) || e.altKey) return false;
            if (e.shiftKey && e.key.toLowerCase() === "y") {
              void resync();
            } else if (!e.shiftKey && e.key === "\\") {
              const { prefs, setPref } = useTaskHub.getState();
              setPref("panelOpen", !prefs.panelOpen);
            } else return false;
            e.preventDefault();
            return true;
          },
        },
      ),
    [],
  );
}
