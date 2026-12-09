# Remote account staging (not production)

The isolated Worker entry is `account-sync/staging/remote-staging-worker.mjs`.
It uses real Supabase Auth verification, not the local synthetic bearer verifier.
The current Vercel login site remains auth-only until a separately provisioned
Cloudflare Worker and database have been configured and checked.

## Provisioning prerequisites

- Create a **new**, disposable D1 database named `yojohan-account-staging`.
  Never use an existing legacy or production database ID.
- Create a separate Worker named `yojohan-account-staging`. Its only database
  binding must be `ACCOUNT_RECORD_FIXTURE_DB` pointing to the new database.
  No legacy database, media credentials, export routes or custom production domain.
- Apply staging SQL migrations 0001 through 0005 to the new database only.
  Generate a unique UUID for this instance and insert the single identity row
  with purpose `disposable-account-fixture` in account_staging_identity.
  Set the same UUID as ACCOUNT_FIXTURE_INSTANCE_ID.
- Enroll only the intended test account in account_users and in the verified
  subject allowlist. Do not import actual records during the first smoke test.

## Required configuration

| Variable | Value |
| --- | --- |
| ACCOUNT_ENV | staging |
| ACCOUNT_STAGING_ORIGIN | https://yojohan-auth-staging.vercel.app |
| ACCOUNT_WORKER_ORIGIN | exact HTTPS origin of the separate staging Worker |
| ACCOUNT_FIXTURE_INSTANCE_ID | unique UUID matching the new database marker |
| SUPABASE_URL | existing authorized Auth project HTTPS URL |
| SUPABASE_PUBLISHABLE_KEY | project's publishable key |
| ACCOUNT_ALLOWED_SUBJECTS | authorized test subject(s), configured privately |
| ACCOUNT_REMOTE_FIXTURE_ENABLED | false initially |
| ACCOUNT_AUTH_ENABLED | false initially |
| ACCOUNT_KEY_FIXTURES_ENABLED | false initially |
| ACCOUNT_RECORD_FIXTURES_ENABLED | false initially |

Do not set LOCAL_D1_TEST_ONLY. Do not deploy local-d1-test-worker.mjs.
Keep account IDs and environment values out of commits.

## Activation gates

1. Verify the actual Worker deployment and database ID in Cloudflare.
2. Verify the marker, schema and absence of legacy bindings; initially all routes
   must fail closed.
3. Enable only the remote fixture and authentication flags. Probe missing and
   invalid bearer, incorrect origin, nonexistent path, then verified Google login.
4. Enable key and record fixtures only on the disposable database, with synthetic
   data and a separate test recovery code. Check second-device recovery, history,
   deletion/restoration, conflicts and owner isolation.
5. The current clients still use the same-origin Vercel endpoint. Integrate an
   explicitly configured staging API origin or proxy before attempting a browser
   end-to-end test. No production frontend wiring is authorized by this document.
6. Keep legacy writes and migration disabled until a complete real backup,
   source reconciliation, test restore and rollback are independently verified.

The database marker is a misconfiguration guard, not a replacement for checking
the actual cloud database ID and deployment bindings. Remote provisioning is
not performed by this repository change. No credentials or real records are needed
for the existing local D1 test.
