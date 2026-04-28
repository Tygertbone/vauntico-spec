# /api/signal — Contract Reference

## Purpose

The `/api/signal` endpoint accepts a Vauntico Credit File and emits a canonical signal receipt. Third-party relying parties (employers, platforms) call this endpoint to verify a candidate's credit file is authentic, unexpired, and schema-valid without receiving any proprietary scoring detail.

---

## Authentication

All requests must carry a bearer token issued by Vauntico to the relying party:

```
Authorization: Bearer <relying-party-token>
```

Tokens are scoped to a single `public_key_id`. Requests signed with a key that does not match the token's scope receive `401`.

---

## Idempotency

The idempotency key for a signal submission is the tuple `(genesis_id, issued_at)`. Submitting the same `(genesis_id, issued_at)` pair more than once within the file's validity window returns the original receipt; it does not recompute. This is safe to retry.

---

## Request

```
POST /api/signal
Content-Type: application/json
Authorization: Bearer <token>
```

### Body

The request body MUST be a valid Vauntico Credit File conforming to `credit-file.schema.json`.

```jsonc
{
  "spec_version": "1.0.0",
  "genesis_id": "ZA-DEMO-001",
  "issued_at": "2026-04-28T06:00:00Z",
  "expires_at": "2026-07-28T06:00:00Z",
  "trust_score": 712,
  "score_factors": [
    { "provider": "github", "contribution_band": "high" },
    { "provider": "supabase", "contribution_band": "mid" },
    { "provider": "vercel", "contribution_band": "mid" }
  ],
  "issuer": {
    "name": "Vauntico Trust Authority",
    "public_key_id": "vauntico-trust-key-2026-01"
  },
  "hash_signature": "<64-char hex SHA-256>"
}
```

### Versioning Rule

The server MUST reject any request whose `spec_version` major component differs from the current supported major version. Minor and patch version differences are accepted (the server is forward-compatible within a major series).

**Example**: server supports `1.x.x`. Submitting `spec_version: "2.0.0"` returns `422 Unsupported spec version`.

---

## Responses

### 200 OK — Signal accepted

The file passed all checks. Returns a **signal receipt** for the relying party's records.

```json
{
  "receipt_id": "rcpt_01J9KZ...",
  "genesis_id": "ZA-DEMO-001",
  "issued_at": "2026-04-28T06:00:00Z",
  "expires_at": "2026-07-28T06:00:00Z",
  "verified_at": "2026-04-28T09:15:33Z",
  "hash_signature": "<echoed back>",
  "result": "valid"
}
```

| Field | Description |
|---|---|
| `receipt_id` | Opaque receipt identifier for this specific verification event |
| `genesis_id` | Echoed from the submitted file |
| `issued_at` | Echoed from the submitted file |
| `expires_at` | Echoed from the submitted file |
| `verified_at` | Server timestamp of verification (UTC) |
| `hash_signature` | Echoed from the submitted file |
| `result` | Always `"valid"` on 200 |

---

### 400 Bad Request — Malformed JSON

The body is not parseable as JSON.

```json
{ "error": "bad_request", "message": "Request body is not valid JSON." }
```

---

### 401 Unauthorized — Invalid or missing bearer token

```json
{ "error": "unauthorized", "message": "Bearer token is missing or invalid." }
```

---

### 422 Unprocessable Entity — Schema or verification failure

The JSON is parseable but the credit file is invalid. The response includes a list of failure reasons.

```json
{
  "error": "unprocessable",
  "message": "Credit file verification failed.",
  "reasons": [
    "hash_signature mismatch: recomputed digest does not match",
    "File is expired: expires_at 2025-01-01T00:00:00Z is before current time"
  ]
}
```

Common `reasons` values:

| Reason | Cause |
|---|---|
| `hash_signature mismatch` | Canonical SHA-256 recomputed from body does not match `hash_signature` |
| `File is expired` | `expires_at` is before the server's current UTC time |
| `Unsupported spec version` | `spec_version` major differs from server's supported major |
| `Missing required field: <field>` | A required top-level field is absent |
| `Invalid field type: <field>` | Field value does not match expected type |
| `trust_score out of range` | Value is outside `[0, 1000]` |
| `Invalid contribution_band` | Band value not one of `low`, `mid`, `high` |
| `genesis_id format invalid` | Does not match `^[A-Z]{2}-[A-Z0-9]+-[0-9]+$` |

---

### 429 Too Many Requests — Rate limit exceeded

```json
{
  "error": "rate_limited",
  "message": "Rate limit exceeded. See Retry-After header.",
  "retry_after_seconds": 60
}
```

Response includes `Retry-After: 60` header. Rate limits are per relying-party token and are not publicly specified.

---

## Non-Goals

This endpoint does **not**:

- Return scoring methodology or per-signal weights
- Accept requests to re-score a professional
- Issue new credit files (issuance is a separate, authenticated flow)
- Expose raw scanner output or integration metadata
