import { createHash } from 'node:crypto';
import { canonicalize } from './canonical.js';

/** Spec major version this verifier understands. */
const SUPPORTED_MAJOR = 1;

export interface ScoreFactor {
  provider: string;
  contribution_band: 'low' | 'mid' | 'high';
}

export interface CreditFileIssuer {
  name: string;
  public_key_id: string;
}

export interface CreditFile {
  spec_version: string;
  genesis_id: string;
  issued_at: string;
  expires_at: string;
  trust_score: number;
  score_factors: ScoreFactor[];
  issuer: CreditFileIssuer;
  hash_signature: string;
}

export interface VerifyResult {
  valid: boolean;
  reasons: string[];
}

// ── Internal helpers ───────────────────────────────────────────────────────

const RFC3339_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const GENESIS_ID = /^[A-Z]{2}-[A-Z0-9]+-[0-9]+$/;
const HEX64 = /^[0-9a-f]{64}$/;
const PROVIDER_ID = /^[a-z0-9_-]+$/;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function validateSchema(raw: unknown, reasons: string[]): raw is CreditFile {
  if (!isRecord(raw)) {
    reasons.push('Credit file must be a JSON object');
    return false;
  }

  const required = ['spec_version', 'genesis_id', 'issued_at', 'expires_at', 'trust_score', 'score_factors', 'issuer', 'hash_signature'] as const;
  for (const field of required) {
    if (!(field in raw)) reasons.push(`Missing required field: ${field}`);
  }
  if (reasons.length > 0) return false;

  const r = raw as Record<string, unknown>;

  // spec_version
  if (typeof r['spec_version'] !== 'string' || !SEMVER.test(r['spec_version'] as string)) {
    reasons.push('spec_version must be a semantic version string (e.g. "1.0.0")');
  }

  // genesis_id
  if (typeof r['genesis_id'] !== 'string' || !GENESIS_ID.test(r['genesis_id'] as string)) {
    reasons.push('genesis_id format invalid: expected pattern ^[A-Z]{2}-[A-Z0-9]+-[0-9]+$');
  }

  // issued_at
  if (typeof r['issued_at'] !== 'string' || !RFC3339_UTC.test(r['issued_at'] as string)) {
    reasons.push('issued_at must be an RFC 3339 UTC timestamp (e.g. "2026-04-28T06:00:00Z")');
  }

  // expires_at
  if (typeof r['expires_at'] !== 'string' || !RFC3339_UTC.test(r['expires_at'] as string)) {
    reasons.push('expires_at must be an RFC 3339 UTC timestamp (e.g. "2026-07-28T06:00:00Z")');
  }

  // trust_score
  if (
    typeof r['trust_score'] !== 'number' ||
    !Number.isInteger(r['trust_score'] as number) ||
    (r['trust_score'] as number) < 0 ||
    (r['trust_score'] as number) > 1000
  ) {
    reasons.push('trust_score must be an integer in [0, 1000]');
  }

  // score_factors
  if (!Array.isArray(r['score_factors']) || (r['score_factors'] as unknown[]).length < 1) {
    reasons.push('score_factors must be a non-empty array');
  } else {
    (r['score_factors'] as unknown[]).forEach((item, i) => {
      if (!isRecord(item)) {
        reasons.push(`score_factors[${i}] must be an object`);
        return;
      }
      if (typeof item['provider'] !== 'string' || !PROVIDER_ID.test(item['provider'] as string)) {
        reasons.push(`score_factors[${i}].provider must match ^[a-z0-9_-]+$`);
      }
      if (!['low', 'mid', 'high'].includes(item['contribution_band'] as string)) {
        reasons.push(`score_factors[${i}].contribution_band must be "low", "mid", or "high"`);
      }
    });
  }

  // issuer
  if (!isRecord(r['issuer'])) {
    reasons.push('issuer must be an object');
  } else {
    const issuer = r['issuer'] as Record<string, unknown>;
    if (typeof issuer['name'] !== 'string' || (issuer['name'] as string).length === 0) {
      reasons.push('issuer.name must be a non-empty string');
    }
    if (typeof issuer['public_key_id'] !== 'string' || (issuer['public_key_id'] as string).length === 0) {
      reasons.push('issuer.public_key_id must be a non-empty string');
    }
  }

  // hash_signature
  if (typeof r['hash_signature'] !== 'string' || !HEX64.test(r['hash_signature'] as string)) {
    reasons.push('hash_signature must be a 64-character lowercase hex string');
  }

  return reasons.length === 0;
}

function parseMajor(semver: string): number {
  const match = SEMVER.exec(semver);
  if (!match || match[1] === undefined) return NaN;
  return parseInt(match[1], 10);
}

function computeCanonicalHash(file: CreditFile): string {
  const { hash_signature: _sig, ...rest } = file;
  void _sig;
  return createHash('sha256').update(canonicalize(rest), 'utf8').digest('hex');
}

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Verify a Vauntico Credit File.
 *
 * Checks performed (in order):
 *   1. Schema validation — all required fields present, correct types/formats.
 *   2. Spec version major compatibility — must match SUPPORTED_MAJOR.
 *   3. Expiry — expires_at must be after the current UTC time.
 *   4. Hash integrity — canonical SHA-256 must match hash_signature.
 *
 * @param creditFile  The parsed credit file object (from JSON.parse).
 * @param _publicKeyPem  Reserved for future issuer endorsement verification.
 *                       Currently unused; pass undefined or omit.
 * @returns { valid, reasons } — valid is true only when reasons is empty.
 */
export function verify(creditFile: unknown, _publicKeyPem?: string): VerifyResult {
  const reasons: string[] = [];

  if (!validateSchema(creditFile, reasons)) {
    return { valid: false, reasons };
  }

  const file = creditFile as CreditFile;

  // Version major check
  const major = parseMajor(file.spec_version);
  if (isNaN(major) || major !== SUPPORTED_MAJOR) {
    reasons.push(
      `Unsupported spec version: ${file.spec_version} (this verifier supports major version ${SUPPORTED_MAJOR})`
    );
  }

  // Expiry check
  const now = Date.now();
  const expiresMs = Date.parse(file.expires_at);
  if (expiresMs <= now) {
    reasons.push(`File is expired: expires_at ${file.expires_at} is before current time`);
  }

  // Hash integrity
  const recomputed = computeCanonicalHash(file);
  if (recomputed !== file.hash_signature) {
    reasons.push(
      `hash_signature mismatch: expected ${recomputed}, got ${file.hash_signature}`
    );
  }

  return { valid: reasons.length === 0, reasons };
}
