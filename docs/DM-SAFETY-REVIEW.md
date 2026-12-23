# JourStory mutual-follower messaging addendum

**Limited later amendment (23 December):** [Message replies, private pins, search and edits](DM-UPGRADES.md). The invitation-only known-adult beta now has a maximum of 100 accounts subject to daily safety review. This amendment does not change ordinary message visibility or expiry.

**Limited later amendment (23 December):** [Original GIF sticker review](GIF-STICKER-REVIEW.md). DMs may contain an allowlisted first-party sticker ID; all arbitrary uploaded media and external links remain excluded. No new message recipients, access, retention or upload permissions.

**Later limited amendment:** see [Discovery and pilot expansion](DISCOVERY-AND-PILOT-EXPANSION.md) for the optional Discover feature and reviewed invitation-only 50-account tier. This original review remains unchanged in scope otherwise.

**Owner review required before enabling.** This is a separate, optional expansion of the existing invitation-only pilot. It does not authorise public registration, any minors, monetisation, AI scanning or private conversations about sensitive information. The original GDPR self-assessment's no-DM restriction remains in force until the operator reads this addendum and enables the feature herself. This is a practical risk review, not a guarantee of legal compliance.

## Data and purposes

- Mutual following (both individually approved via a private connection), verified-email adult accounts, and **both members explicitly enabling messages** are required. No anonymous or stranger messaging, group messages, media, forwarding, links, location, voice or video. Only the text, pseudonymous sender/recipient IDs, creation/expiry and unread state are stored. A member may optionally react with one of six predefined emoji per message, visible only in the same authorised conversation and removable; reaction records expire and cascade-delete with the message, and the member’s own reactions are included in export. Typing status is a temporary sender/recipient/expiry record (seven-second visibility, scheduled cleanup); no keystrokes or drafts are transmitted. Supabase Realtime uses an authenticated per-account private channel and an empty refresh hint only; the normal API rechecks both parties before retrieving content. Invalidations use the non-persisted Realtime HTTP transport; provider-controlled connection and delivery logs remain subject to the existing retention caveats. No third-party messaging or AI provider, no advertising or email notification. Current providers/transfer conditions remain those in the main assessment.
- Message processing is necessary to deliver the optional requested service (GDPR article 6(1)(b)); rate limits and manually submitted safety reports serve security and proportionate moderation (article 6(1)(f)); applicable legal duties may use article 6(1)(c). Account preference is a feature switch, not blanket GDPR consent. Sensitive/special-category personal data are prohibited and no Article 9 basis is claimed.
- Ordinary messages are accessible via the application only to the two mutually approved, enabled participants. The operator cannot browse ordinary chats via the app. **Not end-to-end encrypted:** authorised infrastructure administrators may technically access stored data if necessary; never promise confidentiality against administrator access. The reporter voluntarily discloses only the selected received message to the owner, not the conversation, with a reason. Evidence expires after 30 days; a human can dismiss, hide or remove reported messages and the sender has an appeal path. Avoid copying personal or illegal content in decision reasons. The owner must use existing membership suspension and safety controls where necessary.
- Messages are inaccessible after 30 days, and deleted at scheduled six-hour cleanup; either participant can delete messages or the conversation for both; deleting either account cascades deletion of its chats and message evidence. Reported evidence remains temporarily when the original is removed. Export includes user's own sent and received unexpired messages (the sender may receive their own hidden content, not others'). A message may already have been copied by the recipient, and provider-controlled backups are subject to existing retention caveats. Turning off messages or removing mutual approval immediately hides conversations; re-enabling and re-approving may restore unexpired messages. Use account export/deletion or contact form for rights.
- The owner can disable messaging globally without enabling or modifying registration. The server refuses messaging in unrestricted/public or ever-operated instant-registration mode, and during a community pause.

## Updated risk screening

The prior assessed no-DM pilot may continue without this feature. Direct messages increase the possibility of coercion, sensitive disclosure, unwanted repeated contact and unnoticed harassment. Rate limiting (8 messages per minute and 40 per hour), no attachments or supported URL links, both-member opt-in, mutual approval, known adults, age declaration, a cap of 25, individual report/block/delete tools, finite expiration, and global pause reduce these risks. They do not prevent abuse or guarantee that disclosures will be ordinary data. Operator access and provider transfer risk are bounded by private schema/RLS, verified authorization, minimum retention, no routine browsing or scanning, existing provider safeguards, and response procedures.

| Risk | Initial | Residual conditional on the controls and actual monitoring |
|---|---:|---:|
| Unwanted contact, coercion or harassment | 3x2=6 | 3x1=3 |
| Sensitive-data or private detail disclosure | 3x2=6 | 3x1=3 |
| Unauthorized access or leakage | 3x2=6 | 3x1=3 |
| Moderator failure, abuse or delay | 3x2=6 | 3x1=3 only while prompt monitoring is practical |
| Loss of messages or inability to exercise rights | 2x2=4 | 2x1=2 |

These are qualitative estimates, not regulator ratings or legal certification. Reassess with actual evidence; if high residual risk remains, keep messaging disabled and follow applicable GDPR article 36 requirements. Review the existing DSA/noncommercial determination and any relevant communications service obligations if the project becomes economic, changes audience or expands; this addendum does not claim public-facing or commercial messaging is lawful.

## Owner actions

1. Read this addendum and the original assessment. Confirm that all participants are invited adults personally known to you and willing to use the service.
2. Keep the safety/contact inbox accessible; review reports and privacy requests daily while messaging is active, act promptly on urgent matters, and process privacy rights under the deadlines in the original guide. Use the existing emergency community pause or message-only pause whenever unable to monitor.
3. In JourStory, open **Messages → Owner: invitation-only messaging**, check all three truthful statements, then enable. Each member must opt in separately.
4. Track incidents privately; check expiry, free-plan service capacity, response times and actual abuse patterns. If abuse, sensitive disclosure or suspected underage membership is recurring, disable messaging and reassess before resuming.
5. The operator is responsible for a new assessment before wider registration; never remove this gate solely to make messaging public.

Sources: [GDPR articles 5, 6, 9, 25, 32, 35–36](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/), [Dutch Data Protection Authority DPIA](https://autoriteitpersoonsgegevens.nl/themas/avg-privacy/praktisch-avg/data-protection-impact-assessment-dpia), [original assessment](GDPR-SELF-ASSESSMENT.md), [provider transfer review](PROVIDER-TRANSFER-REVIEW.md).
