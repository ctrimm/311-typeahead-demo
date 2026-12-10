// Node verification: train on the synthetic sample city, load exported model
// via typeahead.js, check sane top-1s. Run: node tools/verify-trainer.mjs
import fs from "fs";
import { parseCSV, parseOpen311, trainModel } from "../trainer.js";
import { loadModel, predict } from "../typeahead.js";

const csv = fs.readFileSync(new URL("../sample-city.csv", import.meta.url), "utf8");
const { rows, serviceColumn, descriptionColumn } = parseCSV(csv);
console.log("parsed", rows.length, "rows; columns:", serviceColumn, "/", descriptionColumn);
const t0 = Date.now();
const { model, report } = await trainModel(rows, { city: "exampleton" },
  (f, msg) => console.log((f * 100).toFixed(0) + "%", msg));
console.log("trained in", ((Date.now() - t0) / 1000).toFixed(1), "s");
console.log(JSON.stringify(report, null, 1));
const m = loadModel(model);
const probes = [
  ["pothole on maple", "Pothole Repair"],
  ["trash not pick", "Missed Trash Pickup"],
  ["street light ou", "Street Light Outage"],
  ["dog barking all", "Noise Complaint"],
  ["water leaking from", "Water Leak"],
  ["mattress dumped in alley", "Illegal Dumping"],
  ["snow not plow", "Snow and Ice Removal"],
  ["graffiti on the wall", "Graffiti Removal"],
];
let ok = 0;
for (const [q, want] of probes) {
  const top = predict(m, q, "exampleton", 3);
  const hit = top[0].service === want; ok += hit;
  console.log(hit ? "OK " : "MISS", JSON.stringify(q), "->", top.map(t => `${t.service} ${(t.prob * 100).toFixed(0)}%`).join(" | "));
}
const o311 = parseOpen311(JSON.stringify([
  { service_name: "Pothole Repair", description: "Report a pothole in the street", keywords: "pothole, road hole" },
  { service_name: "Missed Trash", description: "Trash was not collected", keywords: "garbage, bin" },
]));
console.log("open311 parse:", o311.rows.length, "rows from 2 services");
if (ok < probes.length - 1) { console.error("FAIL: probe accuracy", ok, "/", probes.length); process.exit(1); }
console.log("PASS", ok + "/" + probes.length, "probes; holdout R@1", report.holdoutOverall?.r1?.toFixed(4));
