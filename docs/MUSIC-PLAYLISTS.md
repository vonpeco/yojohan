# Music

The public profile has a dedicated Music section at /music/. The currently featured playlist is configured in src/musicPlaylists.mjs. Add another entry with the official YouTube playlist ID and a title to display the playlist selector. No publication or private workspace records are changed.

The official privacy-enhanced YouTube iframe loads the playlist without autoplay on navigation. Play all and individual track selection are user-initiated. Playlist order and availability are managed by YouTube; the external link is always available when the service blocks embedding.

## Optional custom track list

The list of titles, thumbnails, channels and durations uses the official YouTube Data API v3. On Vercel, set the server-only environment variable YOUTUBE_DATA_API_KEY in Preview/Production after enabling YouTube Data API v3 for a Google Cloud project. Do not use a VITE_ variable or commit the key.

The metadata endpoint is GET /api/music/playlist?list=ID. It only permits configured featured playlists, rejects unrelated IDs, does not expose the key or the playlist owner's name to the client (individual video channel names remain visible), and caches responses for ten minutes at the CDN. It fetches no video or audio streams. Public and unlisted playlists are supported subject to YouTube visibility and embedding restrictions. Publishing an unlisted playlist URL on a public profile makes that link available to visitors.

Without a key, or when API access fails, the official YouTube player and its native playlist controls remain usable. GitHub Pages has the same official player fallback. The custom queue shows up to 200 videos; for the complete playlist, use the native player or YouTube. It highlights the track the visitor selected, not the embedded player's automatic next video.

## Verification

Run npm test, npm run build and npm run test:e2e. The browser tests mock playlist metadata and the external player; confirm the actual playlist works in a deployment preview after configuring the API key. No external media is downloaded in tests.
