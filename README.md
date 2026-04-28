# Vauntico Credit File Specification

Open specification for the **Vauntico Credit File** — the format used to encode and verify trust assessments for African talent in the global workforce.

This repository provides:

- **JSON Schema** definitions for the Vauntico Credit File format
- **Reference TypeScript verifier** to validate and parse credit files
- **Examples** of valid credit files

## Format Only

This specification describes the **format and structure** of Vauntico credit files. The scoring methodology, weighting, and trust computation are intentionally proprietary and not documented here. This repository is format-only.

## Quick Start

```bash
cd verifier
npm install
npm test                                    # runs the 10-case test suite
npm run verify < ../examples/valid-2026.json
```

## License

MIT © 2026 Tyrone Smith

## Links

- [Schema Documentation](./schema/README.md)
- [Verifier Implementation](./verifier/README.md)
- [Examples](./examples/README.md)
