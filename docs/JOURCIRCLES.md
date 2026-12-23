# JourCircles

Private reusable audiences for posts and 24-hour stories. Create, edit or delete circles under **Settings → JourCircles** or **Connections → JourCircles**, using up to 12 named groups of eligible approved followers. Names and membership lists stay private. Empty groups can be saved but cannot be used for sharing.

When composing a post or story, choose **♡ JourCircle**, choose a circle, and review the exact recipients shown. Confirmation is required and the backend verifies the caller owns the circle and that the exact recipient set still matches. Every recipient must still be an eligible approved follower. If a follower or the circle changes before submission, refresh and re-confirm rather than silently expanding the audience.

## Audience semantics

- A post uses the existing selected-recipient grant; stories use a new selected-story grant with the same conservative rules. Recipients are snapshotted for each share.
- Editing or deleting a circle affects **future shares only**. Existing posts/stories retain the recipient grants explicitly selected at creation. Removing or blocking a follower permanently revokes selected grants and removes them from circles. Re-following does not restore those old grants.
- Selected stories expire after 24 hours, as do their recipient rows. Follow/block checks, age/policy, private-beta controls, active membership, and hidden-content checks apply to selected story feed, raw media, report submission, author-only receipt counts and recipient lists.
- Viewers see at most the ordinary selected audience label; they are not given group names/member lists. The author's account data export includes their circles and selected story recipients, just as for selected posts.
- Circle tables and story recipient grants are private RLS tables with no direct anon/authenticated access. Names, memberships, timestamps and grants disappear upon relevant circle, follower, story or account deletion. Previously copied content cannot be recalled.
- Ordinary nonsensitive group labels and membership only; a privacy acknowledgement accompanies circle edits. Privacy notice updated in English and Dutch.

## Test coverage

node scripts/jourcircles-test.mjs: private CRUD, exact preview and stale selection denial, non-follower injection denial, selected posts/stories, direct media and report restrictions, opt-in and author-only receipts, export, no leakage, immutable snapshots, permanent revocation, expiry and RLS.

node scripts/jourcircles-ui-test.mjs: selected audiences, safe label escaping, accessible controls, empty circle disabled, edit and privacy checkbox, exact confirm payload, post/story workflows.

Migration: 20261223102000_jourcircles.sql. Apply before deploying updated backend/frontend. Existing stories backfill to followers-only, and existing posts are unchanged. Existing frontends can continue using old story creation payloads.
