/**
 * Best-effort cleanup of a model's response before JSON.parse: local models frequently wrap JSON
 * in markdown code fences or add a preamble/sentence despite being told not to. This does not
 * change what counts as *valid* - callers still Zod-validate the parsed result - it just improves
 * the odds a well-formed-but-decorated response is recognized instead of rejected outright.
 */
export function extractJsonObject(text: string): string {
  const trimmed = text.trim();

  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }

  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }

  return trimmed;
}
