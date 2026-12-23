# Now Watching (manual, mutual-only)
This is **not a YouTube account connection or a live playback detector**. YouTube’s official Data API does not expose a consumer’s watch history or currently playing video. The first release intentionally avoids scraping, third-party embeds, OAuth scopes, external API calls and new paid services.

- Adults enable a persistent, optional mutual-only sharing preference in Settings or their own profile.
- Paste a permitted public YouTube link (including Shorts/live or youtu.be), optionally type a title, confirm the privacy notice and select 15/30/60 minutes. The canonical link contains only the video ID, never tracking or playlist parameters. A viewer chooses whether to open it on YouTube. Display explicitly says "Manually shared".
- The browser helper is a free unpacked MV3 Chrome/Edge extension. On the toolbar popup click it reads only the selected tab’s URL through the activeTab permission, identifies the current video link, and opens JourStory’s individual confirmation form. It has no history, cookies, storage, background worker, content scripts, credential access, or direct network API. It does not automatically observe subsequent videos or actual play/pause state.
- Mobile users paste/share a public link into the same form. Native YouTube app playback cannot be detected through an official API.
- Both members must be current, accepted adults, mutually approved followers, unblocked and opted in. Sensitive profiles cannot start a share or expose a current video. The protected teen environment cannot call these adult routes. All links default off, are scoped to one current row, and expire. Stopping/disabling deletes the current share; moderation/profile pause or deletion clears it. Periodic maintenance removes expired rows. There is no activity history, no provider account or access token, no external thumbnails, and no notification payload.
- A YouTube embedded player could be a future separately consented mode using official IFrame Player API playback events. Before enabling it, obtain an appropriate restricted YouTube Data API key, check the video’s embeddability/public/child-directed status, update privacy/consent and isolate the third-party player from account data. This requires owner setup and separate release testing; it is not silently enabled by this release.
- Rules remain unchanged. Do not share links that expose sensitive private data, unlisted/private videos or prohibited content.

Official references:
- https://developers.google.com/youtube/data/revision_history
- https://developers.google.com/youtube/terms/developer-policies
- https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions
