import type { PatchValidationResult } from "./validate-patch.js";

const STATUS_LABELS: Record<Exclude<PatchValidationResult["status"], "valid">, string> = {
  stale: "REJECTED (stale)",
  ambiguous: "REJECTED (ambiguous)",
  "not-found": "REJECTED (file not found)",
  ignored: "REJECTED (ignored file)"
};

export function renderPatchResultForConsole(result: PatchValidationResult, index: number): string {
  const lines: string[] = [];
  const header = `Patch ${index + 1}: ${result.patch.path} [${result.patch.confidence} confidence]`;
  lines.push(header);
  lines.push(`  ${result.patch.explanation}`);

  if (result.status !== "valid") {
    lines.push(`  ${STATUS_LABELS[result.status]}: ${result.reason}`);
    return lines.join("\n");
  }

  lines.push("");
  lines.push(result.diff ?? "");
  return lines.join("\n");
}

export function renderProposalSummaryForConsole(summary: string, results: PatchValidationResult[]): string {
  const validCount = results.filter((r) => r.status === "valid").length;
  const lines = [
    `Summary: ${summary}`,
    "",
    `${results.length} patch(es) proposed, ${validCount} valid, ${results.length - validCount} rejected.`,
    ""
  ];
  results.forEach((result, index) => {
    lines.push(renderPatchResultForConsole(result, index));
    lines.push("");
  });
  return lines.join("\n");
}
