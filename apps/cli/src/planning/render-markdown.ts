import type { AnnotatedTaskPlan } from "./annotate-plan.js";

export interface PlanRenderMeta {
  task: string;
  repoPath: string;
  model: string;
  generatedAt: string;
}

export function renderPlanAsMarkdown(plan: AnnotatedTaskPlan, meta: PlanRenderMeta): string {
  const lines: string[] = [];

  lines.push("# Task Plan", "");
  lines.push(`**Task**: ${meta.task}`);
  lines.push(`**Repository**: ${meta.repoPath}`);
  lines.push(`**Model**: ${meta.model}`);
  lines.push(`**Generated**: ${meta.generatedAt}`);
  lines.push(`**Requires approval**: ${plan.requiresApproval ? "Yes" : "No"}`, "");

  lines.push("## Summary", "", plan.summary, "");

  lines.push("## Assumptions", "");
  lines.push(...(plan.assumptions.length > 0 ? plan.assumptions.map((a) => `- ${a}`) : ["- (none stated)"]), "");

  lines.push("## Relevant Files", "");
  if (plan.relevantFiles.length === 0) {
    lines.push("- (none listed)");
  } else {
    for (const file of plan.relevantFiles) {
      const flag = file.exists ? "" : " (not found in repository - new file?)";
      lines.push(`- \`${file.path}\`${flag} — ${file.reason}`);
    }
  }
  lines.push("");

  lines.push("## Steps", "");
  plan.steps.forEach((step, index) => {
    lines.push(`### ${index + 1}. ${step.description} (\`${step.id}\`)`, "");
    const filesText =
      step.files.length > 0
        ? step.files.map((f) => `\`${f.path}\`${f.exists ? "" : " (new)"}`).join(", ")
        : "(none listed)";
    lines.push(`**Files**: ${filesText}`, "");
    lines.push("**Verification**:");
    lines.push(...(step.verification.length > 0 ? step.verification.map((v) => `- ${v}`) : ["- (none listed)"]), "");
  });

  lines.push("## Risks", "");
  lines.push(...(plan.risks.length > 0 ? plan.risks.map((r) => `- ${r}`) : ["- (none stated)"]), "");

  return lines.join("\n");
}
