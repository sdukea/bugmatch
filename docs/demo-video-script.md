# Bug Match: demo video script (draft)

**Target length:** about 4 minutes. The hard limit is under 5 minutes; judges don't have to watch past 5:00.
**Format:** public YouTube video. Screen recording with a voiceover. No copyrighted music. No logos or trademarks other than Atlassian's own products.
**What judges score here (Presentation):** does the video show the project working end to end, what problem it solves, who it's for, and why it matters. The Technical criterion also penalises "a single hardcoded demo path", so the script shows the matcher on a second, unrehearsed problem and on a request that matches nothing.

## Before recording

1. **Reset the demo:** Jira settings → Apps → Bug Match → **Load demo data**. This puts version 4.2 back to unreleased and moves the dates forward.
2. **Pick a request type you can send.** On the demo site, "Report a bug" has a required field with no options, so either remove that field or use "Report a security issue".
3. **Close ENGS-35** (the earlier test request), or leave it and say "6 other customers".
4. **Open these tabs in order, so there's no loading on camera:**
   1. The portal create form.
   2. The CSV export bug in Jira (TD-1) with the Bug Match panel open.
   3. The 4.2 release page.
   4. Rovo chat with the Bug Match agent selected.
   5. The admin page.
5. **Browser:** zoom to 125% and hide the bookmarks bar. Check that no personal email is visible: the portal's "Raise this request on behalf of" field shows the signed-in account, so crop or blur it.
6. **Fill the form fields beforehand** (summary, description), so on camera you only use the Bug Match box.

## Script

| Time | Screen | Voiceover |
|---|---|---|
| **0:00–0:25** | **Hook.** Title card: "Bug Match". Then the portal form, empty. | "Your engineering team already knows about this bug. Your customer doesn't. So they file a ticket, wait, and ask 'any update?'. On Atlassian's own public bug trackers, about two-thirds of the support tickets linked to a bug arrived after that bug was already known. Bug Match tells customers before they file." |
| **0:25–0:40** | **Who it's for.** Stay on the portal. | "Bug Match is a Forge app for support teams on Jira Service Management whose engineers track bugs in Jira. It runs entirely on Atlassian: no external services, no LLM calls." |
| **0:40–1:25** | **The customer.** Type slowly in **Is this a known problem?**: `export keeps failing on large reports`. Suggestions appear. Hover the top card. | "The customer describes the problem in their own words. Bug Match ranks the engineering team's known bugs and shows the best matches: a customer-safe title, the status, the planned fix and date, and how many others have reported it. Customers never see internal descriptions or comments." |
| | Click **This is my problem**. The green confirmation appears. Click **Send**. | "They pick it and send the request as usual." |
| **1:25–1:45** | **Request page.** The new request: **Fix status: Known problem**, fix planned for 4.2. | "The request arrives already linked to the bug. On the request page the customer sees the live fix status. No 'any update?' ticket needed." |
| **1:45–2:05** | **It's not a script.** Back on the portal, clear the box and type `login keeps looping back to sign in`. A different bug appears ("SSO login loops…"). Then type `please add a dark mode`: "No known problem matches yet." | "It isn't a canned answer. A different problem finds a different bug, and something that isn't a known bug gets no suggestion." |
| **2:05–2:45** | **Engineering.** TD-1 → **Bug Match** panel: the waiting requests table grouped by organisation (Acme, Globex, Initech). | "Engineers see who's waiting on each bug, grouped by customer organisation, which is a priority signal they never had in the backlog." |
| | Open a demo request (e.g. ENGS-31) → **Bug Match** panel: "Linked to this known bug" and the shared words. | "Support agents see why a request matched, with the words it shared, or get suggestions with a one-click Link for requests that came in by email." |
| **2:45–3:20** | **The fix ships.** 4.2 release page → **Release** (ignore unresolved items, untick release notes). Switch to the customer's request and refresh: a public comment "Good news: the fix … shipped in version 4.2", and the panel shows **Fix released**. | "When engineering releases the fix version, Bug Match tells every waiting customer, once, on their own request. Nobody has to remember who asked." |
| **3:20–3:50** | **Rovo.** Rovo chat with the Bug Match agent. Ask: *"A customer's CSV export keeps failing. Is this a known bug?"* Then: *"When will the fix for ENGS-31 ship?"* | "The same matching runs as Rovo actions. Agents can ask the Bug Match agent in plain language, and the actions are also exposed over MCP for other AI tools. Every answer comes from the same deterministic matcher, with the user's own permissions." |
| **3:50–4:10** | **Setup.** The admin page: setup checks all ✅, settings, Load demo data, Recent activity showing "Release notice: 4.2: N customers told". | "Setup takes a minute: choose the bug space and the support space, the checks confirm it works, and a demo data button lets you try everything." |
| **4:10–4:30** | **Why it works.** Simple card with two numbers. | "We tested the design on 272 real duplicate reports from six public Jira trackers. Asking customers questions and filtering kept the right bug only 39 to 46 percent of the time. Ranking by their own words put it in the top five 62 percent of the time. So that's what Bug Match does." |
| **4:30–4:40** | Closing card: "Bug Match: known bugs, visible before the ticket." | "Bug Match. Customers find out it's a known bug, and when it'll be fixed, before they file." |

## Notes

- **Speaking pace:** about 140 words a minute. The voiceover is about 520 words, which fits in 4:40 with pauses. Cut the Setup scene first if the take runs long.
- **Numbers:** "about two-thirds" is the 63–66% measure; say it that way rather than quoting decimals. "62 percent" is the top-5 result of the shipped engine on the 272-case replay.
- **The release step posts real public comments** on every linked demo request. Run **Load demo data** afterwards to reset 4.2 for another take. The earlier comments stay on the requests.
- **If something loads slowly,** cut it in editing rather than re-recording. Don't speed up the footage: judges want to see it work in real time.
- **Sample phrases are checked against the demo bugs:** "export keeps failing on large reports" finds the CSV bug (coverage 0.50), "login keeps looping back to sign in" finds the SSO bug (0.79), and "please add a dark mode" finds nothing. Try them once on the site before recording.
- **Captions:** upload the voiceover as captions on YouTube. It helps judges who watch muted.
