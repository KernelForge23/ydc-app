// Asks one question about a link on your own computer and prints the answer with its sources.
//   node --env-file=.env.local scripts/ask.mjs "Has the import duty on edible oil changed recently?"
//   --claim "..." --city "..."   the link that the question is about
//   --port 3001                  when the app runs on another port
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    claim: { type: "string", default: "Higher import costs may increase your edible oil costs." },
    event: { type: "string", default: "Shipping disruption in the Strait of Hormuz" },
    city: { type: "string", default: "Pune" },
    port: { type: "string", default: "3000" },
  },
});
const { port, ...link } = values;
const code = process.env.RIPPLE_ACCESS_CODE?.trim();
const started = performance.now();

const response = await fetch(`http://localhost:${port}/api/ask`, {
  method: "POST",
  headers: { "Content-Type": "application/json", ...(code && { "x-ripple-code": code }) },
  body: JSON.stringify({ question: positionals.join(" "), ...link }),
}).catch(() => null);

if (!response) {
  console.log(`Nothing answers on port ${port}. Start the app first with: npm run dev`);
  process.exit(1);
}
const reply = await response.json().catch(() => ({}));
const seconds = ((performance.now() - started) / 1000).toFixed(1);
if (!response.ok) {
  console.log(`REFUSED (status ${response.status}, ${reply.error ?? "no reason"}): ${reply.message ?? ""}`);
  process.exit(1);
}
console.log(`${reply.text}\n\n${reply.sources.length === 0 ? "UNSOURCED" : "Sources:"} (${seconds} s)`);
for (const { title, url, excerpt } of reply.sources) {
  console.log(`- ${title}\n  ${url}${excerpt ? `\n  "${excerpt}"` : ""}`);
}
