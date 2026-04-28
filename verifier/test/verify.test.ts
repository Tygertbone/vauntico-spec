import { test, describe } from 'node:test';
import * as assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { verify } from '../src/index.js';
import { canonicalize } from '../src/canonical.js';

// ── Test fixture builder ───────────────────────────────────────────────────

interface PartialCreditFile {
  spec_version?: string;
  genesis_id?: string;
  issued_at?: string;
  expires_at?: string;
  trust_score?: number;
  score_factors?: Array<{ provider: string; contribution_band: string }>;
  issuer?: { name: string; public_key_id: string };
  hash_signature?: string;
  [key: string]: unknown;
}

function futureDate(daysFromNow: number): string {
  const d = new Date(Date.now() + daysFromNow * 86400_000);
  return d.toISOString().replace(/\.\d+Z$/, 'Z');
}

function pastDate(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86400_000);
  return d.toISOString().replace(/\.\d+Z$/, 'Z');
}

function computeHash(fileWithoutSig: Record<string, unknown>): string {
  return createHash('sha256').update(canonicalize(fileWithoutSig), 'utf8').digest('hex');
}

/** Build a valid credit file, computing a correct hash_signature. */
function buildValid(overrides: PartialCreditFile = {}): Record<string, unknown> {
  const base: Omit<PartialCreditFile, 'hash_signature'> = {
    spec_version: overrides.spec_version ?? '1.0.0',
    genesis_id: overrides.genesis_id ?? 'ZA-DEMO-001',
    issued_at: overrides.issued_at ?? '2026-04-28T06:00:00Z',
    expires_at: overrides.expires_at ?? futureDate(90),
    trust_score: overrides.trust_score ?? 712,
    score_factors: overrides.score_factors ?? [
      { provider: 'github', contribution_band: 'high' },
      { provider: 'supabase', contribution_band: 'mid' },
      { provider: 'vercel', contribution_band: 'mid' },
    ],
    issuer: overrides.issuer ?? {
      name: 'Vauntico Trust Authority',
      public_key_id: 'vauntico-trust-key-2026-01',
    },
  };

  // Strip hash_signature from overrides so callers can't accidentally include it
  const { hash_signature: _ignored, ...rest } = overrides;
  void _ignored;

  const merged = { ...base, ...rest } as Record<string, unknown>;
  return { ...merged, hash_signature: computeHash(merged) };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe('verify()', () => {
  test('1 — valid credit file returns { valid: true, reasons: [] }', () => {
    const file = buildValid();
    const result = verify(file);
    assert.equal(result.valid, true, `Expected valid but got reasons: ${result.reasons.join('; ')}`);
    assert.deepEqual(result.reasons, []);
  });

  test('2 — tampered trust_score produces hash_signature mismatch', () => {
    const file = buildValid();
    // Alter the score after the signature was computed
    const tampered = { ...file, trust_score: 999 };
    const result = verify(tampered);
    assert.equal(result.valid, false);
    assert.ok(
      result.reasons.some((r) => r.includes('hash_signature mismatch')),
      `Expected mismatch reason, got: ${result.reasons.join('; ')}`
    );
  });

  test('3 — tampered score_factor contribution_band produces hash_signature mismatch', () => {
    const file = buildValid();
    const tamperedFactors = [
      { provider: 'github', contribution_band: 'low' },   // was 'high'
      { provider: 'supabase', contribution_band: 'mid' },
      { provider: 'vercel', contribution_band: 'mid' },
    ];
    const tampered = { ...file, score_factors: tamperedFactors };
    const result = verify(tampered);
    assert.equal(result.valid, false);
    assert.ok(result.reasons.some((r) => r.includes('hash_signature mismatch')));
  });

  test('4 — expired file (expires_at in the past) returns expiry reason', () => {
    const file = buildValid({ expires_at: pastDate(1) });
    const result = verify(file);
    assert.equal(result.valid, false);
    assert.ok(
      result.reasons.some((r) => r.includes('expired')),
      `Expected expiry reason, got: ${result.reasons.join('; ')}`
    );
  });

  test('5 — malformed schema (missing required field) returns schema reason', () => {
    const file = buildValid();
    // Remove genesis_id
    const { genesis_id: _removed, ...incomplete } = file as Record<string, unknown>;
    void _removed;
    const result = verify(incomplete);
    assert.equal(result.valid, false);
    assert.ok(
      result.reasons.some((r) => r.includes('genesis_id')),
      `Expected genesis_id reason, got: ${result.reasons.join('; ')}`
    );
  });

  test('6 — spec_version major mismatch (v2.x.x) returns version reason', () => {
    const file = buildValid({ spec_version: '2.0.0' });
    const result = verify(file);
    assert.equal(result.valid, false);
    assert.ok(
      result.reasons.some((r) => r.includes('Unsupported spec version')),
      `Expected version reason, got: ${result.reasons.join('; ')}`
    );
  });

  test('7 — invalid genesis_id pattern returns schema reason', () => {
    const file = buildValid({ genesis_id: 'za-demo-001' } as PartialCreditFile);
    // Hash won't match either, but schema error should surface first
    const result = verify(file);
    assert.equal(result.valid, false);
    assert.ok(
      result.reasons.some((r) => r.includes('genesis_id format invalid')),
      `Expected genesis_id format reason, got: ${result.reasons.join('; ')}`
    );
  });

  test('8 — trust_score out of range returns schema reason', () => {
    const file = buildValid({ trust_score: 1001 });
    const result = verify(file);
    assert.equal(result.valid, false);
    assert.ok(
      result.reasons.some((r) => r.includes('trust_score')),
      `Expected trust_score reason, got: ${result.reasons.join('; ')}`
    );
  });

  test('9 — invalid contribution_band returns schema reason', () => {
    const file = buildValid({
      score_factors: [{ provider: 'github', contribution_band: 'extreme' }],
    });
    const result = verify(file);
    assert.equal(result.valid, false);
    assert.ok(
      result.reasons.some((r) => r.includes('contribution_band')),
      `Expected contribution_band reason, got: ${result.reasons.join('; ')}`
    );
  });

  test('10 — non-object input returns schema reason', () => {
    const result = verify('not-an-object');
    assert.equal(result.valid, false);
    assert.ok(result.reasons.some((r) => r.includes('JSON object')));
  });
});
