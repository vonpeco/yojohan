# Account publication bridge

The production Worker source contains a new opt-in POST /api/account-publication route. It remains disabled unless the three server-side configuration values below are present. Do not put them in client code or ask the owner to share credentials in chat.

- ACCOUNT_PUBLIC_BRIDGE_ENABLED: true (only after review and testing)
- ACCOUNT_PUBLIC_OWNER: exact verified Google/Supabase user UUID from the dedicated account destination
- ACCOUNT_PUBLIC_WORKSPACE: exact 32-hex legacy workspace ID verified as owning the existing vonpeco-challenges publication

The existing AWC_DB and Cloudinary bindings must remain unchanged. Do not point the account destination at AWC_DB. Do not copy, replace, import or delete database records to enable this bridge. Existing public GET, legacy HMAC routes and media limits are preserved. The endpoint accepts a bearer token and confirms it through the existing account destination /api/session endpoint, including the owner, destination identity and edit capability. It then verifies the legacy publication ownership. No browser-supplied slug or workspace ID is accepted.

## Rollout

1. Pass unit and browser checks. Verify the live Worker source and deployment configuration; the repository source alone is not proof of the deployed version.
2. Back up the current Worker version and verify the ownership mapping in the existing database without changing it.
3. Deploy with the new route disabled. Check existing publication and media reads; then enable only for the verified owner.
4. Test action check from an authenticated original-site session, and confirm unauthenticated, wrong-origin and wrong-owner requests fail. Do not create a real post as a test without the owner's intent.
5. Connect the original editor only after the verified capability is available. Keep draft data separate from public data. Preserve a stable publication ID and retry payload; reconcile successful public append with draft deletion without losing either on partial failure.
6. For Cloudinary, reuse the existing authenticated upload and read operations and quotas. Store media references only after validation. No raw keys, legacy authentication secrets, or access tokens in persisted drafts.

The current change prepares server code and tests only; it does not deploy the Worker or wire the browser editor. Roll back by disabling the bridge or reverting the Worker version. A rollback must not remove successfully published posts.

## Same-account Worker routing

In the existing production Worker, add an HTTP Service binding named `ACCOUNT_AUTH_SERVICE` targeting `yojohan-account`. Keep every existing binding and variable. The new bridge prefers this binding for its fixed authentication request, preserving the destination URL, bearer header, Origin, owner and capability checks. The ordinary fetch fallback remains for deployments where public routing works. No changes to the destination Worker or D1 schemas are required. If authorization still returns 503, inspect the production Worker logs and exact variable names; do not bypass authentication.
