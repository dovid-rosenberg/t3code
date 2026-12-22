import { describe, expect, it } from "vite-plus/test";
import type { Need } from "./api";
import { diffNeeds } from "./needs.logic";

const need = (key: string, count?: number): Need => ({
  key,
  kind: count === undefined ? "merge" : "comments",
  taskGid: "t",
  text: key,
  url: null,
  ...(count === undefined ? {} : { count }),
});

describe("diffNeeds", () => {
  it("announces new items and extra comments once, never a first look or fewer comments", () => {
    const step = (seen: ReturnType<typeof diffNeeds>["seen"] | null, ...needs: Need[]) => {
      const r = diffNeeds(seen, needs);
      return { keys: r.fresh.map((n) => n.key), seen: r.seen };
    };
    const first = step(null, need("merge:1"), need("comments:1", 2));
    expect(first.keys).toEqual([]);
    const fewer = step(first.seen, need("merge:1"), need("comments:1", 1));
    expect(fewer.keys).toEqual([]);
    const more = step(fewer.seen, need("merge:1"), need("comments:1", 2), need("pipeline:1:9"));
    expect(more.keys).toEqual(["comments:1", "pipeline:1:9"]);
    // The merge item blinks out and back; the comments are all resolved, then a new one arrives.
    const gone = step(more.seen);
    expect(step(gone.seen, need("merge:1"), need("comments:1", 1)).keys).toEqual(["comments:1"]);
  });
});
