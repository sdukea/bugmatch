# Bug Match: Codegeist 2026 submission (draft)

> Paste each section into the matching Devpost field. Lines in `> quotes` are notes for us; delete them before submitting.

**Name:** Bug Match

**Tagline:** Customers find out it's a known bug, and when it will be fixed, before they file the ticket.

**Category:** Apps for Business Teams (support teams)

> The rules list "support" under Business Teams. Software Teams ("issue triage") also fits; Atlassian can move a project between categories anyway.

**Bonus prizes:** Best Agents (Rovo) · Best app with Atlassian MCP

> Both verified: the Rovo agent on the site (18 Dec), and the MCP tools from an external OAuth client (20 Dec): list, all three calls, and the error paths.

---

## Inspiration

Engineering teams already track their known bugs in Jira. Support customers can't see any of that. So every customer who hits the same bug files a new ticket, waits, and asks "any update?", and a support agent searches engineering's backlog by hand to answer.

We measured how often this happens on Atlassian's own public bug trackers (Jira Cloud, Jira Service Management Cloud, Confluence Cloud). Their bugs carry a "Support reference count" field that counts the support tickets linked to each bug. Across about 7,600 bugs from 2025–26, **63–66% of those support tickets arrived after the bug was already known**, and the top 10% of bugs drew 42–48% of them. Most of the repeat work lands on a few bugs that engineering already has in hand.

## What it does

Bug Match connects a Jira Service Management portal to the engineering space where the bugs live.

1. **Before the customer files.** On the portal, the customer describes the problem in a few words. Bug Match shows up to three known bugs, each with a customer-safe title, its status, the planned fix version and date, and how many other customers reported it.
2. **"This is my problem."** The request arrives already linked to that bug. Nobody has to search the backlog.
3. **After filing.** The request page shows the live fix status ("Fix planned for 4.2 (1 Jan 2027)", then "Fix released").
4. **When the fix ships.** Engineering releases the fix version as usual. Bug Match posts a public comment on every linked request saying the fix is out, once per request.
5. **For agents and engineers.** An issue panel explains why a request matched (the shared words), or suggests bugs with a one-click Link. On the bug itself, engineers see who is waiting, grouped by customer organisation.
6. **In Rovo and over MCP.** Three actions (`find-known-bug`, `get-fix-status`, `link-request-to-bug`) power a Bug Match Rovo agent. They are also exposed as MCP tools, so a support agent's own AI tools can ask "is this a known bug, and when is it fixed?"
7. **Setup in minutes.** An admin page with setup checks, settings (which spaces, an optional JQL filter, a customer-safe title field) and one-click demo data. The demo data's version dates are set relative to the day you load it.

## How it fits the "context" theme

The context a customer is missing is engineering's work context: whether the bug is known, and where its fix stands. Bug Match makes that context reachable for the customer, for the support agent and for Rovo, without exposing anything internal.

## How we built it

- **Forge, UI Kit, Node 24 runtime. Runs on Atlassian: no external services, no egress, no LLM calls.**
- **Modules:**
  - Portal: `jiraServiceManagement:portalRequestCreatePropertyPanel` (suggestions while the customer types) and `portalRequestDetailPanel` (fix status on the request).
  - Jira: `jira:issuePanel` (agent and engineer views) and `jira:adminPage` (setup).
  - Triggers: `avi:jira:created:issue` and `avi:jira:updated:issue` (linking) and `avi:jira:released:version` (release notices).
  - Rovo and MCP: `rovo:agent`, three `action` modules, `rovo:mcp`, plus `app.rovo` metadata.
- **Matching engine:** deterministic and explainable. It scores IDF-weighted word overlap between the customer's words and each bug's title, with light stemming and stop words. It reports coverage from 0 to 1 and the exact matched words. The product area (component) is a soft boost; version is never used as a filter.
- **Customer safety:** portal resolvers return a reduced projection of each bug: title, status, fix version and date, waiting count. Customers never see descriptions, comments, assignees or internal fields. If summaries are too internal, admins can point the title at a custom field, and bugs without a value are never shown. The request-page panel reads the link from the customer's own request on the server.
- **Permissions:** agent, engineer and Rovo actions run as the user (`asUser`). Only the portal and the triggers run as the app.
- **Tests:** 19 unit tests (`npm test`) for the engine and the formatting rules, plus a replay harness (`npm run eval`) over real duplicate reports.

## Challenges we ran into

- **Our first design was wrong, and testing showed it.** The first version asked customers adaptive questions (component, version) chosen to narrow the list fastest. We replayed 272 real duplicate bug reports from six public Jira trackers: Jira Cloud, JSM Cloud, Confluence Cloud, Moodle, Kafka and Spark. Filtering on the answers kept the right bug only 39% of the time (46% for a fixed form). The version question did most of the damage, because people hit the same bug on versions the original report doesn't list. Ranking by the reporter's own words put the right bug in the top 5 in 62% of cases with the shipped engine, so we rebuilt around that.
- **The portal panel can't block Send.** The customer's pick is saved with the request as a property, and a trigger creates the link after the request exists. Linking is idempotent, so edits and retries never duplicate links.
- **Organisations were empty.** JSM leaves a request's Organizations field blank when it's raised on a customer's behalf. The engineer view falls back to the organisations each customer belongs to.

## Accomplishments we're proud of

- Every claim in this write-up was measured on public data, including the one that killed our first design.
- The whole loop works end to end on a real site: suggestion → linked request → live status → release notice → Rovo answer.
- Nothing leaves the customer's Atlassian site, and every match comes with the words that caused it.

## What we learned

A clever matching method (adaptive questions) lost to a plain one (ranking by the customer's own words) once we tested it on real reports. Replay real data before you build the clever version.

## Limits (stated plainly)

- Matching uses bug titles only. Bugs with vague summaries match poorly.
- At the default threshold, suggestions also appear for about half of requests that aren't duplicates. Customers can ignore them ("None of these"), and the threshold is a setting we plan to tune.
- The replay used duplicate reports written by reporters on public trackers, not portal customers. Real portal wording may differ.
- The Customer Service Management portal doesn't support Forge panels yet. Bug Match works on the Jira Service Management portal.

## What's next

- Tune the suggestion threshold on more replay data and on real portal traffic.
- Use the bug description as a second matching signal.
- Notify customers when a planned fix date slips, not only when it ships.

## Built with

`forge` · `ui-kit` · `jira-service-management` · `jira` · `rovo` · `mcp` · `javascript` · `node.js`

---

## Testing instructions for judges

1. Install Bug Match with the installation link on a site with **Jira and Jira Service Management** and approve the scopes. You need one Jira space for bugs and one JSM space with a portal.
2. Open **Jira settings → Apps → Bug Match**. Enter the bug space key and the support space key, click **Save settings**, and check that every **Setup check** is ✅.
3. Click **Load demo data**. It creates 20 example bugs with versions dated from today, 5 demo customers in 3 organisations, and 4 requests already waiting on the CSV export bug, all labelled `bugmatch-demo`. It's safe to run again, and it resets version 4.2 to unreleased.
4. **Portal:** open the support portal and pick a request type whose form you can send. Under **Is this a known problem?**, type `export keeps failing on large reports`. Pick **This is my problem** and send the request.
5. **Request page:** it shows **Known problem** with the planned fix.
6. **Jira:** open the CSV export bug in the bug space and open the **Bug Match** panel (the apps button at the top of the issue). It lists the waiting requests by organisation.
7. **Release:** release version 4.2 in the bug space. Within a minute, each linked request gets a public comment that the fix shipped, and the request page shows **Fix released**. The admin page's **Recent activity** shows how many customers were told.
8. **Rovo:** open Rovo chat, switch to the **Bug Match** agent and ask: *"A customer's CSV export keeps failing. Is this a known bug?"*
9. **MCP:** a site or org admin turns the tools on in Atlassian Administration → Apps → Sites → *your site* → **Connected apps** → Bug Match → **Enable tools** (off by default). Then connect any MCP client to `https://mcp.atlassian.com/forge/0fa689f9-43d5-40b4-8586-2a4642eb6499` and sign in. For Claude Code: `claude mcp add --transport http bugmatch https://mcp.atlassian.com/forge/0fa689f9-43d5-40b4-8586-2a4642eb6499`, then `/mcp`. The repo also has a no-dependency client: `node scripts/mcp/sign-in.mjs`, then `node scripts/mcp/client.mjs list`.


## Bonus write-ups

**Best Agents (Rovo).** The Bug Match agent (`rovo:agent`) is grounded in three actions that other agents can also call: `find-known-bug` (ranked matches with status, fix, customers waiting, match strength and matched words), `get-fix-status` (takes a bug key or a request key; for a request it follows the link and leaves that request out of the waiting count) and `link-request-to-bug` (UPDATE, used only after the user confirms both keys). The agent's prompt forbids inventing bugs, dates or counts, and all three actions run with the user's own Jira permissions.

**Best app with Atlassian MCP.** The same three actions are exposed through `rovo:mcp`, with `app.rovo` metadata (tag, description, keywords) already declared for the 5 January 2027 requirement. A support engineer working in an MCP-capable assistant can check whether a customer report is a known bug and when its fix ships, using the same deterministic matcher as the portal. We tested it from outside Atlassian with a plain OAuth 2.1 client (dynamic registration + PKCE, included in the repo as `scripts/mcp/`). `tools/list` returns the three tools with their inputs. `find-known-bug` ranks the right bug with its matched words, `get-fix-status` works from a bug key or a request key, and `link-request-to-bug` is idempotent and rejects keys from the wrong spaces. Calls take 1–4 seconds.
