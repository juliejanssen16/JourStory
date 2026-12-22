# JourStory: Dutch/EU launch-readiness and operator playbook

**Status: private 18+ beta; not legal certification.** Keep open registration disabled until the operator reviews the remaining gates. This file is a practical working record, not advice about whether a particular statutory exemption applies. Do not put personal residential addresses, passwords, reset tokens, real reports or access keys in this public repository.

## 1. Operator and scope

Julie Janssen runs JourStory as a personal hobby project in the Netherlands. Public support, privacy and safety contact: jourhelp@icloud.com. No ads, tracking scripts in the website, paid subscriptions, payment processing, direct messages or commercial marketplace are part of this release. The service is intended for adults only. All member content is visible only to signed-in eligible members; membership is not publicly open by default. Even a free hobby service may have controller and platform responsibilities: do not assume the household exemption or a small-business exemption applies. If a legal identification or physical contact address is required, obtain Dutch advice on a valid privacy-preserving route; do not casually publish a home address.

## 2. Data processing record (Article 30 GDPR working draft)

| Data/activity | Purpose and proposed basis | Access / recipients | Retention and deletion |
| --- | --- | --- | --- |
| Email, password hash, authentication identifiers, session and security logs | Account and account security; Art. 6(1)(b), plus legitimate interest for proportionate abuse prevention | Supabase Auth; credentials never pass through GitHub Pages; Brevo receives email and one-time security message for delivery | Account until deletion; provider logs/backups subject to contract. Short-lived email codes (15 minutes). No email preview retained in Brevo; delivery logs one month. |
| Age self-confirmation, policy versions and timestamps | Eligibility, record acceptance and notice, account service; necessary for service | Supabase, operator where needed | Account lifetime; delete with account, subject to necessary lawful records. No date of birth or ID document. |
| Profiles, usernames, bio, avatars | Member-facing account; contract/service necessity | Eligible members, operator for support/moderation, Supabase storage and DB | Until removed/deletion; private objects queued for cleanup. |
| Posts/photos, comments, follows, likes, bookmarks | Provide selected social features; contract/service necessity | Eligible members except private bookmarks; operator for support/safety, Supabase | Until removed/deletion; private attachments cleaned automatically. Others might copy displayed material. |
| 24-hour stories | Ephemeral member-facing content; service necessity | Eligible members, Supabase and proportionate moderation | Hidden after 24 hours, then queued for physical removal on six-hour cleanup; screenshots/backups may persist. |
| Reports, illegal-content notices, statement of reasons, review/appeals, receipt/decision delivery records | Safety, legitimate interests (document balancing), legally required action where applicable | Operator, reporting party and affected user as appropriate; competent authorities only where legally required | Pending until resolved; reviewed notices normally 180 days after final decision and required outbound communication, unless a specific lawful preservation requirement applies. Assess retention for other safety records; contact operator for rights. |
| Optional comfort-mode local setting | User-chosen device preference; freely revocable consent | Current browser/device only | Browser preference until opt-out or 180-day choice expiry. Essential account session storage separate. |
| Public site request metadata | Serve frontend and protect infrastructure | GitHub Pages and applicable infrastructure providers | Provider-controlled logs under applicable contracts; verify retention and transfers. |

**Provider contracts:** verify and save current applicable data-processing arrangements, subprocessors, security, retention, recovery and international-transfer details for Supabase, Brevo, GitHub Pages and the domain registrar. Frankfurt primary database and EU-based Brevo sending infrastructure do not prove all data remain in the EU. See [AP guidance on processor agreements](https://autoriteitpersoonsgegevens.nl/themas/basis-avg/avg-algemeen/verwerkersovereenkomst). Document relevant roles and safeguards. Do not add a marketing list or ad integration.

## 3. Risk assessment (DPIA screening / working draft)

| Foreseeable risk | Implemented mitigation | Remaining operational decision |
| --- | --- | --- |
| Underage participation / harmful interaction | 18+ self-declaration before account creation and before profile access, server-side gate, blocks and reporting | Self-declaration is not reliable proof of age. Obtain advice on proportionate age assurance and applicability of DSA child-safety obligations without collecting excessive identity data. |
| Harassment, stalking, doxxing, non-consensual images | Private member content/media, blocking, owner human review, member pause/restore, report/appeal, no public feed or direct messages | Establish rules for urgent action, evidence minimization and escalation; test with fictional samples. Do not ask for or retain copies of illegal material. |
| Special-category personal data in user posts | Explicit prohibition of health, sexual orientation, religious/political beliefs, biometric etc. in this beta; no automatic health profiling | User-generated content may still contain these data, so settle Article 9 processing and incident workflow before public launch. Assess necessity, proportionality and residual high risks; consult competent Dutch privacy advice if high risk remains. |
| Unauthorized account access/credential attacks | Verified email, strong passwords, short-lived one-time codes, request/rate limits, private database and bucket, no exposed private keys, exact CORS origins, CSP | Owner should enable MFA for own GitHub, Supabase, Brevo and registrar accounts and retain recovery methods; independently test cross-account access and credential abuse. |
| Cost or storage exhaustion | Free-only plans, max 100 initial authenticated accounts in signup hook, rate-limited transactional email, 500 MB app media cap, automated retention | Free tier can pause or reject usage. No promise of always-on delivery; keep signup closed rather than paying or collecting more data if limits are reached. |
| Accidental deletion / loss | Account deletion explicitly confirmed, export before deletion, database cascades and media cleanup retry | Test backup/restore behavior without restoring erased users' personal data into production. Free backups are not a guaranteed disaster recovery plan. |
| False reporting or abuse of reporting channel | Rate-limited no-login notice form, exact reference and email to check status, owner-only queue | Monitor contact fallback if rate limit reached. Give timely, reasoned human decisions; no automated finding of illegality. |

See [AP DPIA guidance](https://autoriteitpersoonsgegevens.nl/nl/onderwerpen/avg-europese-privacywetgeving/data-protection-impact-assessment-dpia), [AP accountability](https://autoriteitpersoonsgegevens.nl/themas/basis-avg/avg-algemeen/verantwoordingsplicht), and [AP right to information](https://autoriteitpersoonsgegevens.nl/themas/basis-avg/privacyrechten-avg/recht-op-informatie). This is a draft screening, not a completed or signed DPIA. If a full DPIA is required, the controller must complete and approve it, including residual risks, legal bases, processor details and proportionality.

## 4. DSA/notice workflow

Check which intermediary/hosting/platform duties apply to this service and whether it qualifies for any micro/small-provider derogation. Do not treat size as removing all hosting duties: the basic point-of-contact, clear terms, notice-and-action and statement-of-reasons obligations can remain relevant. See [ACM intermediary services](https://www.acm.nl/nl/digitale-economie/online-diensten-aanbieden/tussenhandeldiensten), [ACM online platforms](https://www.acm.nl/nl/digitale-economie/online-diensten-aanbieden/online-platforms), [DSA legal text](https://eur-lex.europa.eu/eli/reg/2022/2065).

Operational process (human owner):
1. Monitor the contact mailbox and in-app moderation desk. For a notice with contact email, send an acknowledgement without undue delay using the prepared draft and record when actually sent.
2. Triage urgency, preserve only necessary factual evidence, and determine whether any content action is appropriate. Never request that users upload illegal material. If there is a credible threat to life or safety, involve the appropriate authorities as required; emergency contact 112 in the EU. Do not promise 24/7 availability.
3. Record clear reasons, applicable rule or law, precise content/member target, and action. Send the reporter an outcome and applicable remedy without undue delay and record actual dispatch. Affected members can review restrictions and appeal; account pauses preserve data export/delete and safety-inbox access.
4. Escalate complex questions to qualified advice. Where legally required, notify authorities rather than trying to investigate criminal material yourself. Review appeals fairly, and restore mistakenly restricted content or memberships where appropriate.
5. Keep records private, avoid unnecessary reproductions, and apply retention. Keep unresolved notices until review; use lawful preservation holds if necessary. Track complaint patterns in an aggregate format without exposing individuals.

## 5. Incident / rights-request procedure

- Keep a private incident register (date/time, facts, data/individuals involved, scope, risk, containment, actions, communications and closure). Do not store incident secrets or victim information in the GitHub repo. Stop signups during an incident; revoke only affected credentials and investigate proportionately.
- Determine whether an incident is a personal-data breach. When applicable, notify AP without undue delay and within 72 hours of awareness unless unlikely to risk rights/freedoms, and notify individuals without undue delay where high risk requires it. Record every breach and reasons for reporting or not reporting. See [AP data breach information](https://autoriteitpersoonsgegevens.nl/themas/beveiliging/datalekken).
- Respond to privacy-rights requests within applicable deadlines (normally one month). Verify identity proportionately; do not request unnecessary ID scans. Export, rectify, delete and restrict as appropriate; document lawful exceptions and communicate outcome. In-app export and deletion are available even if onboarding is incomplete or membership is paused.

## 6. Launch checklist and remaining gates

- [x] Independently deployed app, closed signup, sole-owner free Supabase organization; private schema/bucket; credential rotation; server-verified authentication.
- [x] Branded email subdomain, Brevo free SMTP, delivery tested, code-only mail, tracking consent defaults off, no message previews, one-month logs.
- [x] Basic account, storage, policy, content, reporting, media and retention regression tests.
- [ ] Verify and approve provider terms/DPA and transfer details, data processing register and DPIA screening; clarify operator disclosures/contact-address requirements with appropriate Dutch/EU legal advice.
- [ ] Owner confirms monitoring availability, learns to send notice receipts/decisions and handle urgent reports, and tests moderation, account pause/restore, appeal and data deletion with fictional users.
- [ ] Verify actual signup and recovery end-to-end in an invitation-only test before accepting real people. Verify technical and policy text in both languages and on desktop/mobile.
- [ ] Only after checks and a deliberate decision, move signup control from closed to invite mode, confirm invited signup works, then separately consider whether to open public registration. Align app registration flags, Auth settings and signup hook; do not turn off safeguards just to get a signup working.
- [ ] Revisit legal and security obligations as features, audience, usage, providers or laws change. Keep free services capped; never secretly upgrade plans.

