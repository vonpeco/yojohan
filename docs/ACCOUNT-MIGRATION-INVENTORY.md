# Legacy inventory and migration gates

Reviewed the source on main and the account-sync feature branch after successful Google login and owner-authorization staging test. This is a code-level inventory, NOT an inventory of the owner's actual live record counts. No production data has been accessed, exported, changed or migrated.

| Source | Contents | Migration rule |
| --- | --- | --- |
| App.tsx main workspace and encrypted D1 awc_workspaces row | challenges, categories, missions, criteriaPacks (nested criteria, assignments and evidence references), favorites, feedPosts, externalEntries, cachedEntries, ruleTemplates, activityLog, dateOverrides, profiles, commands, activeChallengeId, activeProfileId | Preserve records and references; preserve active IDs as settings. Preserve manual external entries and date overrides. Treat cached MAL entries as a read-only cache, not an authoritative list. Never copy syncCode or session tokens into account records. |
| App.tsx exportBackup and backup.js | Main workspace collections above | This export does NOT include independently stored stacks, planner, Ask Peco, likes/comments or media binaries. Do not label it a full-site backup. |
| Stacks.tsx / stacksSync.js | local selections, baseline, revision; separately encrypted D1 namespace derived from legacy sync code; separately published public stacks | Capture local and remote snapshots independently. Compare by stack ID, preserve entry order and notes, publish only after integrity checks. |
| SeasonalPlanner.tsx / plannerSync.js | local selections, baseline and revision, separately encrypted D1 namespace; layout stored separately | Compare selections across devices; preserve episode/planning state and layout preference. |
| awc_publications | public publication snapshot(s), associated slug | Preserve public visibility and slug; no empty snapshot replacement. Compare public Feed against private Feed and flag differences. |
| ask_questions / ask_settings (migration 0003) | pending, answered and archived questions; timestamps and accepting setting | Include private moderation state in protected backup, preserve question IDs and slug. |
| feed_likes (0004) | slug/post_id/visitor composite key | Preserve associations and counts; visitor IDs are not public profile data. |
| feed_comments / feed_comment_settings (0005) | comment IDs, post IDs, status, body, timestamps, per-post accepting | Preserve all statuses and associations; only approved content belongs in the public projection. |
| Cloudinary and feed_media_uploads (0006) | media references and hosted assets; upload nonce ledger (not a media catalog) | Audit every referenced asset independently; never delete existing media during migration. |
| backupHistory.ts / recovery local copies and other browser preferences | local recovery checkpoints; additional preferences | Retain local checkpoints separately and audit browser storage keys before cutover. |

## Required gates
- Reconcile the account schema with the full inventory (including likes/comments and moderation settings) before enabling writes.
- A complete independent backup must include each data source; record counts and canonical hashes must be checked per source and collection, including nested references. Unknown or unavailable sources block a completed migration. No omitted or empty collection implies deletion.
- Verify legacy ownership, decrypt locally, and never upload a legacy AES key or code. Authentication and authorization do not provide E2EE. Keep existing encryption until an explicit key management/recovery design is agreed. No silent downgrade to server-readable storage.
- Use synthetic test fixtures to prove conflicts, history, restore and import idempotency before accessing real data.
- The deployed auth-only prototype has no account data access; only verified owner sessions may pass the allowlist. Its presence does not authorize migration or a production cutover.
