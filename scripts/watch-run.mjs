// Starts a live run on your own computer and prints each event as it arrives.
//   node --env-file=.env.local scripts/watch-run.mjs
//   node --env-file=.env.local scripts/watch-run.mjs --event "..." --business "..." --city "..." --buys "a, b"
//   --port 3001     when the app runs on another port
//   --wrong-code    to see a run being refused
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    event: { type: "string", default: "Shipping disruption in the Strait of Hormuz" },
    business: { type: "string", default: "Bakery" },
    city: { type: "string", default: "Pune" },
    buys: { type: "string", default: "Edible oil and fat, Flour, Butter, Sugar, Packaging" },
    port: { type: "string", default: "3000" },
    "wrong-code": { type: "boolean", default: false },
  },
});

const code = values["wrong-code"] ? "wrong" : process.env.RIPPLE_ACCESS_CODE?.trim();
const started = performance.now();
const seconds = () => `${((performance.now() - started) / 1000).toFixed(1).padStart(5)} s`;
const say = (kind, text) => console.log(`${seconds()}  ${kind.padEnd(9)}  ${text}`);

const labels = new Map();
const links = new Map();
const publishers = new Map();
const addresses = new Map();

const show = {
  start: () => say("start", `${values.event} | ${values.business} in ${values.city}`),
  source: ({ source }) => {
    publishers.set(source.id, source.publisher);
    addresses.set(source.id, source.url);
    say("source", `${source.publisher} (${source.tier}, ${source.publishedAt ?? "no date"}): ${source.title.slice(0, 80)}`);
  },
  summary: ({ text }) => say("summary", text),
  node: ({ node }) => {
    labels.set(node.id, node.label);
    say("box", `level ${node.level}: ${node.label}`);
  },
  link: ({ link }) => {
    links.set(link.id, link);
    const score = link.score === null ? "" : ` ${link.score}`;
    say(link.status + score, `${labels.get(link.from)} -> ${labels.get(link.to)}`);
    for (const { stance, quote, sourceId } of link.evidence) {
      console.log(`${" ".repeat(20)}${stance === "supports" ? "for" : "AGAINST"}: "${quote.slice(0, 160)}" (${publishers.get(sourceId)})`);
    }
  },
  action: ({ action }) => say("action", action.text),
  company: ({ company }) => {
    say("company", `${company.name}: "${company.exposure}"`);
    for (const id of company.sourceIds) console.log(`${" ".repeat(20)}source: ${addresses.get(id)}`);
  },
  notice: ({ notice }) => say("notice", notice.message),
  done: () => say("done", "The run finished."),
  error: ({ message }) => say("error", message),
};

const purchases = values.buys.split(",").map((item) => item.trim()).filter(Boolean);
const response = await fetch(`http://localhost:${values.port}/api/ripple`, {
  method: "POST",
  headers: { "Content-Type": "application/json", ...(code && { "x-ripple-code": code }) },
  body: JSON.stringify({ event: values.event, businessType: values.business, city: values.city, purchases }),
}).catch(() => null);

if (!response) {
  console.log(`Nothing answers on port ${values.port}. Start the app first with: npm run dev`);
  process.exit(1);
}
if (!response.ok) {
  const refusal = await response.json().catch(() => ({}));
  console.log(`REFUSED (status ${response.status}, ${refusal.error ?? "no reason"}): ${refusal.message ?? ""}`);
  process.exit(1);
}

let last = "";
let rest = "";
for await (const part of response.body.pipeThrough(new TextDecoderStream())) {
  const lines = (rest + part).split("\n");
  rest = lines.pop();
  for (const line of lines) {
    const event = JSON.parse(line);
    last = event.type;
    show[event.type]?.(event);
  }
}

const counts = Object.groupBy(links.values(), ({ status }) => status);
console.log(`\nTotal ${seconds().trim()}. Links: ${Object.entries(counts).map(([status, items]) => `${items.length} ${status}`).join(", ") || "none"}.`);
if (last !== "done") {
  console.log(last === "error" ? "The run ended with an error." : "The run broke off without a last event.");
  process.exit(1);
}
