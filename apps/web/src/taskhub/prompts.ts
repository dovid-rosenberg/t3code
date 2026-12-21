import type { MrSummary, TaskDetail } from "./api";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export const prompts = {
  fixComments: (mr: MrSummary) =>
    `${mr.ref} has ${plural(mr.unresolved, "unresolved review thread")}. Read them with \`glab mr view ${mr.url} --unresolved\`. Make the changes they ask for and tell me what you did. For any you disagree with, draft a reply and show me. Don't post on GitLab.`,
  fixPipeline: (mr: MrSummary) =>
    `The pipeline failed on ${mr.ref} (${mr.url}/pipelines). Get the failed jobs' summaries with \`taskhub job-log ${mr.iid}\` (full logs: \`glab ci trace <job-id>\`). Find the cause and fix it.`,
  rebase: (mr: MrSummary) =>
    `${mr.ref} (${mr.sourceBranch}) needs a rebase on ${mr.targetBranch}. Rebase it on origin/${mr.targetBranch}, resolve any conflicts, run the tests, and ask me before force-pushing.`,
  qaHandoff: (t: TaskDetail) =>
    `This task just moved to Test. Draft the QA handoff comment for the Asana task "${t.name}": what changed, how to test it, and anything risky, based on ${t.mrs
      .filter((m) => m.state !== "closed")
      .map((m) => m.ref)
      .join(", ")}. Show me the draft; after I approve it, post it with \`taskhub comment\`.`,
  cleanup: (t: TaskDetail) =>
    `The task "${t.name}" is done. Stop its services${t.services.length ? ` (${t.services.map((s) => s.name).join(", ")})` : ""}, check its MRs are merged, then ask me before removing this worktree or deleting any branch.`,
};
