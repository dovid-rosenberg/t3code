/* oxlint-disable t3code/no-untranslated-copy, t3code/no-native-title-tooltip -- personal fork layer: English-only copy, plain title hints (see FORK.md) */
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { useEffect, useState } from "react";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { useProjects } from "~/state/entities";
import { th, type StartPlan, type StartResult } from "./api";
import { prompts } from "./prompts";
import { isWorkRoot } from "./resolve";
import { asanaTaskUrl, TaskSearch, type TaskHit } from "./search";
import { refreshTasks, useTaskHub } from "./store";

/** Opens T3's draft for a project with the start prompt filled in. Never sends. */
export function useStartTaskThread() {
  const handleNewThread = useNewThreadHandler();
  return async (
    project: EnvironmentProject,
    hit: Pick<TaskHit, "gid" | "name">,
    work?: { plan: StartPlan; worktrees: StartResult[] },
  ) => {
    const draft = await handleNewThread(scopeProjectRef(project.environmentId, project.id), {
      prompt: work
        ? prompts.start(work.plan, work.worktrees)
        : prompts.startUnlinked(hit.name, asanaTaskUrl(hit.gid)),
    });
    if (!draft || !work) return;
    // The draft keeps this id when it is sent, so it is linked before the agent's first turn.
    await th("POST", `/threads/${encodeURIComponent(draft.threadId)}/link`, { taskGid: hit.gid });
    await refreshTasks();
  };
}

/** "+ From Asana task": pick a task, then make its worktrees and land in a linked draft. */
export function FromAsanaTask(props: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [hit, setHit] = useState<TaskHit | null>(null);
  return (
    <Popover open={open} onOpenChange={(o) => (setOpen(o), o || setHit(null))}>
      <PopoverTrigger
        render={
          <button
            type="button"
            title="Start work on an Asana task"
            className="rounded p-1 hover:bg-accent"
          />
        }
      >
        {props.children}
      </PopoverTrigger>
      <PopoverPopup side="bottom" align="end" padding="compact" width="lg">
        {hit === null ? (
          <TaskSearch autoFocus onPick={setHit} />
        ) : (
          <StartForm hit={hit} onDone={() => (setOpen(false), setHit(null))} />
        )}
      </PopoverPopup>
    </Popover>
  );
}

const FIELD =
  "h-7 rounded-md border border-input bg-background px-2 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

function StartForm({ hit, onDone }: { hit: TaskHit; onDone: () => void }) {
  const data = useTaskHub((s) => s.data);
  const projects = useProjects().filter((p) => !p.isScratch);
  const start = useStartTaskThread();
  const [plan, setPlan] = useState<StartPlan | null>(null);
  const [branch, setBranch] = useState("");
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [projectKey, setProjectKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads the picked task's defaults from the taskhub service
  useEffect(() => {
    let live = true;
    th<StartPlan>("GET", `/tasks/${hit.gid}/start`)
      .then((p) => {
        if (!live) return;
        setPlan(p);
        setBranch(p.branch);
        setName(p.name);
        setPicked(new Set(p.repos.filter((r) => r.worktree).map((r) => r.project)));
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [hit.gid]);

  const keyOf = (p: EnvironmentProject) => `${p.environmentId}:${p.id}`;
  const project =
    projects.find((p) => keyOf(p) === projectKey) ??
    projects.find((p) => isWorkRoot(p.workspaceRoot, data)) ??
    projects[0];
  const existing = plan?.repos.filter((r) => r.worktree && picked.has(r.project)) ?? [];
  const toMake = plan?.repos.filter((r) => !r.worktree && picked.has(r.project)) ?? [];

  const submit = async () => {
    if (!plan || !project) return;
    setBusy(true);
    setError(null);
    try {
      const made = toMake.length
        ? await th<StartResult[]>("POST", `/tasks/${hit.gid}/start`, {
            name,
            branch,
            projects: toMake.map((r) => r.project),
          })
        : [];
      const failed = made.filter((r) => r.error);
      if (failed.length) {
        // Made ones show as existing on the next try, so only the failed repos are repeated.
        const next = await th<StartPlan>("GET", `/tasks/${hit.gid}/start`);
        setPlan(next);
        setError(failed.map((r) => `${r.label}: ${r.error}`).join("\n"));
        return;
      }
      const have = existing.map((r) => ({ ...r, path: r.worktree!.path, error: null }));
      await start(project, hit, { plan, worktrees: [...have, ...made] });
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-2 text-xs"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p className="font-medium text-sm">{hit.name}</p>
      {!plan ? (
        <p className={error ? "text-destructive" : "text-muted-foreground"}>
          {error ?? "Loading…"}
        </p>
      ) : (
        <>
          <p className="text-muted-foreground">Repos this task touches:</p>
          <div className="flex flex-col gap-1.5">
            {plan.repos.map((r) => (
              <label key={r.project} className="flex items-center gap-2">
                <Checkbox
                  checked={picked.has(r.project)}
                  disabled={busy}
                  onCheckedChange={() => {
                    const next = new Set(picked);
                    if (!next.delete(r.project)) next.add(r.project);
                    setPicked(next);
                  }}
                />
                {r.label}
                {r.worktree ? (
                  <span
                    className="min-w-0 truncate text-muted-foreground"
                    title={`${r.worktree.path}\n${r.worktree.branch ?? ""}`}
                  >
                    has a worktree
                  </span>
                ) : null}
              </label>
            ))}
          </div>
          {toMake.length ? (
            <>
              <label className="flex flex-col gap-1">
                Branch
                <input
                  className={FIELD}
                  value={branch}
                  disabled={busy}
                  onChange={(e) => setBranch(e.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1">
                Worktree name (the same in every repo)
                <input
                  className={FIELD}
                  value={name}
                  disabled={busy}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
            </>
          ) : null}
          <label className="flex items-center gap-2">
            Thread in
            <select
              className="h-7 min-w-0 flex-1 rounded-md border border-input bg-background px-1"
              value={project ? keyOf(project) : ""}
              disabled={busy}
              onChange={(e) => setProjectKey(e.target.value)}
            >
              {projects.map((p) => (
                <option key={keyOf(p)} value={keyOf(p)}>
                  {p.title}
                </option>
              ))}
            </select>
          </label>
          {error ? (
            <p className="whitespace-pre-wrap break-words text-destructive">{error}</p>
          ) : null}
          <Button type="submit" size="xs" disabled={busy || !project || !branch || !name}>
            {busy
              ? "Making worktrees…"
              : toMake.length
                ? `Make ${toMake.length} worktree${toMake.length === 1 ? "" : "s"} and open a thread`
                : "Open a thread"}
          </Button>
        </>
      )}
    </form>
  );
}
