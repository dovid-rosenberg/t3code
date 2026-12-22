/* oxlint-disable t3code/no-untranslated-copy, t3code/no-native-title-tooltip -- personal fork layer: English-only copy, plain title hints (see FORK.md) */
import { useEffect, useState } from "react";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { th, type CleanupPlan } from "./api";
import { refreshTasks } from "./store";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const folder = (path: string) => path.split("/").at(-1);

/** The plan, and what is safe to tick up front: merged worktrees with nothing to lose, and database copies. */
async function loadPlan(gid: string) {
  const plan = await th<CleanupPlan>("GET", `/tasks/${gid}/cleanup`);
  const safe = plan.worktrees.filter((w) => w.merged && !w.blockers.length && !w.onlyHere.length);
  return [plan, new Set([...safe.map((w) => w.path), ...plan.dbs])] as const;
}

/** What a merged task left on this machine. Nothing is removed until its box is ticked and the button pressed. */
export function CleanupPanel({ gid }: { gid: string }) {
  const [plan, setPlan] = useState<CleanupPlan | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [branches, setBranches] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removed, setRemoved] = useState<string[]>([]);

  const show = ([next, safe]: Awaited<ReturnType<typeof loadPlan>>) => {
    setPlan(next);
    setPicked(safe);
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- checks the worktrees on disk when the panel opens
  useEffect(() => {
    let live = true;
    loadPlan(gid)
      .then(([next, safe]) => {
        if (!live) return;
        setPlan(next);
        setPicked(safe);
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [gid]);

  if (!plan)
    return (
      <p className={error ? "text-destructive text-xs" : "text-muted-foreground text-xs"}>
        {error ?? "Checking the worktrees…"}
      </p>
    );
  const toggle = (key: string) => {
    const next = new Set(picked);
    if (!next.delete(key)) next.add(key);
    setPicked(next);
  };
  const worktrees = plan.worktrees.filter((w) => picked.has(w.path));
  const dbs = plan.dbs.filter((d) => picked.has(d));
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await th<{ removed: string[]; errors: string[] }>("POST", `/tasks/${gid}/cleanup`, {
        worktrees: worktrees.map((w) => w.path),
        branches,
        dbs,
      });
      setRemoved((prev) => [...prev, ...r.removed]);
      if (r.errors.length) setError(r.errors.join("\n"));
      show(await loadPlan(gid));
      await refreshTasks();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2 text-xs">
      {plan.worktrees.map((w) => (
        <label key={w.path} className="flex items-start gap-2" title={w.path}>
          <Checkbox
            checked={picked.has(w.path)}
            disabled={busy || w.blockers.length > 0}
            onCheckedChange={() => toggle(w.path)}
          />
          <span className="min-w-0 flex-1">
            {w.label} worktree <span className="font-mono">{folder(w.path)}</span>
            <span className="block truncate text-muted-foreground">
              {w.branch ?? "no branch"}
              {w.merged ? "" : " · no merged MR for this branch"}
            </span>
            {w.blockers.length ? (
              <span className="block text-warning">Can't remove: {w.blockers.join("; ")}</span>
            ) : null}
            {w.onlyHere.length ? (
              <span className="block break-words text-warning" title={w.onlyHere.join("\n")}>
                Also deletes {plural(w.onlyHere.length, "git-ignored item")} found only here:{" "}
                {w.onlyHere.slice(0, 5).join(", ")}
                {w.onlyHere.length > 5 ? "…" : ""}
              </span>
            ) : null}
          </span>
        </label>
      ))}
      {plan.dbs.map((name) => (
        <label key={name} className="flex items-center gap-2">
          <Checkbox
            checked={picked.has(name)}
            disabled={busy}
            onCheckedChange={() => toggle(name)}
          />
          <span>
            Database copy <span className="font-mono">{name}</span>
          </span>
        </label>
      ))}
      {plan.worktrees.some((w) => w.merged && w.branch) ? (
        <label className="flex items-center gap-2 border-t pt-2">
          <Checkbox
            checked={branches}
            disabled={busy}
            onCheckedChange={(v) => setBranches(v === true)}
          />
          Also delete the merged local branches (GitLab isn't touched)
        </label>
      ) : null}
      {plan.slot ? (
        <p className="text-muted-foreground">
          Removing also stops its local run and frees slot {plan.slot}.
        </p>
      ) : null}
      {removed.length ? <p className="text-success">Removed {removed.join(", ")}</p> : null}
      {error ? <p className="whitespace-pre-wrap break-words text-destructive">{error}</p> : null}
      {plan.worktrees.length + plan.dbs.length === 0 ? (
        <p className="text-muted-foreground">Nothing left to clean up.</p>
      ) : (
        <Button
          size="xs"
          variant="destructive-outline"
          disabled={busy || worktrees.length + dbs.length === 0}
          onClick={() => void remove()}
        >
          {busy
            ? "Removing…"
            : `Remove ${[
                worktrees.length ? plural(worktrees.length, "worktree") : null,
                dbs.length ? plural(dbs.length, "database") : null,
              ]
                .filter(Boolean)
                .join(" and ")}`}
        </Button>
      )}
    </div>
  );
}
