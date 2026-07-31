import { promises as fs } from "node:fs";
import path from "node:path";
import { slugify, timestampForFilename } from "../slug.js";

/** Auto-saves every generated plan under the app data directory, so past plans stay retrievable. */
export async function savePlanMarkdown(appDataDir: string, task: string, markdown: string): Promise<string> {
  const plansDir = path.join(appDataDir, "plans");
  await fs.mkdir(plansDir, { recursive: true });
  const fileName = `plan-${timestampForFilename(new Date())}-${slugify(task, 40, "plan")}.md`;
  const filePath = path.join(plansDir, fileName);
  await fs.writeFile(filePath, markdown, "utf8");
  return filePath;
}
