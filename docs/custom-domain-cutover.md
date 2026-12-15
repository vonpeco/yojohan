# yojohan.net — staged domain cutover

Do not redirect or disable https://vonpeco.github.io/yojohan/ until the new site is verified. Local browser data, OAuth sessions, and the non-extractable trusted-device key are isolated by origin. The same encrypted account and publication remain authoritative; do not migrate or regenerate the key, copy tokens, or replace any data. Export any browser-only planner choices before changing origin. The first sign-in on the new origin may require the existing recovery key once.

## Prerequisites
- Vercel: connect the GitHub integration to the repository `vonpeco/yojohan`, create the independent production project using main (Vite, repository root, dist), and verify the deployment. Preserve the existing GitHub Pages build. Do not repurpose the isolated auth-staging project.
- Supabase: in the existing project `lqkgpctqfhlsdkcpftci`, add the exact redirect URL `https://yojohan.net/account/` in Authentication > URL Configuration. Retain `https://vonpeco.github.io/yojohan/account/`. Do not change Google client credentials, project identity, or database.
- Cloudflare: verify and deploy the public Worker and dedicated account Worker code with the exact additional allowed origin, preserving every binding, secret, instance identity and enabled capability. Do not replace the account Worker with unverified candidate code; compare the currently deployed source and configuration first. Test both old and new Origin headers, including rejection of unauthenticated requests and arbitrary origins.
- Add `yojohan.net` to the verified Vercel project and optionally `www.yojohan.net` as a redirect to the apex. Obtain the actual project-specific DNS values. At Donweb replace only conflicting website A/AAAA/CNAME records; preserve MX/TXT and other services. The apex currently has GitHub Pages A records. Do not change nameservers or buy another domain.

## Acceptance
Before announcing the new address, verify HTTPS, root and direct section routes, assets, callback and publication reads on both hosts. Authenticate with the owner on the new origin, unlock the existing account (not a new key enrollment), compare private counts and verify a reversible owner edit and publication. Check anonymous access cannot write. Keep the old URL usable until the owner confirms the new browser session. No automatic redirect or destructive migration is part of this PR.

## Rollback
Keep the old Pages site and both existing OAuth/CORS allowlists. If new hosting fails, restore the previous website DNS records if they were changed. No database changes are required.
