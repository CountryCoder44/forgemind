import type { AnnotatedTaskPlan } from "./annotate-plan.js";

export function renderPlanForConsole(plan: AnnotatedTaskPlan): string {
  const lines: string[] = [];

  lines.push(`Summary: ${plan.summary}`, "");

  lines.push("Assumptions:");
  lines.push(...(plan.assumptions.length > 0 ? plan.assumptions.map((a) => `  - ${a}`) : ["  (none stated)"]), "");

  lines.push("Relevant files:");
  if (plan.relevantFiles.length === 0) {
    lines.push("  (none listed)");
  } else {
    for (const file of plan.relevantFiles) {
      const flag = file.exists ? "" : " (not found - new file?)";
      lines.push(`  - ${file.path}${flag} — ${file.reason}`);
    }
  }
  lines.push("");

  lines.push("Steps:");
  plan.steps.forEach((step, index) => {
    lines.push(`  ${index + 1}. [${step.id}] ${step.description}`);
    const filesText =
      step.files.length > 0 ? step.files.map((f) => `${f.path}${f.exists ? "" : " (new)"}`).join(", ") : "(none)";
    lines.push(`     Files: ${filesText}`);
    const verificationText = step.verification.length > 0 ? step.verification.join("; ") : "(none)";
    lines.push(`     Verification: ${verificationText}`);
  });
  lines.push("");

  lines.push("Risks:");
  lines.push(...(plan.risks.length > 0 ? plan.risks.map((r) => `  - ${r}`) : ["  (none stated)"]), "");

  lines.push(`Requires approval: ${plan.requiresApproval ? "yes" : "no"}`);

  return lines.join("\n");
}
