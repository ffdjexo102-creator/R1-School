# Digital Signature & Public Key Trust Specification (Phase 1)

**Implementation:** `src/lib/presentations/v4/signing.ts`, `src/lib/presentations/v4/canonical-json.ts`

## 1. Signing Pipeline (6 Mandatory Controls)
1. **Per-File SHA-256 Digests:** Every payload file in the `.r1pt` archive (excluding `manifest.json` and `META-INF/signature.json`) has its raw byte length and lowercase SHA-256 hex digest recorded in `manifest.files`.
2. **Canonical Manifest Encoding:** `buildCanonicalR1ptManifest()` sorts `files[]` lexicographically by `path` and encodes `manifest` via `canonicalizeJsonBytes()` (recursively sorted UTF-16 object keys, zero insignificant whitespace, `-0 -> 0`, rejecting `NaN`/`Infinity`/cycles).
3. **Domain-Separated Ed25519 Signing:** The private signing key signs `UTF8("R1PT-MANIFEST-SIG-V1\n") || canonicalManifestBytes` using Ed25519 (`node:crypto`). Domain separation guarantees signatures from other protocols cannot cross-verify as `.r1pt` manifests.
4. **Detached Signature Storage:** The signature is stored separately in `META-INF/signature.json`, outside `manifest.files`.
5. **Pre-Extraction / Pre-Execution Verification:** `verifyR1ptPackageBuffer()` verifies `META-INF/signature.json` and all file hashes before any scene executes or assets hydrate into UI renderers.
6. **Application-Controlled Trust Store:** Public keys are resolved exclusively by `keyId` against an application-controlled `R1ptTrustStore` (`official-r1`, `institution`, or `user-pinned`).

## 2. Detached Signature Envelope (`META-INF/signature.json`)
```json
{
  "signatureVersion": "1.0.0",
  "algorithm": "Ed25519",
  "keyId": "r1-official-2026",
  "signedAt": "2026-12-06T12:01:00.000Z",
  "manifestSha256": "<64-char lowercase SHA-256 hex>",
  "signature": "<base64url encoded 64-byte Ed25519 signature>"
}
```

## 3. Anti-Spoofing Key Trust Rule
`R1ptSignatureEnvelopeSchema` is `.strict()` and `verifyManifestSignature()` explicitly inspects raw JSON for embedded key fields (`publicKey`, `publicKeyPem`, `pubKey`, `jwk`, `certificate`, `cert`, `x5c`).

**Any package supplying a public key or certificate is rejected immediately with `embedded_public_key_forbidden`.** A signature is trusted ONLY when `keyId` exists in the host application's trust store, carries `status: 'active'`, satisfies optional `[notBefore, notAfter]` validity timestamps, matches `manifestSha256`, and validates mathematically against the trusted public key.

## 4. Key Lifecycle & Revocation States
| Key Status / Condition | Result Code | Handling |
|---|---|---|
| Active & within `[notBefore, notAfter]` | `verified-trusted` | Package enters trusted verification flow |
| Unknown `keyId` | `untrusted_key` | Reject package |
| `status === 'revoked'` | `revoked_key` | Reject package immediately (override key compromise) |
| `status === 'expired'` or `now > notAfter` | `expired_key` | Reject package |
| `now < notBefore` | `not_yet_valid_key` | Reject package |
| Local user export (`allowUnsignedLocal: true`, no `signature.json`) | `unsigned-local` | Explicitly distinct from verified packages; subject to stricter sandbox/UI disclosure |
