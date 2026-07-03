/**
 * Fast, dependency-free content hash (djb2 variant).
 * Used to dedupe tweets and key the analysis cache. Not cryptographic.
 */
export function contentHash(input: string): string {
  let h = 5381;
  for (let i = 0; i < input.length; i++) {
    h = ((h << 5) + h + input.charCodeAt(i)) >>> 0;
  }
  return `${h.toString(36)}-${input.length.toString(36)}`;
}

export function randomId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
