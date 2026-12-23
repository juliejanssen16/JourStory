# Profile pins

On your own profile, the post menu offers **Pin to profile / Unpin from profile**. Up to three existing posts or clips can be highlighted. Most recently pinned appears first; unpin and re-pin to reorder. Manage pins is available on your own profile, including when a previously pinned clip becomes temporarily unavailable.

A pin is only a database reference. The card stays in the original audience and is not copied. The pin's placement and badge are returned only on the owning profile and only for viewers who are approved followers (or the owner) and still pass that post's original visibility checks. A globally visible post is still visible to nonfollowers in its normal chronological position without pin metadata. Selected-recipient posts are not widened. Ordinary home/reels feeds do not carry the profile pin metadata.

Only the original author can pin a post, not another person's repost. The database enforces original ownership, one pin per post, and its maximum of three slots per profile. Hiding a post in moderation removes its pin; exposing the post again does not restore the highlight. Deletion of a post or owning account cascades. The private manage endpoint permits unpinning even unavailable posts. Account export includes the owner's pin IDs and dates. No direct anonymous/authenticated table privileges.

Deploy `20261223134100_profile_pins.sql` before the new backend. Synthetic verification: `node scripts/profile-pins-test.mjs`, `node scripts/profile-pins-ui-test.mjs`. Real authenticated browser/device verification remains necessary; no personal records used in these local tests.
