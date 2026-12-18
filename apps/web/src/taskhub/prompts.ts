import type { Discussion, Job, MrDetail, TaskDetail } from "./api";

const quote = (s: string) =>
  s
    .trim()
    .split("\n")
    .map((l) => `> ${l}`)
    .join("\n");
const where = (d: Discussion) =>
  d.filePath ? ` on ${d.filePath}${d.line ? `:${d.line}` : ""}` : "";

export const prompts = {
  fixComment: (mr: MrDetail, d: Discussion) =>
    `Address ${d.author}'s review comment on ${mr.ref}${where(d)} (${d.url}):\n\n${quote(d.body)}\n\nMake the change and tell me what you did. Don't reply on GitLab.`,
  draftReply: (mr: MrDetail, d: Discussion) =>
    `Draft a reply to ${d.author}'s comment on ${mr.ref}${where(d)} (${d.url}):\n\n${quote(d.body)}\n\nShow me the draft. Don't post it.`,
  fixJob: (mr: MrDetail, j: Job) =>
    `The \`${j.name}\` job failed on ${mr.ref} (${j.url}).${j.failureSummary ? `\n\n\`\`\`\n${j.failureSummary}\n\`\`\`` : ""}\n\nMore with \`taskhub job-log ${mr.iid} ${j.id}\` or \`glab ci trace ${j.id}\`. Find the cause and fix it.`,
  rebase: (mr: MrDetail) =>
    `${mr.ref} (${mr.sourceBranch}) is ${mr.behind ?? "some"} commits behind ${mr.targetBranch}. Rebase it on origin/${mr.targetBranch}, resolve any conflicts, run the tests, and ask me before force-pushing.`,
  qaHandoff: (t: TaskDetail) =>
    `This task just moved to Test. Draft the QA handoff comment for the Asana task "${t.name}": what changed, how to test it, and anything risky, based on ${t.mrs
      .filter((m) => m.state !== "closed")
      .map((m) => m.ref)
      .join(", ")}. Show me the draft; after I approve it, post it with \`taskhub comment\`.`,
  cleanup: (t: TaskDetail) =>
    `The task "${t.name}" is done. Stop its services${t.services.length ? ` (${t.services.map((s) => s.name).join(", ")})` : ""}, check its MRs are merged, then ask me before removing this worktree or deleting any branch.`,
};
