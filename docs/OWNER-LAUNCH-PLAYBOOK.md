# JourStory owner launch playbook
Draft operational record for a Netherlands-based personal hobby project. Updated 22 December 2026. **Keep the beta owner-only and use dummy records until launch gates are verified.** This is not a legal opinion or a compliance certificate.

## Decisions and evidence so far
| Item | Status |
| --- | --- |
| Operator | Julie Janssen, personal hobby project in the Netherlands; no separate registered company claimed |
| Contact | jourhelp@icloud.com selected; Julie confirmed she can monitor both email and in-app moderation. Timely reply delivery still needs a controlled dry run. |
| Age policy | 18+, self-declaration (not proof of age); do not collect ID copies by default |
| Audience | Initially owner-private; no real-data testers until the applicable safeguards are ready |
| Provider | ChatGPT Sites for verified visitor identity and Cloudflare-backed runtime, D1 database and R2 media storage |
| Processor contract | [Sites Terms](https://openai.com/policies/chatgpt-sites-terms/) and [Sites DPA](https://openai.com/policies/chatgpt-sites-data-processing-addendum/), including section 4.1 transfer safeguards; verify the exact agreement applicable to the owner's account and actual provider facts |
| Automated cleanup | Local Worker scheduled-handler tests pass; independent hosted scheduling has **not** been configured |
| Support hours | Owner confirmed she can monitor both email and moderation; response coverage and backup plan to be established, no 24/7 promise |
| Monetization | No payment features or advertising presently built into JourStory; reassess business and other legal obligations if economic activity begins |

Before public launch: review [KVK's business criteria](https://www.kvk.nl/starten/moet-ik-mijn-bedrijf-inschrijven-bij-kvk/) against actual facts, determine what correspondence/public disclosure details apply (don't publish a home address without understanding requirements), verify storage/log/backup and transfer specifics with host, establish staffing and escalation, and seek qualified Dutch privacy/legal review. The [AP guidance](https://autoriteitpersoonsgegevens.nl/themas/basis-avg/avg-algemeen/verantwoordingsplicht) and [ACM guidance](https://www.acm.nl/nl/digitale-economie/online-diensten-aanbieden/tussenhandeldiensten) explain responsibilities; see the full [launch checklist](EU-LAUNCH-CHECKLIST.md). Applicability of the DSA also depends on the nature of the service and its economic activity, not merely its title or audience.

## Processing inventory (draft to verify before use)
Don't store real reports, raw logs, credentials or identity documents in this public Git repository. Keep accountable records privately, restrict access and use dummy examples for tests.

| Processing | Data and purpose | Proposed basis | Access / retention |
| --- | --- | --- | --- |
| Account | Sign-in ID, public ID, handle, display name, bio, color, 18+ confirmation, acceptance timestamp/version | Art. 6(1)(b) only insofar as necessary to provide the requested account; safeguards assess 6(1)(f) | Owner + authenticated user as appropriate; profile public only to beta members; until account erasure or justified restriction |
| Posts/stories & engagement | Text, image, alt, comments, likes, follows, bookmarks, timestamps | 6(1)(b) for requested core functionality | Audience within beta, private bookmarks; account/content deletion; stories hidden at 24h |
| Safety | Reports, reporter/target identifiers, reason, review, decisions and appeals | 6(1)(f) subject to documented balancing; 6(1)(c) for actual legal obligation | Owner-only review; retain only necessary evidence, time limits and lawful holds |
| Technical security | Hosting authentication, session, routing and security logs; app sends no analytics | 6(1)(f)/6(1)(b) as applicable, establish provider roles | Provider and limited administrators; confirm actual TTL, log and backup periods |
| Optional device setting | Low-stimulation preference if requested | Assess consent/necessary-storage exception; optional opt-in is implemented | Local device; user can remove |

Do not solicit special-category information or let reports recreate sensitive material. Establish a lawful basis and an applicable Art. 9 condition before permitting it; have a qualified privacy adviser assess incidental disclosures and safety evidence. Identify applicable Art. 10 safeguards for allegations of offences. Document balancing, minimization, international transfers, DPIA screening and any required DPIA before real-data processing; see [AP DPIA guidance](https://autoriteitpersoonsgegevens.nl/nl/onderwerpen/avg-europese-privacywetgeving/data-protection-impact-assessment-dpia).

## Moderation desk — working routine
This is a proposed process, **not an assertion that staffing or email delivery has been verified**.

1. Open JourStory as the owner. Create your own account while the service is still owner-only; the first profile receives moderator access. Use strong MFA on your sign-in and email accounts.
2. In Moderation → Legal notice & review desk, check illegal-content notices, reports and appeals. Check both this queue and the contact inbox on a realistic recurring schedule; arrange backup cover or pause registration when unavailable.
3. For each notice, note receipt time and reference, exact electronic location, scope of reported issue, and whether urgent. If contact information is provided, send an acknowledgement without undue delay. The app produces an on-screen reference but **does not automatically send email**.
4. Assess the actual content, relevant rules and applicable law, avoid assumptions, restrict only what is justified and record the reason. Use the existing moderation reason and appeal controls. If a credible threat to someone's life or safety triggers urgent obligations, follow the applicable authority reporting procedure; do not repost harmful material or unnecessarily copy private information. Use 112 for immediate danger.
5. Explain the decision and review options to the reporter where contact is supplied and to the affected account through the relevant decision tool; do not reveal reporter identity to the affected user. Record delivery status and time. On appeal, conduct a fresh human assessment. Restore wrongly restricted content if still available and lawful.
6. For suspected underage access, pause/restrict access through the private Site's membership controls, record minimum facts and allow correction/review. Avoid asking to upload ID or sensitive details by default.
7. Record only the case reference, relevant facts and decision grounds; protect access and avoid unnecessary screenshots. Confine lawful holds to the necessary information; review when no longer necessary.
8. Test all of this with synthetic text and a controlled contact mailbox before public launch. Decide whether an additional human contact form is required; ensure nonmembers can actually access the reporting route when the public service is eventually opened.

### Copy-ready acknowledgement (send only when actually reviewing a real report)
Subject: JourStory report [reference]

Thank you for contacting JourStory. Your report [reference] has been received and is awaiting human review. We will assess the location and explanation you provided. Please do not send copies of potentially illegal or private material. We will communicate the outcome and available review options after the decision. For an immediate emergency, contact local emergency services.

### Copy-ready decision
Subject: JourStory review outcome [reference]

We reviewed your report on [date]. Decision: [action taken or no action]. Reason: [specific facts, applicable policy/legal basis, scope and duration where relevant]. If you disagree with the decision, you may request further review through the relevant JourStory control or by contacting jourhelp@icloud.com. Where applicable, you may also use lawful external remedies. We do not disclose the private identity of other participants.

### Copy-ready Dutch acknowledgement
Onderwerp: JourStory-melding [kenmerk]

Bedankt voor je melding. Melding [kenmerk] is ontvangen en wacht op menselijke beoordeling. We beoordelen de opgegeven vindplaats en toelichting. Stuur geen kopieën van mogelijk illegale of privé-inhoud. Na het besluit informeren we je over de uitkomst en de mogelijkheden voor herbeoordeling. Neem bij direct gevaar contact op met de hulpdiensten.

### Copy-ready Dutch decision
Onderwerp: Uitkomst JourStory-melding [kenmerk]

We hebben je melding op [datum] beoordeeld. Besluit: [actie of geen actie]. Reden: [specifieke feiten, toepasselijke regel of wettelijke grondslag, omvang en eventuele duur]. Bij onenigheid kun je via JourStory of jourhelp@icloud.com om herbeoordeling vragen. Waar van toepassing kun je ook gebruik maken van wettelijke externe rechtsmiddelen. We delen geen privé-identiteit van andere betrokkenen.

## Account privacy request workflow
- Acknowledge and log a minimal reference/date privately. Verify the requesting identity proportionately; do not make blanket ID scans mandatory.
- Use Settings data export and delete controls where appropriate; export returns account data and authorized image links, not a complete downloadable media archive. For a full access or portability request, arrange any further applicable material and secure delivery; consider others' rights.
- Handle correction, access, restriction, erasure, objection and portability where applicable. Log response and exceptions where lawful. Normally respond within one month under the GDPR; notify appropriately if a lawful extension is needed.
- Never send other members' personal details to a requester without evaluating authorization and legal basis.
- Verify retention and backups separately; account deletion on JourStory does not delete the user's ChatGPT account.
- If a security incident occurs, contain it and preserve minimal necessary evidence, document all breaches, assess risk, notify the AP within the applicable GDPR timeframe where required and promptly notify affected people when high risk. Refer to [AP breach guidance](https://autoriteitpersoonsgegevens.nl/themas/beveiliging/datalekken/datalek-dit-moet-u-doen).

## Retention and deletion
- Live story visibility is server-enforced to 24h. A private media link stops working on expiry. Screenshots or external copies are beyond the service's control.
- On-access cleanup removes expired database rows and queues associated images for deletion. User-initiated deletions and avatar replacements also queue files; storage errors leave a durable retry record.
- Owner Moderation → Legal notice & review desk → Run retention cleanup performs a bounded scan of old orphaned image objects and drains queued file deletions; Cleanup status shows last full run, expired rows, queued images, and errors without displaying image keys. The synthetic scheduled-handler test proves the code path, **not** a deployed schedule.
- The full scan examines at most 100 storage objects per invocation and saves the cursor to continue. Only recognized app image keys at least 24h old that have no live record are queued. Deleted media remains inaccessible while awaiting cleanup. A daily or more frequent unattended invocation must be verified, with an appropriate capacity and failure alert before public launch.
- Closed legal notices are currently pruned after 180 days from review, internal resolved reports after 180 days from creation. These are implementation defaults and must be checked for purpose, appeals, lawfulness and actual user notice before public launch. Open reports and moderation-decision/appeal records need a separately verified retention policy, including lawful holds.
- Confirm actual provider backup retention, session/log deletion, restored-backup erasure and orphan backlog before asserting deletion timelines.

## Dry run (dummy data only)
Record date, pass/fail, evidence (no real personal data) and next action for each:
1. Owner retains administrator controls. Another synthetic visitor cannot access owner-only APIs.
2. Signed-out visitor cannot access protected member posts/photos; actual beta denies outsiders. Test nonmember report access on the proposed public setup before launch.
3. Create, report and restrict a synthetic post. Check reason delivery, appeal and restoration. Verify email acknowledgement/decision delivery with controlled mailbox and authorization.
4. Create an image story, verify server timestamp and expiry link denial. Simulate storage outage; row must disappear, queue persists, and retries succeed when recovered.
5. Verify an old unreferenced test image is cleaned, fresh uploads and live referenced images survive.
6. Test account deletion, export, hidden-post removal, manual cleanup/status, unauthorized requests and restore/deletion behavior after a backup.
7. Inspect cookies, local storage and authentication in actual signed-out/signed-in sessions. No optional setting before consent; withdrawal works. Identify provider cookies and lifetimes.
8. Confirm real background job invocations while the site is idle, check results, address errors and test alerting. A local scheduled-handler invocation alone is insufficient.
9. Confirm owner status and contact routes, finalize dual-language notices and retention information using verified data, review DSA applicability, DPIA and legal safeguards. Only then consider a controlled real-data beta and eventual public launch.

## Release controls and background retention (v5)
The production app now defaults to closed registration even if the Site's sharing setting is changed. Existing members and the already established administrator remain able to sign in. The native Site remains owner-private until an explicit, reviewed audience change. A public landing page with registration closed can be reviewed separately; it is not an open social-network release.

### Private beta cleanup
- The private service endpoint is only enabled while the entire Site is confirmed owner-private by the platform and new registration is disabled. The authorized scheduled maintenance task must verify those conditions on each run and use the fresh Sites service credential only with the exact Site. The credential is never included in source, a task prompt, a public workflow or browser code.
- The maintenance endpoint performs due-only cleanup, with bounded scanning, an atomic lease and a minimum interval for service requests. It returns counts, never reports' text, personal identifiers or object keys. It can notify the owner when there are unreconciled reports/appeals or repeated cleanup errors.
- Before changing Site audience or allowing new registrations, disable JOURSTORY_PRIVATE_CLEANUP, redeploy, and verify the private-only maintenance route is denied. Stop the private automation. Do not rely on the private Site gateway once sharing becomes public.

### Public production cleanup (prepared, not enabled by default)
The GitHub workflow `.github/workflows/retention-maintenance.yml` is dormant until the repository variable JOURSTORY_MAINTENANCE_URL equals the exact public endpoint https://jourstory.nl/api/maintenance-job. It requests a short-lived GitHub OIDC identity; the Worker verifies its cryptographic signature against GitHub's official keys and restricts repository ID, owner ID, specific main-branch workflow, audience, issuer, expiration and allowed event. Public maintenance also requires JOURSTORY_PUBLIC_CLEANUP=1. It returns aggregate results only. Tests verify rejection of forged signatures/wrong repository, branch, identity and expired tokens. No shared long-lived key is stored in GitHub or source.

Prior to opening registration, confirm the public custom domain, verify delivery of actual signed workflow calls (and error monitoring), and watch for delays or the documented [GitHub schedule inactivity limit](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule). Public repository schedules can be disabled after 60 days without activity; maintain a separate alert and replacement schedule/host if necessary. A passing local JWT test does not establish a working public schedule.

### Owner's practical launch checklist
- [x] Personal operator identified and contact selected.
- [x] Age gate, clear cookie/storage choice with direct withdrawal, sign-in explanation, owner-only moderation and privacy controls.
- [x] Registration lock; verified synthetic rejection of new accounts when closed.
- [x] Retryable media deletion and orphan detection tests; authenticate and bound cleanup.
- [ ] Verify periodic private cleanup arrives unattended and record the time; migrate to verified public cleanup before changing registration.
- [x] Owner confirmed she can monitor the designated email and moderation queue.\n- [ ] Exercise nonmember reporting, receipt and decision delivery and review. Draft buttons help prepare messages, never send them automatically.
- [ ] Document actual provider cookies/retention and international transfers; complete risk/legal review, determine disclosures and business/DSA applicability and any required address/other contact route.
- [ ] Review security with independent personnel, complete DPIA screening and any required DPIA, and test restricted launch with synthetic accounts before accepting real members.
- [ ] Explicit owner decision to open registration only after the remaining applicable launch checks are done.

**22 December 2026 follow-up:** Owner confirmed monitoring both the designated contact inbox and the Moderation queue. The private maintenance service completed one live authorized run (no errors, queued files or open cases); a six-hour scheduled check has been created. Later scheduled executions are still to be verified. No auto-email responses are sent, and public signup remains closed.