# Desktop listening widget

`DesktopWidgets` accepts an optional `ListeningSnapshot` from `src/lib/nowPlaying.ts`. It defaults to a disconnected state. The portfolio currently requests no listening data and plays no music. The equalizer runs only for a fresh active track and respects reduced motion.

## Connecting a source later

1. Obtain approval for a Mac Web Scrobbler connection and a server endpoint. Configure the sender to share only authorized YouTube Music activity. Keep webhook credentials on the sender and server.
2. Authenticate incoming updates and validate the payload server-side. Accept only approved track and artwork hosts, enforce length limits and reject stale or out-of-order events. Never publish raw webhook bodies, account IDs, tokens, cookies or history.
3. Expose a read-only public snapshot with `isSample: false`. A playing, paused or recently played track uses `title`, `artist`, `source`, optional artwork and track URLs (null when absent), an ISO timestamp in `updatedAt`, and `status` set to `now-playing`, `paused` or `recently-played`. Replace the full record with just the status for `private` or `nothing-playing`. Clear cached metadata when sharing stops.
4. Feed the validated snapshot to the active desktop only. Handle failed reads as unavailable. Keep a bounded refresh interval and cancel requests while inactive. The existing presentation policy demotes active or paused tracks after 30 minutes and hides metadata older than 24 hours or more than five minutes in the future. Missing or broken artwork falls back to the music symbol.

Verify privacy changes, expiry, disconnects and recovery before enabling live data.
