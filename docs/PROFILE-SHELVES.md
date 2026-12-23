# Profile shelves — private pilot

Optional profile cards let adult members curate five collections: songs, games, books, quotes and interests. Each contains at most five text-only entries, with a 120-character title and optional 80-character detail. Members can add, reorder, edit or remove entries in the profile's Edit shelves dialog; an empty set removes all shelf entries. No remote media, URLs, contact-card links, separate external service or additional credits are needed for serving shelves.

Only an active adult profile owner and their currently approved followers can view the shelves. Discover, a pending follow request, blocked/paused accounts, guests, protected teen accounts and unauthenticated direct database requests never gain shelf access. Revoking a follow removes future access. The protected teen area does not render shelves or share them through its anonymous reviewed-post feature.

The privacy reminder requires members to avoid sensitive and identifying details, contact information and content they do not have permission to share. Text is escaped on display; links and email addresses are rejected. Shelf content is profile user-generated content, not a medical service. A profile report retains a minimal snapshot of shelves the reporting member could actually see at the time, for owner-only moderation; it expires after 30 days and is purged by existing maintenance. A report made without approved shelf visibility never captures shelves.

Account export includes only the account owner's shelves, even when paused. Account deletion removes shelf records; necessary reported-content evidence is retained only until its 30-day safety expiry. All shelf tables use RLS without direct anonymous/authenticated grants.
