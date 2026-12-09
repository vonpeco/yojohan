# yojohan 2.0 — Accounts & Cloud Sync

## Release gates (no production changes in this phase)

The existing AES-GCM workspace, public publication, and all independent stores remain untouched. The new SQL schema is intentionally outside the production migration directory. Do not apply it to the current database.

### Authentication
- Use Supabase Auth Google OAuth with PKCE. Initially allow only explicitly approved identity subjects; no public account creation. Configure provider and redirect URLs manually using the owner's account.
- Verify access tokens in the Worker against the configured project's JWKS with a maintained JWT library; pin issuer, audience, algorithm, expiry and subject. Never trust a user ID supplied by the browser. Reject unapproved subjects before data access.
- Do not put service-role credentials in GitHub Pages. Separate staging and production projects or explicitly scoped test configuration.
- The legacy sync code remains necessary for one-time migration only. Do not transmit the AES key to the server or store it in the new account database.
- New account storage is server-readable unless a separate encryption/key recovery design is approved. Account login is not equivalent to end-to-end encryption. Before migration, obtain explicit approval of this change or implement a reviewed account-based key recovery design.

### Data and synchronization
- One canonical record per authenticated user, collection and ID. Mutations use an expected revision in the SQL WHERE clause and report conflicts instead of overwriting. New rows use INSERT, not REPLACE or blind UPSERT.
- Never interpret an empty client list, omitted field, cache failure or old version as a deletion. No workspace-wide replace endpoint.
- Delete explicitly per record using a tombstone; restore by creating a new revision. History stays in the new database. Retention/purge and independent daily backups require later operational implementation.
- Public Feed is a sanitized projection of canonical published posts, not a full snapshot replace. Preserve IDs, timestamps, likes/comments associations, media and publication visibility. Public reads never expose drafts, private posts or raw account records.
- Keep local IndexedDB outbox with per-operation idempotency keys, conflict UI, bounded retries and offline cache. No automatic polling loop. Enforce ownership in every query; schema alone does not provide authorization.

### Migration procedure
1. Inventory local workspace, encrypted D1 workspace, public Feed snapshot, separate Stacks/Planner storage, Cloudinary references, Ask Peco, likes/comments and settings. Identify real data sources and omissions, including cached MAL data (read-only).
2. Freeze destructive actions during migration; export and verify independent backups. Use D1 Time Travel as additional recovery, not the only backup.
3. Authenticate account, prove ownership of legacy workspace using existing HMAC protocol; decrypt locally. Prepare a deterministic manifest of IDs and canonical hashes. Explicitly review differences between local and remote; never choose newest solely by timestamp.
4. Import in resumable bounded batches, preserving IDs and dates. Never replace existing records. Conflicting IDs require review. Verify hashes and counts per collection, including public posts and media; verify absence of unintended deletions.
5. Test two devices, blank cache, expired sessions, account isolation, retries, concurrent edits, history restore and public/private visibility. Test against isolated staging with synthetic fixtures.
6. Only after verification and owner approval switch reads and writes to account storage. Keep old data and backup available read-only. Do not silently fall back to legacy writes. Rollback must preserve any new writes.
7. Only after successful migration and recovery drill consider retiring the old sync-code UI.

## Current scope
This first PR only implements an isolated schema and regression tests. It does not implement login, account endpoints, migration execution, daily backup scheduling or deployment. Supabase project configuration and a dedicated staging D1 database are required before the next integration phase.

## Staging authentication gate
The isolated `account-sync/staging/auth-worker.mjs` implements GET /api/session and checks bearer tokens directly with the pinned Supabase project's Auth server (/auth/v1/user), then enforces an explicit subject allowlist. This replaces the proposed local JWKS verification for the initial staging prototype; evaluate latency and CPU before choosing production validation. No auth tokens are persisted or logged by this module. No database access is implemented here. See https://supabase.com/docs/reference/javascript/auth-getuser and https://supabase.com/docs/guides/auth/jwts.

Required staging-only variables: ACCOUNT_ENV=staging, ACCOUNT_AUTH_ENABLED=true, ACCOUNT_STAGING_ORIGIN (exact isolated pages.dev host), SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, ACCOUNT_ALLOWED_SUBJECTS (approved Supabase user UUIDs). Disable public registration before live testing after provisioning the approved account; the allowlist is independent of provider signup. Do not use a service-role key. Google OAuth browser PKCE flow and actual hosted configuration remain pending. Tests use synthetic auth responses, not a live provider.

## Experimental encrypted records and trusted devices

Google sign-in and server-side subject allowlisting have been demonstrated in the isolated Vercel auth preview. This does not grant access to legacy records.

The staging record repository implements explicit revision checks, tombstones and restore-to-new-revision. The client crypto prototype generates a random AES-256-GCM account key and a separate random 256-bit recovery code. An HKDF-derived wrapping key encrypts the account key; only the wrapped key would be stored in the cloud. Record ciphertext is authenticated against immutable owner, collection and record ID, allowing historical restoration. Server-managed revision and deletion metadata are not cryptographically authenticated by this prototype. No silent plaintext fallback.

An optional browser-only IndexedDB store can retain a nonextractable CryptoKey after explicit device consent. It is scoped to the verified owner and fingerprint of the current wrapped key. It refuses replacement and mismatches; a new browser must recover the key separately. Local forgetting removes the stored key but cannot revoke a copied key or guarantee erasure of browser backups or in-memory references. Nonextractable keys are not protection against malicious same-origin scripts. Logout must clear in-memory access; the application must reverify the owner on every unlock. Browser clearing, device loss and storage eviction require the recovery code. Loss of all authorized devices and recovery code can make encrypted data unrecoverable. Remote device revocation, key rotation, key envelope server storage, explicit recovery-code confirmation, CSP review and app integration remain unresolved.

The recovery-code approach is a proposal, not a production decision or a migration authorization. Provide the owner a choice and demonstrate recovery in a second browser before any real import. The legacy workspace key must never be uploaded or overwritten.
