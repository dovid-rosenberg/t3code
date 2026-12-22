import type { MrSummary, StartPlan, StartResult, TaskDetail } from "./api";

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
  start: (plan: StartPlan, worktrees: StartResult[]) =>
    [
      `Start work on the Asana task "${plan.brief.name}": ${plan.brief.url ?? ""}`,
      worktrees.length
        ? `Work only in these worktrees:\n${worktrees.map((w) => `- ${w.label}: ${w.path}`).join("\n")}\nRun \`npm install\` in one before you run or test it if it has no node_modules.`
        : null,
      "This thread is already linked to the task; `taskhub task` shows its state.",
      plan.brief.notes ? `The task's description:\n\n${plan.brief.notes}` : null,
    ]
      .filter(Boolean)
      .join("\n\n"),
  startUnlinked: (name: string, url: string) =>
    `Start work on the Asana task "${name}": ${url}\n\nFirst run \`taskhub link ${url}\` so this thread is linked to the task, then read it with \`taskhub task\`.`,
};
