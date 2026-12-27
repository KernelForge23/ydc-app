# Ripple

**News tells you what happened. Ripple shows what it means for you, and proves it.**

A bakery owner in Pune reads that ships can't pass the Strait of Hormuz. Will cooking oil cost more? Will packaging? The news rarely says, and a chatbot may sound sure without showing why.

Ripple takes a news event and a small business, and draws a map of how one could affect the other. Every link in the map is checked against web sources. You can open the exact quote behind it, see what speaks against it, and see which links nobody could prove.

**Try it:** [ydc-app.vercel.app](https://ydc-app.vercel.app). The saved example is open to everyone. Live runs and questions need an access code.
<!-- SCREENSHOT: add ![Ripple's map of the Hormuz disruption for a bakery](public/screenshot.png) here -->

## How it works

1. **Find the event.** Ripple searches for recent reports and writes a short summary. If nobody reported the event, it stops. If the news says the opposite of what you typed, it follows the news and tells you.
2. **Propose the links.** Gemini suggests how the event could reach the things your business buys. At this point nothing counts as proven.
3. **Look for evidence.** For each link, Ripple searches the web and opens the pages. Gemini picks quotes, and code checks that each one is on its page word for word. If a link finds no support, Ripple searches once more in other words.
4. **Look for the opposite.** A separate search looks for facts against every link, such as a tax cut or falling prices.
5. **Score and label.** Code gives each link a score and one of four labels.
6. **Suggest what to do.** You get up to three small steps for this week, based only on links that have evidence.

Results appear as they arrive, usually starting within five seconds.

You can also ask a question about any link, see listed companies that face similar costs, and try a percentage change on your own costs. That calculator uses only your numbers and is not a forecast.

## What each You.com API does

| API | Its job in Ripple |
|---|---|
| **Search** | Finds reports on the event, evidence for each link, and the stock code of each company |
| **Extract** | Opens the pages, so that quotes can be checked against the full text |
| **Research** | Looks for facts that weaken the links |
| **Finance Research** | Finds companies listed in India that face the same costs |
| **Answer** | Answers your questions about a link |

Ripple's own steps also use Google Gemini, to propose links, pick quotes and write suggestions.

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
- **Some events give thin maps.** A test on US tariffs and Indian textiles left five of six links unproven.
- **Company cards don't always appear.** They came up in two of four test runs. Each one holds an exact quote.
- **Answers to questions come from You.com** and are not checked by Ripple. An answer without sources is marked as unsourced.
- **Ripple works best for businesses in India**, because it searches Indian sources first.

## Built with

Next.js, React, TypeScript, Tailwind CSS, Zod and Vitest, with the You.com APIs and Google Gemini.

<!-- TEAM: add "Built by ... at Hack the Flame 2.0" here -->

Based on public sources. Not financial advice.
