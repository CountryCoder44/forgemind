export function slugify(text: string, maxLength = 40, fallback = "untitled"): string {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.slice(0, maxLength) || fallback;
}

export function timestampForFilename(date: Date): string {
  return date.toISOString().replace(/[:.]/g, "-");
}
