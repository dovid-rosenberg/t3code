/* oxlint-disable t3code/no-untranslated-copy -- personal fork layer: English-only copy (see FORK.md) */
import { useEffect, useState } from "react";
import { cn } from "~/lib/utils";
import { th } from "./api";

export interface TaskHit {
  gid: string;
  name: string;
  stageName: string | null;
}

/** Asana task picker: accepts a task URL or id, an MR number, or words from the name. */
export function TaskSearch(props: {
  onPick: (hit: TaskHit) => void;
  autoFocus?: boolean;
  className?: string;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<TaskHit[]>([]);
  const [error, setError] = useState<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- debounced query against the taskhub service
  useEffect(() => {
    if (!q.trim()) return;
    let live = true;
    const id = setTimeout(() => {
      th<TaskHit[]>("GET", `/search/tasks?q=${encodeURIComponent(q)}`)
        .then((r) => live && (setHits(r), setError(null)))
        .catch((e: Error) => live && setError(e.message));
    }, 250);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [q]);
  return (
    <div className={cn("flex flex-col gap-1", props.className)}>
      <input
        autoFocus={props.autoFocus}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Asana URL, task name, or MR number"
        className="h-8 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      />
      {error ? <p className="px-1 text-destructive text-xs">{error}</p> : null}
      <ul className="max-h-64 overflow-y-auto">
        {(q.trim() ? hits : []).map((h) => (
          <li key={h.gid}>
            <button
              type="button"
              onClick={() => props.onPick(h)}
              className="flex w-full items-baseline gap-2 rounded px-2 py-1 text-left text-sm hover:bg-accent"
            >
              <span className="min-w-0 flex-1 truncate">{h.name}</span>
              {h.stageName ? (
                <span className="shrink-0 text-muted-foreground text-xs">{h.stageName}</span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const asanaTaskUrl = (gid: string) => `https://app.asana.com/0/0/${gid}`;
