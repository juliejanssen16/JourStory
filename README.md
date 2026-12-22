# JourStory

A private 18+ beta with text and photo posts, profile photos, 24-hour stories, chronological and following feeds, private bookmarks, comments, likes, follows, search, notifications, blocking, reporting, and owner moderation. Dutch/English draft terms, privacy notices, legal notices, moderation reasons and appeals, export/erasure and optional device-local comfort saving are built in. See [the EU launch checklist](docs/EU-LAUNCH-CHECKLIST.md) before opening the site to others. Julie Janssen confirmed JourStory is a personal hobby project and jourhelp@icloud.com is the contact. [Owner launch playbook](docs/OWNER-LAUNCH-PLAYBOOK.md) records remaining checks and operational templates.

## Hosting and privacy

**Important:** this repository contains code only, not the live database, private deployment configuration, or credentials. The current deployment runs through a trusted, authenticated ChatGPT Sites gateway; GitHub Pages can serve static content but cannot run this backend. Never deploy this Worker directly on a public endpoint that accepts caller-supplied identity headers. For independent hosting, replace that identity bridge with verified server-side authentication and authorize every request before deploying. The manifest contains binding names but intentionally omits the private Site identifier.

The production Worker uses the host's verified ChatGPT identity headers. It never uses the local preview identity. Profiles store a separate public ID and a unique handle; authentication identifiers are never returned to other members. D1 stores relational records; R2 stores bounded, validated photo uploads, served only after a visibility check. All writes are authorized server-side. The first profile in the initially owner-private beta receives moderation access. Do not open the site to additional members before the owner has created a profile. No direct messaging or anonymous posting in this initial version. Membership is controlled by Site sharing.

This is an early private beta, not a fully hardened public platform. Before any wider launch, review abuse handling, age policy, privacy/terms, limits, and hosting costs. No paid plans are enabled by this source. Profile deletion removes live posts, interactions and profile details; associated media enters a retryable cleanup queue.

## Development

Use Node.js 24+ (no npm dependencies required). Clone the repository and run the commands below from its root.

- npm test builds and tests the real Worker using a separate in-memory SQLite and object storage substitute.
- npm run build produces a single Worker ESM file in dist/server/index.js and includes the D1 schema migration.
- npm run validate verifies artifact format.
- npm run dev uses a synthetic local identity with ephemeral data; it is not production authentication.

No third-party scripts or analytics. A bilingual first-visit cookie and storage popup explains essential sign-in storage and offers equal essential-only / comfort-saving choices. Optional preference storage requires opt-in and can be withdrawn from Settings or the footer. The minimal local choice is honored for 180 days. JourStory does not store passwords: authentication is managed by ChatGPT Sites. Stories are invisible after exactly 24h; deletion runs on access and via owner maintenance. Expired/deleted media uses a retryable cleanup queue plus bounded old-orphan scan with progress status in owner Moderation. The release locks new registration by default. Private scheduled cleanup can use only the owner-private gateway, and public cleanup has a separate disabled-by-default GitHub OIDC mode; the public schedule must be verified before opening registration. Moderation email delivery and legal/hosting verification remain essential. No claim of certified compliance or EU-only storage is made.
