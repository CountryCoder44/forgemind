import { getRepositoryMap } from "../repository/repository-map.js";
import type { RepositoryHandle } from "../repository/types.js";
import type { TaskPlan } from "./task-plan-schema.js";

export interface AnnotatedFileRef {
  path: string;
  exists: boolean;
}

export interface AnnotatedTaskPlan extends Omit<TaskPlan, "relevantFiles" | "steps"> {
  relevantFiles: (TaskPlan["relevantFiles"][number] & { exists: boolean })[];
  steps: (Omit<TaskPlan["steps"][number], "files"> & { files: AnnotatedFileRef[] })[];
}

function normalizePath(relativePath: string): string {
  return relativePath.replace(/^\.\//, "").split("\\").join("/");
}

/**
 * Cross-checks every file path the model mentioned against what's actually in the repository, so
 * the CLI/Markdown output can distinguish "existing file" from "new file the model is proposing" -
 * a plan referencing a not-yet-created file is expected and fine, but it should be visibly labeled
 * rather than silently presented as if the file already exists (a hallucination-safety measure).
 */
export async function annotatePlanFileExistence(handle: RepositoryHandle, plan: TaskPlan): Promise<AnnotatedTaskPlan> {
  const map = await getRepositoryMap(handle, { maxEntries: 50_000 });
  const existingPaths = new Set(map.entries.filter((e) => e.type === "file").map((e) => e.relativePath));

  return {
    ...plan,
    relevantFiles: plan.relevantFiles.map((file) => ({
      ...file,
      exists: existingPaths.has(normalizePath(file.path))
    })),
    steps: plan.steps.map((step) => ({
      ...step,
      files: step.files.map((path) => ({ path, exists: existingPaths.has(normalizePath(path)) }))
    }))
  };
}
