
# Bug Match

**Customers find out it's a known bug, and when it will be fixed, before they file the ticket.**

Bug Match is a Forge app for Jira Service Management teams that support software. Engineering already tracks its known bugs in Jira, but customers can't see that, so they keep reporting the same problem and asking "any update?". Bug Match connects the customer portal to engineering's bugs:

1. **On the portal**, the customer describes the problem in a few words. Bug Match suggests up to three known bugs, each with its status, the planned fix version and date, and how many other customers reported it.
2. **"This is my problem"**: the request arrives already linked to the bug. Nobody has to search engineering's backlog by hand.
3. **On the request page**, the customer sees the live fix status.
4. **When engineering releases the fix version**, every linked customer gets a public comment saying it shipped.
5. **In Jira**, agents see why a request matched, or get suggestions with a one-click Link. Engineers see who is waiting on each bug, grouped by customer organisation.
6. **In Rovo and over MCP**, the same matching is available as actions: `find-known-bug`, `get-fix-status` and `link-request-to-bug`. A Bug Match Rovo agent uses them.

No language model decides anything. Matching is deterministic text ranking that runs inside Forge, with no data leaving the site.

## Why text matching, not questions

Each piece of the design was tested on public data:

- **The problem is real.** On Atlassian's own public bug tracker, 63–66% of the support tickets linked to a bug arrived after that bug was already known (about 7,600 bugs, 2025–26, from the "Support reference count" field).
- **Words beat forms.** We replayed 272 real duplicate reports from six public Jira trackers (Jira Cloud, JSM Cloud, Confluence Cloud, Moodle, Kafka, Spark). Asking about component and version, then filtering, kept the right bug only 39–46% of the time. Ranking by the reporter's own words put it in the top 5 in 62% of cases. Bug Match ranks by words and uses the product area only as a soft boost. It never filters by version, because people hit the same bug on versions the original report doesn't list.

Run `npm run eval -- <cases.json>` to replay the cases (`eval/replay.mjs`).

## Install

Requirements: Jira with **Jira Service Management**, plus a Jira space for engineering bugs.

1. Install the app from the installation link and approve the scopes.
2. Open **Jira settings → Apps → Bug Match**.
3. In **Settings**, enter the engineering space key (bugs) and the support space key (the JSM space whose portal customers use), then **Save**. Every check under **Setup checks** should be ✅.
4. Optional: click **Load demo data**. It creates 20 example bugs with fix versions dated from today, 5 customers in 3 organisations, and 4 requests already waiting on the CSV export bug, all labelled `bugmatch-demo`. It is safe to run again, and it resets version 4.2 to unreleased.

### Try it in 3 minutes (with demo data)

1. **Portal:** open the support space's portal and choose a request type whose form you can send. Bug Match shows on every request type, but a form with required fields that have no options can't be sent by anyone. Under **Is this a known problem?**, type `export keeps failing on large reports`. The CSV export bug appears with its fix date and "4 other customers have reported this". Click **This is my problem**, fill in the form and send it.
2. **Request page:** the new request shows **Known problem**, the status and the planned fix.
3. **Jira:** open bug TD-1 and the **Bug Match** panel. It lists the waiting customers by organisation, including yours.
4. **Release:** release version 4.2 in the engineering space. Within seconds, every linked request gets a public comment that the fix shipped.
5. **Rovo:** in Rovo chat, pick the **Bug Match** agent and ask *"A customer's CSV export keeps failing. Is this a known bug?"*

## Use the tools over MCP

The three actions are also MCP tools at `https://mcp.atlassian.com/forge/<app id>` (for the published app: `https://mcp.atlassian.com/forge/0fa689f9-43d5-40b4-8586-2a4642eb6499`). Sign-in is OAuth 2.1, limited to sites where the app is installed and its tools are enabled.

1. **Enable the tools** (site or org admin): Atlassian Administration → Apps → Sites → *your site* → **Connected apps** → Bug Match → **Expose tools to MCP-compatible apps** → **Enable tools**. It's off by default.
2. **Connect a client.** For Claude Code: `claude mcp add --transport http bugmatch https://mcp.atlassian.com/forge/0fa689f9-43d5-40b4-8586-2a4642eb6499`, then `/mcp` to sign in.
3. **Or check from the command line** with the bundled client (Node 20+, no dependencies):
   - `node scripts/mcp/sign-in.mjs` writes a consent URL to `scripts/mcp/auth-url.txt`. Open it, pick your site, accept.
   - `node scripts/mcp/client.mjs list` lists the tools.
   - `node scripts/mcp/client.mjs call find-known-bug '{"description":"export keeps failing on large reports"}'`

Tools run with the signed-in user's own Jira permissions.

## What customers can see

- Customers only ever see a bug's **title, status, fix version, date and waiting count**. They never see descriptions, comments, assignees or internal fields.
- The title defaults to the bug summary. If summaries are too internal, choose a custom text field under **What customers see as the bug's title**. Bugs without a value in that field are then never shown on the portal.
- The request page reads the link server-side from the customer's own request, so a customer only sees the bug their request is linked to.
- Agents, engineers and Rovo actions run with the user's own Jira permissions (`asUser`). Only the portal and the triggers act as the app.

## Settings

| Setting | Default | What it does |
|---|---|---|
| Engineering space key | `TD` | Where the known bugs live |
| Support space key | `ENGS` | The JSM space with the portal; the panel only appears on this portal |
| Keep fixed bugs matchable for | 30 days | Customers keep hitting a bug until they upgrade |
| Only match bugs where | none | Extra JQL, e.g. `issuetype = Bug AND labels != internal` |
| What customers see as the bug's title | Bug summary | Or a custom text field with a customer-safe title |
| Comment when the fix version is released | On | The release notice |

## How it's built

| Part | Forge module | Notes |
|---|---|---|
| Portal suggestions | `jiraServiceManagement:portalRequestCreatePropertyPanel` | UI Kit; resolver runs `asApp` over the engineering space; customer's pick saved as a request property |
| Customer fix status | `jiraServiceManagement:portalRequestDetailPanel` | Reads only the request's own link |
| Linking | trigger `avi:jira:created:issue`, `avi:jira:updated:issue` | Idempotent: checks existing links first |
| Release notice | trigger `avi:jira:released:version` | Public comment per linked request, once per version |
| Agent and engineer view | `jira:issuePanel` | Why it matched, or suggestions with Link; waiting customers by organisation |
| Setup | `jira:adminPage` | Settings, setup checks, demo data, activity log |
| Rovo | `rovo:agent`, `action` × 3 | `find-known-bug`, `get-fix-status`, `link-request-to-bug` |
| MCP | `rovo:mcp` | The same three actions as tools; `app.rovo` metadata declared |

- **Code:**
  - `src/lib/engine.js`: the matcher. Uses IDF-weighted word overlap, light stemming, a coverage threshold and a component boost.
  - `src/lib/format.js`: pure helpers.
  - `src/lib/jira.js`: Jira and JSM access.
  - `src/index.js`: resolvers, triggers and actions.
  - `src/frontend/*`: UI Kit screens.
- **Tests:** `npm test` (node:test, 16 tests).
- **Deploy your own copy:** run `forge register` (it gives the app a new id), then `forge deploy -e production` and `forge install -e production --product jira --site <your-site>.atlassian.net`. The demo site runs the production build.

## Limits

- Matching uses bug summaries (and the customer title). Bugs with vague summaries match poorly.
- The Customer Service Management portal doesn't support Forge yet. Bug Match works on the Jira Service Management portal.
- Customers can always send their request without picking a suggestion. Bug Match never blocks the form.
- The release notice comes from the app, so it's posted under the app's name ("Bug Match").
