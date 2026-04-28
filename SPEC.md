# Vauntico Credit File — Technical Specification

**Spec Version**: 1.0.0  
**Status**: Draft  
**Last Updated**: 2026-04-28

---

## Overview

A Vauntico Credit File is a JSON document issued by the Vauntico Trust Authority to represent a professional's trust assessment at a point in time. It is designed to be:

- **Portable**: stored by the professional, presented to any relying party.
- **Independently verifiable**: the reference verifier requires only `node:crypto`; no proprietary SDKs.
- **Tamper-evident**: the `hash_signature` field detects any post-issuance field modification.
- **Time-bounded**: files expire and must be re-issued, preventing stale scores from circulating indefinitely.

---

## Document Structure

A credit file is a JSON object with the following top-level fields. All fields are required; no additional properties are allowed.

| Field | Type | Description |
|---|---|---|
| `spec_version` | `string` (semver) | Version of this specification |
| `genesis_id` | `string` | Issuer-assigned professional identifier |
| `issued_at` | `string` (RFC 3339 UTC) | Timestamp of issuance |
| `expires_at` | `string` (RFC 3339 UTC) | Timestamp after which the file is invalid |
| `trust_score` | `integer [0–1000]` | Composite trust score |
| `score_factors` | `array` | Signal sources and their contribution bands |
| `issuer` | `object` | Identity of the issuing authority |
| `hash_signature` | `string` (hex SHA-256) | Integrity digest of the canonical form |

### score_factors items

Each element of `score_factors` is an object:

| Field | Type | Description |
|---|---|---|
| `provider` | `string` | Signal source identifier (e.g. `github`, `supabase`) |
| `contribution_band` | `"low"` \| `"mid"` \| `"high"` | Ordinal contribution to the overall score |

Contribution bands are **ordinal only**. They indicate relative weight but do not map to specific point ranges. The exact weighting algorithm is proprietary.

### issuer object

| Field | Type | Description |
|---|---|---|
| `name` | `string` | Human-readable issuer name |
| `public_key_id` | `string` | Key reference for the `hash_signature` |

---

## Canonical Form

The canonical form is the normalised representation used as input to the SHA-256 digest that produces `hash_signature`.

**Steps to compute canonical form:**

1. **Remove `hash_signature`** from the object before canonicalising.
2. **Sort all object keys lexicographically** (Unicode code point order) at every depth — top-level and nested.
3. **Serialize to UTF-8 JSON with no whitespace**: no spaces, no newlines, no indentation.
4. **Strings must be UTF-8 NFC** — implementations should NFC-normalise string values before serialisation.

**Example** (abbreviated):

Input object (without `hash_signature`):
```json
{
  "trust_score": 712,
  "spec_version": "1.0.0",
  "genesis_id": "ZA-DEMO-001"
}
```

Canonical form (keys sorted):
```
{"genesis_id":"ZA-DEMO-001","spec_version":"1.0.0","trust_score":712}
```

Then:
```
hash_signature = sha256(canonical_form_utf8).hexdigest()
```

The reference implementation is in [`verifier/src/canonical.ts`](./verifier/src/canonical.ts).

---

## Verification Algorithm

A conforming verifier MUST perform these checks in order, collecting all failures before returning:

1. **Schema validation** — all required fields present, types match, patterns match (genesis_id, timestamps, hash_signature hex format), `trust_score` in [0, 1000], `contribution_band` one of the three allowed values.

2. **Spec version major** — parse the major component of `spec_version`. If it differs from the verifier's supported major, reject with `Unsupported spec version`. Minor and patch version differences MUST be accepted (the server is forward-compatible within a major series).

3. **Expiry** — parse `expires_at` as UTC. If the current UTC time is at or after `expires_at`, reject with expiry reason.

4. **Hash integrity** — compute the canonical form of the submitted document (excluding `hash_signature`), compute SHA-256, compare hex output to `hash_signature`. If they differ, reject with mismatch reason.

A file is valid **if and only if** all four checks pass with no reasons accumulated.

---

## Versioning and Deprecation Policy

This specification uses [Semantic Versioning](https://semver.org/).

- **Patch** (1.0.x): documentation clarifications, example updates, no format change.
- **Minor** (1.x.0): new optional fields added; existing verifiers remain compatible.
- **Major** (x.0.0): breaking field renames, type changes, or removal. Verifiers MUST reject files with a different major version.

**Deprecation notice period**: a minimum of **12 months** notice will be given before incrementing the major version. The previous major version will be accepted by production endpoints for the full notice period.

---

## Non-Goals

The following are explicitly **not** specified here and are not open for contribution:

- **Scoring methodology**: how `trust_score` is computed, how providers are weighted, what signals are sampled, or how contribution bands are assigned. This is proprietary.
- **Issuer trust model**: how relying parties should establish trust in the issuing authority beyond key verification. This is an operational concern outside this format spec.
- **Transport security**: TLS, mTLS, certificate pinning. Use standard HTTPS.
- **Issuance flow**: the authenticated flow by which a professional requests a credit file. Not public.
- **Integration internals**: scanner cadence, rate limits, raw provider API responses.
- **Key rotation**: the lifecycle of `public_key_id` values. Managed operationally.

---

## Contact

Schema bug reports and format clarifications: open a GitHub issue.  
Scoring methodology questions: will be closed — see CONTRIBUTING.md.
