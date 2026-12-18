# yojohan. Share — 0.3.1

Share a status from X to the app; a paired device displays the canonical status link and asks for a single explicit Publish confirmation. No browser login is required for subsequent shares. All external Android intents are treated as untrusted; the app does not infer authenticity from referrers or caller-provided package metadata. Links with invalid hosts, paths, MIME types or ambiguous status IDs are rejected. The confirmation hides overlays on supported Android versions and rejects obscured taps.

Native publishing uses a revocable scoped token encrypted with Android Keystore. The Worker accepts only validated X status IDs and appends idempotently. For the configured account Feed, legacy bulk publication snapshots preserve the live public Feed via an atomic compare-and-swap. Explicit edit/delete operations on the account Feed remain authoritative, including after token revocation. The encrypted private account records are not modified or decrypted by this endpoint; public posts are not automatically copied into private encrypted backups.

The GitHub APK workflow runs pure Java input tests and builds a debug artifact, without credentials or deployment. Worker regression tests use an in-memory database and synthetic data. Before enabling native publishing, confirm APK installation and user confirmation behavior on an Android device; validate a separate Worker environment and the account Feed with test credentials there only. Do not enable the token or deploy this branch to production as part of testing.

## Isolated device testing

The APK workflow also builds `yojohan-share-staging` (app label **yojohan. Share TEST**, package `net.yojohan.share.staging`). It is installed alongside the production package, keeps separate Android Keystore and preferences, and points exclusively to the dedicated test Worker. Use only a unique test credential there. The normal debug APK retains its original production endpoint. The test Worker must bind a separate D1 database with synthetic records, never the production database or its credentials.
