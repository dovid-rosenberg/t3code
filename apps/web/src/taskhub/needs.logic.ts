import type { Need } from "./api";

export type SeenNeeds = Record<string, number>;

/**
 * Which needs are new since the last look. A first look is a baseline: nothing is new.
 * More comments on an MR is new; fewer isn't. Other keys change when the thing itself changes, so one
 * that briefly vanishes (GitLab recomputing an MR's merge status) isn't announced again.
 */
export function diffNeeds(seen: SeenNeeds | null, needs: readonly Need[]) {
  const fresh = seen
    ? needs.filter((n) => !(n.key in seen) || (n.count ?? 0) > (seen[n.key] ?? 0))
    : [];
  const current = Object.fromEntries(needs.map((n) => [n.key, n.count ?? 0]));
  const kept = Object.entries(seen ?? {}).filter(
    ([key]) => !(key in current) && !key.startsWith("comments:"),
  );
  return { fresh, seen: { ...Object.fromEntries(kept.slice(-300)), ...current } };
}
