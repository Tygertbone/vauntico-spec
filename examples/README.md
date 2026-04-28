# Examples

Sample Vauntico Credit Files for testing and integration reference.

| File | Status | Description |
|---|---|---|
| `valid-2026.json` | ✅ Valid | Well-formed file with correct `hash_signature`, valid until 2026-07-28 |
| `invalid-tampered.json` | ❌ Invalid | `trust_score` altered post-signing; `hash_signature` is stale — verifiers reject with mismatch |
| `invalid-expired.json` | ❌ Invalid | `expires_at` is 2026-01-01; valid hash but past expiry |

## Notes

- All example `genesis_id` values use the `ZA-DEMO-*` prefix, which is reserved for testing and never issued to real professionals.
- `_comment` fields in invalid examples are not part of the schema and would cause a real verifier to reject the file on `additionalProperties: false`. They are included here for human explanation only. Real credit files must not include `_comment`.
- `hash_signature` values in these examples are real SHA-256 digests of their respective canonical forms. You can verify them with the reference verifier:

```bash
cd ../verifier
npm install && npm run build
node -e "
import('./dist/src/index.js').then(({ verify }) => {
  const file = JSON.parse(require('fs').readFileSync('../examples/valid-2026.json', 'utf8'));
  console.log(verify(file));
});
"
```
