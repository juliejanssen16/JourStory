# Independent release checklist

## Architecture
- Netlify Free is the approved replacement for GitHub Pages static hosting on https://jourstory.nl; Supabase hosts the separately authorized API and private media in Frankfurt. The free plans have quotas and inactivity limits; no uptime guarantee.
- The owner-only Supabase organization is separate from school and JourPapers projects. RLS is enabled on all application tables, the Data API is disabled, and the media bucket is private. Server requests verify Supabase Auth access tokens and do not use caller-supplied identity headers.
- The source includes only the publishable key. The Edge Function requires its dedicated secret key from SUPABASE_SECRET_KEYS, the injected database connection, and the verified owner email in an Edge secret. Do not copy secret values into the repository.
- Apply the migration once, deploy the Edge Function with gateway legacy JWT verification disabled (the function itself verifies access tokens), and ensure no application data is ever available to unauthenticated callers. Configure exact authorized website origins and auth redirect URLs.
- Closed registration is the default. Do not open it until the actual production owner account, sign-in, moderation, media permissions, story expiry, account deletion and recovery have been tested. A closed application gate is not a substitute for disabling public Auth signup while preparing.
- Configure an actual scheduled retention job and verify a run; expired content must be purged, not merely hidden. Provide a real way to receive and respond to reports and rights requests.
- Verify email delivery, OAuth permissions, session handling, and privacy choices on the production domain. Do not enable public password signup without working confirmation and password-reset delivery.
- Review the provider contracts, data-processing terms, subprocessors, international transfers, retention/backup restoration and free-tier limits. Primary database region is not a guarantee of EU-only processing.
- Confirm the 18+ age restriction, operator identity and contact information, moderation, reporting, notice/appeal handling, privacy/cookie information, security and breach-response procedures with qualified Dutch/EU privacy advice. The policy templates are a starting point, not legal certification.
- Do not automatically import any account or profile from the earlier private beta. Users can choose to create fresh accounts when registration is ready.

## Email provider
- Brevo Free handles only transactional security emails from the verified `no-reply@notify.jourstory.nl` sender. Keep the 300/day limit; no paid upgrade.
- OTP-only templates use Supabase's `{{ .Token }}` variable (no clickable verification links) for signup and password recovery. Personal engagement tracking is anonymized; previews are disabled and logs expire in one month. Verify processor contracts and cross-border details before opening registration.
- Keep the dedicated SMTP credential exclusively in Supabase's encrypted SMTP settings. It expires on 22 December 2027 or after 90 days of inactivity; rotate before expiry as required.

## Host switch and rollback
- Netlify project was created directly on the owner’s Free account using only a tested static ZIP. No GitHub repository integration, paid service, or new card was installed. Use manual deployment to control the shared 300-credit cap (15 credits per production deploy). The source is still on GitHub.
- For the Netlify route, use the existing registrar: apex A `75.2.60.5`, `www` CNAME `magenta-queijadas-49be08.netlify.app.`. Keep DKIM, DMARC, SPF and all mail-verification records unchanged. Netlify’s free managed TLS certificate must be issued for apex and www before declaring migration complete.
- If a rollback is necessary, the prior routing was four apex A records `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`, and `www` CNAME `juliejanssen16.github.io.`. Do not change any other domain or mail records.
