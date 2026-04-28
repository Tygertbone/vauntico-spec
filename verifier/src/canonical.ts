/**
 * Canonical JSON serializer for Vauntico Credit Files.
 *
 * Rules (per SPEC.md §Canonical Form):
 *   1. Object keys sorted lexicographically (Unicode code point order) at every depth.
 *   2. No whitespace: no spaces, no newlines, no indentation.
 *   3. Strings are emitted as UTF-8 NFC (JavaScript strings are UCS-2/UTF-16; we
 *      rely on the V8 JSON serializer for correct Unicode escaping, and inputs are
 *      assumed to already be NFC-normalized as required by the spec).
 *   4. The `hash_signature` field is excluded before calling this function — callers
 *      are responsible for stripping it.
 */
export function canonicalize(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!isFinite(value)) throw new Error('canonicalize: non-finite number is not allowed in credit files');
    return String(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalize).join(',') + ']';
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    const pairs = keys.map((k) => JSON.stringify(k) + ':' + canonicalize(obj[k]));
    return '{' + pairs.join(',') + '}';
  }
  throw new Error(`canonicalize: unsupported value type "${typeof value}"`);
}
