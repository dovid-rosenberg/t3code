/* oxlint-disable t3code/no-untranslated-copy, t3code/no-native-title-tooltip -- personal fork layer: English-only copy, plain title hints (see FORK.md) */
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { useState } from "react";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { useProjects } from "~/state/entities";
import { asanaTaskUrl, TaskSearch, type TaskHit } from "./search";

export function startPrompt(hit: Pick<TaskHit, "gid" | "name">) {
  const url = asanaTaskUrl(hit.gid);
  return `Start work on the Asana task "${hit.name}": ${url}\n\nFirst run \`taskhub link ${url}\` so this thread is linked to the task, then read it with \`taskhub task\`.`;
}

/** Opens T3's draft for a project with the start prompt filled in. Never sends. */
export function useStartTaskThread() {
  const handleNewThread = useNewThreadHandler();
  return (project: EnvironmentProject, hit: Pick<TaskHit, "gid" | "name">) =>
    handleNewThread(scopeProjectRef(project.environmentId, project.id), {
      prompt: startPrompt(hit),
    });
}

/** "+ From Asana task": pick a task, then a T3 project, and land in its draft. */
export function FromAsanaTask(props: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [hit, setHit] = useState<TaskHit | null>(null);
  const projects = useProjects().filter((p) => !p.isScratch);
  const start = useStartTaskThread();
  return (
    <Popover open={open} onOpenChange={(o) => (setOpen(o), o || setHit(null))}>
      <PopoverTrigger
        render={
          <button
            type="button"
            title="New thread from an Asana task"
            className="rounded p-1 hover:bg-accent"
          />
        }
      >
        {props.children}
      </PopoverTrigger>
      <PopoverPopup side="bottom" align="end" className="w-80">
        {hit === null ? (
          <TaskSearch autoFocus onPick={setHit} />
        ) : (
          <div className="flex flex-col gap-1">
            <p className="truncate px-1 font-medium text-sm">{hit.name}</p>
            <p className="px-1 text-muted-foreground text-xs">Start the thread in:</p>
            <ul className="max-h-64 overflow-y-auto">
              {projects.map((p) => (
                <li key={`${p.environmentId}:${p.id}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      setHit(null);
                      void start(p, hit);
                    }}
                    className="flex w-full items-baseline gap-2 rounded px-2 py-1 text-left text-sm hover:bg-accent"
                  >
                    <span className="shrink-0">{p.title}</span>
                    <span className="min-w-0 truncate text-muted-foreground text-xs">
                      {p.workspaceRoot}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </PopoverPopup>
    </Popover>
  );
}
