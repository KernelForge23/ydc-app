# Ripple

**News tells you what happened. Ripple shows what it means for you, and proves it.**

A bakery owner in Pune reads that ships can't pass the Strait of Hormuz. Will cooking oil cost more? Will packaging? The news rarely says, and a chatbot may sound sure without showing why.

Ripple takes a news event and a small business, and draws a map of how one could affect the other. Every link in the map is checked against web sources. You can open the exact quote behind it, see what speaks against it, and see which links nobody could prove.

**Try it:** [ydc-app.vercel.app](https://ydc-app.vercel.app). The saved example is open to everyone. Live runs and questions need an access code.

![Ripple's map of the Hormuz disruption for a bakery in Pune](public/screenshot.jpg)

## How it works

1. **Find the event.** Ripple searches for recent reports and writes a short summary. If nobody reported the event, it stops. If the news says the opposite of what you typed, it follows the news and tells you.
2. **Propose the links.** Gemini suggests how the event could reach the things your business buys. At this point nothing counts as proven.
3. **Look for evidence.** For each link, Ripple searches the web and opens the pages. Gemini picks quotes, and code checks that each one is on its page word for word. If a link finds no support, Ripple searches once more in other words.
4. **Look for the opposite.** A separate search looks for facts against every link, such as a tax cut or falling prices.
5. **Score and label.** Code gives each link a score and one of four labels.
6. **Suggest what to do.** You get up to three small steps for this week, based only on links that have evidence.

Results appear as they arrive, usually starting within five seconds.

You can also ask a question about any link, and see listed companies that face similar costs.

## What each You.com API does

| API | Its job in Ripple |
|---|---|
| **Search** | Finds reports on the event, evidence for each link, and the stock code of each company |
| **Extract** | Opens the pages, so that quotes can be checked against the full text |
| **Research** | Looks for facts that weaken the links |
| **Finance Research** | Finds companies listed in India that face the same costs |
| **Answer** | Answers your questions about a link |

Ripple's own steps also use Google Gemini, to propose links, pick quotes and write suggestions.

## Architecture

Ripple is a single Next.js (App Router) and TypeScript web app with no database. Every external API call runs on the server, API keys never reach the browser, and each run streams newline-delimited JSON events to the client as soon as each step finishes. A run lives only in browser memory until the page closes.

```mermaid
flowchart LR
    subgraph Browser["Browser (React client)"]
        Form["Event form\n(event, business, city, purchases)"]
        Saved["Saved example\n(data/bakery-run.json, offline)"]
        UI["Route Map, Evidence panel,\nActions, Company cards"]
        AskUI["Ask about this link"]
    end

    subgraph Server["Next.js server routes"]
        RippleRoute["POST /api/ripple\n(max 120s, engine limit 110s)"]
        AskRoute["POST /api/ask\n(max 30s)"]

        subgraph Engine["Engine pipeline (lib/ripple/run-engine.ts)"]
            S1["1. Find the event\n(follow news if opposite)"]
            S2["2. Propose links\n(max 12 links, 3 levels)"]
            S3["3. Gather & verify quotes\n(up to 4 links at once,\nretry once in other words)"]
            S4["4. Challenge each link\n(opposing evidence, 12 mo)"]
            S5["5. Score & label\n(pure code, no AI)"]
            S6["6. Write actions\n(never from unproven links)"]
            Comp["Company cards\n(runs in parallel, arrives last)"]
        end
    end

    subgraph External["External APIs"]
        YSearch["You.com Search"]
        YExtract["You.com Extract"]
        YResearch["You.com Research"]
        YFinance["You.com Finance Research"]
        YAnswer["You.com Answer"]
        Gemini["Google Gemini"]
    end

    Form -->|"x-ripple-code + RippleRequest"| RippleRoute
    Saved -->|"No API call or code"| UI
    RippleRoute --> S1
    S1 -->|"sources, summary, notices"| UI
    S1 --> S2
    S1 -.->|"parallel"| Comp
    S2 -->|"nodes + checking links"| UI
    S2 --> S3
    S2 -.->|"starts immediately"| S4
    S3 -->|"scored links"| S5
    S4 -->|"add opposing evidence"| S5
    S5 -->|"updated links"| UI
    S5 --> S6
    S6 -->|"actions"| UI
    Comp -->|"cards (arrives last)"| UI
    AskUI -->|"x-ripple-code + AskRequest"| AskRoute
    AskRoute -->|"AskAnswer (sourced or unsourced)"| AskUI

    S1 <--> YSearch
    S2 <--> Gemini
    S3 <--> YSearch
    S3 <--> YExtract
    S3 <--> Gemini
    S4 <--> YResearch
    S4 <--> YExtract
    S4 <--> Gemini
    S6 <--> Gemini
    Comp <--> YFinance
    Comp <--> YSearch
    AskRoute <--> YAnswer
```

### How the pipeline handles time and failures

Each step streams results independently, and a failed optional step adds a calm notice rather than discarding the rest of the map:

| Step | Limit / concurrency | If it fails or finds nothing |
|---|---|---|
| **1. Find the event** (`find-event.ts`) | Stops cleanly if too few reports | Stops and asks the user to reword the event |
| **2. Propose links** (`propose-links.ts`) | 2 attempts (`25 s`, then `15 s`); max 12 links, levels 0–3 | Stops and offers the saved example |
| **3. Gather & verify quotes** (`gather-evidence.ts`) | Up to 4 links at once; 3 pages/link; optional 2nd search within `30 s` | Marks that link **Unproven** |
| **4. Challenge each link** (`challenge.ts`) | Starts alongside step 3; merged once links have labels | Keeps existing labels and adds a "not challenged" notice |
| **5. Score and label** (`score.ts`) | Instant (pure deterministic TypeScript) | Covered by unit tests |
| **6. Write actions** (`write-actions.ts`) | `15 s` call; uses only non-unproven links | Shows the map without actions |
| **Company cards** (`companies.ts`) | Runs in parallel after step 1; `70 s` limit | Leaves the cards out |
| **Ask about a link** (`POST /api/ask`) | `30 s` route limit | Returns a clear error; never changes a link's label or score |

The whole `POST /api/ripple` run has an engine limit of `110 s` (route `maxDuration = 120`), and closing the tab or clicking **Stop** aborts all in-flight API calls.

### Shared streaming data format

`lib/ripple/types.ts` and `lib/ripple/schema.ts` (Zod) are the single contract shared by the server and browser. `POST /api/ripple` sends `text/plain; charset=utf-8` with **one JSON event per line** (`start`, `source`, `summary`, `node`, `link`, `action`, `company`, `notice`, `done`, `error`). Every item carries an `id`; receiving an item with the same `id` replaces it **in place**, so a link moves smoothly from `checking` → `supported` → `disputed` without moving boxes on the map.

| Object | What it holds |
|---|---|
| `RippleRequest` | Event, business type, city, and up to 5 purchases |
| `RippleNode` | One box on the map: label, level `0–3`, direction (`up`, `down`, `unclear`) |
| `RippleLink` | Claim joining two nodes, status label, score, 4-part score breakdown, evidence list |
| `Evidence` | Verified quote, stance (`supports` or `contradicts`), directness (`states` or `implies`), `sourceId` |
| `Source` | URL, title, publisher, date, source tier, and duplicate-copy `originId` |
| `Action` | One step for this week and the non-unproven `linkIds` it relies on |
| `CompanyCard` | Listed Indian company name, cost exposure, and `sourceIds` |
| `Notice` | Short note explaining anything missing, reworded, or unchallenged |

### Verifying quotes in code (`quote-check.ts`)

1. Fetch full page text via You.com **Extract**.
2. If Extract returns too little text, fall back to the passages You.com **Search** returned for that page.
3. Normalize both page text and quote (strip link markup, collapse whitespace, unify quote marks and dashes).
4. Keep the quote **only** if the normalized page text contains it word for word. Duplicate copies of the same story share an `originId` and count once in scoring.

### Where the code lives

| Path | Responsibility |
|---|---|
| `app/page.tsx`, `components/` | Start form, Route Map (desktop SVG + phone card list), evidence panel, actions, company cards, link Q&A |
| `app/api/ripple/route.ts` | Streams the 6-step engine pipeline as newline-delimited JSON |
| `app/api/ask/route.ts` | Answers one question about a selected link (refuses share/investing advice) |
| `lib/ripple/` | Shared types & Zod schemas, orchestration (`run-engine.ts`), quote check, scoring, actions, companies |
| `lib/you/` | One small wrapper per You.com API with HTTP handling and concurrency limiting |
| `lib/ai/` | Google Gemini calls, structured schemas, timeouts, and backup model fallback |
| `lib/client/` | Stream reader, immutable run reducer, deterministic map layout, saved-run loader, session-only access code |
| `lib/access.ts`, `lib/api-error.ts` | Access-code verification and structured API error responses |
| `data/bakery-run.json` | Real saved bakery run (opens offline with zero API calls or access code) |

### Safety built in

- **Server-only keys:** `YDC_API_KEY` and `GEMINI_API_KEY` stay in `.env.local` / Vercel settings and never enter browser bundles.
- **Access-code gate:** live runs and questions require `x-ripple-code` (stored only in browser `sessionStorage`), while the saved example stays open to everyone.
- **Untrusted web text:** page content is treated strictly as data, AI outputs are validated with Zod, all UI text renders as plain text, and source links allow only `http:` / `https:`.
- **Input & advice limits:** inputs are capped at 200 characters, share/investment questions are refused, and copy uses cautious wording ("may rise", never "will rise").

## How a link is scored

The AI never decides how strong a link is. Code adds up four things that anyone can check:

| Part | Points |
|---|---|
| Best source | Official 35, news 25, trade press 15, other 5 |
| Newest source | Within 30 days 25, within 90 days 15, within a year 5 |
| Independent sources | One 10, two 18, three or more 25 |
| Directness | The quote states the link 15, or only implies it 5 |

| Label | Meaning |
|---|---|
| **Supported** | 60 points or more |
| **Limited evidence** | Fewer than 60 points |
| **Disputed** | A quote from the last 12 months speaks against it |
| **Unproven** | We found no quote that supports it |

The score shows how good the evidence is. It is not the chance that something will happen.

## Run it on your computer

You need [Node.js](https://nodejs.org) 24 and two keys: one from [You.com](https://you.com/platform) and one from [Google AI Studio](https://aistudio.google.com/api-keys).

1. Download the code:

   ```bash
   git clone https://github.com/KernelForge23/ydc-app.git
   cd ydc-app
   ```

2. Install the packages:

   ```bash
   npm ci
   ```

3. Make your own settings file, then put your two keys in it:

   ```bash
   cp .env.example .env.local
   ```

4. Start the app, and open http://localhost:3000:

   ```bash
   npm run dev
   ```

A full run uses about $0.25 of You.com credit, or about $0.10 with `RIPPLE_COMPANIES=off`. On a public site, live runs need an access code, which you set as `RIPPLE_ACCESS_CODE`.

To check the code without spending anything:

```bash
npm test
npm run lint
npm run typecheck
```

You can also watch a run in the terminal while the app is running:

```bash
node --env-file=.env.local scripts/watch-run.mjs
```

## Test results

We stress-tested the engine on 26 December 2026 with fresh live runs.

| Check | Result |
|---|---|
| Quotes found again on their page | 43 of 45 |
| Bakery runs that found the September cut in edible oil import duty | 4 of 5 |
| Time to the first result | 2 to 5 seconds |
| Time to the full map | 13 to 71 seconds |
| Full runs without a crash | 10 of 10 |

Of the two missing quotes, one had been removed from its page, and we fixed the flaw that let it through. The other is on a site that blocks automatic reading, so we could not confirm it.

## Known limits

- **Two runs of the same event can give different maps**, because the news and the AI's suggestions change.
- **A real quote can still be a weak reason.** Code proves that the words are on the page. AI judges whether they fit the link, so open the source before you act.
- **Some links stay unproven.** In our last test of five events, that was 5 of 26 links.
- **Company cards don't always appear.** They came up in two of four test runs. Each one holds an exact quote.
- **Answers to questions come from You.com** and are not checked by Ripple. An answer without sources is marked as unsourced.
- **Ripple works best for businesses in India**, because it searches Indian sources first.

## Built with

Next.js, React, TypeScript, Tailwind CSS, Zod and Vitest, with the You.com APIs and Google Gemini.

Built by team **Tokens Khatam** at Hack the Flame 2.0: Aaditya Shah and Sumedh Shelgaonkar.

Based on public sources. Not financial advice.
