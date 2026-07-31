const SNIFF_BYTES = 8000;

/** Cheap binary sniff: a NUL byte in the first few KB is a strong signal the file isn't text. */
export function looksBinary(buffer: Buffer): boolean {
  const sampleLength = Math.min(buffer.length, SNIFF_BYTES);
  for (let i = 0; i < sampleLength; i += 1) {
    if (buffer[i] === 0) return true;
  }
  return false;
}
