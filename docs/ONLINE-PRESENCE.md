# Private online availability
- A green dot means a recent foreground JourStory session; grey means no unexpired lease. No last-seen timestamp, history, status push, GPS, device data or realtime subscription.
- Default enabled; no heartbeat is published before the notice. Continue or turn off. Settings → Online status works for all account devices, and withdrawal clears the lease. A user who hides their own presence may still see a mutual follower who has enabled it.
- Membership gate: invited/closed adult beta, not public/instant registration, terms current, visibility both ways, approved mutual follows; absent instead of an offline dot for members who haven't seen the notice or disabled sharing. Not exposed in Discover.
- One foreground batch POST approximately every 120 seconds per active tab, one lease row per account with a 90-second minimum write interval and four-minute validity. No polling in background; no extra worker or cron. The query returns the boolean only, never the expiry timestamp. Online presence snapshots can be briefly stale until the next refresh; don't treat this as proof of availability.
- Explicit signout clears the account lease; closed/crashed tabs cease refreshing and expire. Pausing, membership suspension, withdrawal and account deletion revoke/remove immediately. Blocks/unfollows are checked on each server read; the acting client's cache invalidates immediately.
- Cleanup piggybacks on the existing retention process and sync endpoint, no additional cost commitments.
- Server-only RLS table; own export includes preference, not history. No browser storage permissions needed. Old accounts see the one-time inline notice before sharing.
- Tests: `node scripts/online-presence-test.mjs`, `node scripts/online-presence-ui-test.mjs`.
