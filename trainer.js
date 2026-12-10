// 311 typeahead trainer: train the same model as model.json, entirely in the
// browser (or Node). Dependency-free ES module. Nothing is uploaded anywhere:
// parsing, training, evaluation and export all happen on the caller's device.
//
// Recipe (mirrors TRAINING.md): split by unique description 90/10, prefix
// augmentation across length buckets, canonical service-name prefixes, ~20%
// typo corruption, char_wb TF-IDF (3-5 grams, min_df 2, sublinear, L2),
// SGD log-loss (softmax) 3 epochs, prune to top-2000 features per class,
// export in the exact format typeahead.js predict() consumes.
import { loadModel, predict, ngrams } from "./typeahead.js";

const BUCKETS = [[3, 4], [5, 7], [8, 12], [13, 20], [21, 35]];
export const BUCKET_NAMES = ["3-4", "5-7", "8-12", "13-20", "21-35", "full"];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const yieldNow = () => new Promise(r => setTimeout(r, 0));

// ---------- parsing ----------
export function parseCSV(text) {
  const firstLine = text.slice(0, text.indexOf("\n") || text.length);
  const delim = ["\t", ";", ","].sort((a, b) =>
    firstLine.split(b).length - firstLine.split(a).length)[0];
  const rows = [];
  let row = [], field = "", inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === delim) { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some(c => c.trim() !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some(c => c.trim() !== "")) rows.push(row);
  if (!rows.length) throw new Error("CSV appears to be empty.");

  const header = rows[0].map(h => h.trim().toLowerCase());
  const find = pats => {
    for (const p of pats) {
      const i = header.findIndex(h => p.test(h));
      if (i >= 0) return i;
    }
    return -1;
  };
  let svcCol = find([/^service(_?name|_?type)?$/, /service/, /category/, /sr_?type/,
                     /request_?type/, /complaint_?type/, /^type$/]);
  let descCol = find([/^description$/, /description/, /details?/, /summary/,
                      /notes?/, /text/, /request(?!_?type)/]);
  let dataRows = rows.slice(1);
  if (svcCol < 0 || descCol < 0 || svcCol === descCol) {
    // No recognisable header: assume first two columns are service, description.
    svcCol = 0; descCol = 1; dataRows = rows;
    if (rows[0].length < 2) throw new Error("CSV needs at least two columns: service and description.");
  }
  const out = [];
  for (const r of dataRows) {
    const service = (r[svcCol] || "").trim();
    const description = (r[descCol] || "").trim();
    if (service && description) out.push({ service, description });
  }
  if (!out.length) throw new Error("No usable rows found. Expected a service/category column and a description/text column.");
  return { rows: out, serviceColumn: header[svcCol] || "column 1", descriptionColumn: header[descCol] || "column 2" };
}

export function parseOpen311(text) {
  const data = JSON.parse(text);
  const services = Array.isArray(data) ? data : (data.services || []);
  if (!services.length) throw new Error("No services found. Expected an Open311 services.json array.");
  const rows = [];
  for (const s of services) {
    const name = (s.service_name || s.name || "").trim();
    if (!name) continue;
    const texts = new Set();
    if (s.description) texts.add(String(s.description).trim());
    if (s.keywords) String(s.keywords).split(/[,;]/).forEach(k => k.trim() && texts.add(k.trim()));
    texts.add(name);
    for (const t of texts) if (t) rows.push({ service: name, description: t });
  }
  if (!rows.length) throw new Error("Open311 file contained no named services.");
  return { rows, open311: true };
}

// ---------- augmentation ----------
function corrupt(text, rng) {
  if (text.length < 4) return text;
  const i = 1 + Math.floor(rng() * (text.length - 2));
  const kind = rng();
  if (kind < 0.4) return text.slice(0, i) + text.slice(i + 1);            // delete
  if (kind < 0.7) return text.slice(0, i) + text[i + 1] + text[i] + text.slice(i + 2); // swap
  return text.slice(0, i) + text[i] + text.slice(i);                       // duplicate
}

function prefixExamples(description, rng) {
  const out = [];
  for (const [lo, hi] of BUCKETS) {
    if (description.length < lo) break;
    const len = Math.min(description.length, lo + Math.floor(rng() * (hi - lo + 1)));
    out.push(description.slice(0, len));
  }
  out.push(description);
  return out;
}

const ASPECT_KEYWORDS = [
  ["sanitation_waste", /trash|garbage|recycl|waste|dump|litter|leaf|leaves|bin|cart/],
  ["streets_roads", /pothole|street|road|pavement|asphalt|crack/],
  ["street_lighting", /street ?light|light ?out|lamp/],
  ["traffic_signals_signs", /traffic|signal|sign|stop ?sign|crosswalk/],
  ["parking_vehicles", /parking|vehicle|car |abandoned auto/],
  ["water_sewer_drains", /water|sewer|drain|flood|leak|hydrant/],
  ["sidewalks", /sidewalk|curb|walkway/],
  ["parks_trees", /park|tree|branch|grass|playground/],
  ["pests_animals", /animal|dog|cat|rat|pest|raccoon|dead animal/],
  ["noise", /noise|loud|bark/],
  ["housing_building", /building|housing|code|property|violation/],
  ["permits_construction", /permit|construction|inspection/],
  ["public_safety", /graffiti|vandal|safety|hazard/],
  ["environment_air", /odor|smell|air|smoke|pollution/],
  ["snow_ice", /snow|ice|plow/],
];
function aspectFor(service) {
  const s = service.toLowerCase();
  for (const [aspect, re] of ASPECT_KEYWORDS) if (re.test(s)) return aspect;
  return "other_unmapped";
}

// ---------- training ----------
export async function trainModel(inputRows, opts = {}, onProgress = () => {}) {
  const t0 = Date.now();
  const rng = mulberry32(opts.seed ?? 42);
  const city = opts.city || "your-city";
  const report = { caps: [] };

  // Clean + dedupe by unique (service, normalized description)
  const seen = new Set(); let rows = [];
  for (const r of inputRows) {
    const service = String(r.service || "").trim();
    const description = String(r.description || "").trim().replace(/\s+/g, " ");
    if (!service || description.length < 3) continue;
    const key = service + "\u0000" + description.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key); rows.push({ service, description });
  }
  const svcCounts = new Map();
  for (const r of rows) svcCounts.set(r.service, (svcCounts.get(r.service) || 0) + 1);
  const services = [...svcCounts.keys()].sort((a, b) => svcCounts.get(b) - svcCounts.get(a));
  if (services.length < 2) throw new Error("Need at least 2 distinct services to train a typeahead model.");
  const labelId = new Map(services.map((s, i) => [s, i]));
  const C = services.length;

  // Caps so big CSVs still train in well under a minute in a browser tab.
  const MAX_DESCRIPTIONS = 30000, MAX_PER_CLASS = 2000;
  const perClass = new Map();
  rows = rows.filter(r => {
    const n = (perClass.get(r.service) || 0) + 1; perClass.set(r.service, n);
    return n <= MAX_PER_CLASS;
  });
  if (rows.length > MAX_DESCRIPTIONS) {
    for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
    rows = rows.slice(0, MAX_DESCRIPTIONS);
    report.caps.push(`Descriptions capped at ${MAX_DESCRIPTIONS.toLocaleString()} (random sample) so training stays fast in-browser.`);
  }
  report.descriptions = rows.length; report.services = C;
  onProgress(0.05, `Parsed ${rows.length.toLocaleString()} unique descriptions across ${C} services`);

  // Split by unique description, stratified, 90/10
  const train = [], holdout = [];
  const byService = new Map(services.map(s => [s, []]));
  for (const r of rows) byService.get(r.service).push(r);
  for (const list of byService.values()) {
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    const nHold = list.length >= 10 ? Math.max(1, Math.round(list.length * 0.1)) : 0;
    holdout.push(...list.slice(0, nHold)); train.push(...list.slice(nHold));
  }
  report.trainDescriptions = train.length; report.holdoutDescriptions = holdout.length;

  // Prefix augmentation
  const MAX_PREFIXES = Math.min(180000, Math.max(60000, Math.floor(12000000 / C)));
  let examples = [];
  for (const r of train) {
    for (const p of prefixExamples(r.description, rng))
      examples.push({ text: p, y: labelId.get(r.service) });
  }
  // Canonical service-name prefixes (repeated: small corpora need the help,
  // and residents often type the official name)
  const NAME_REPEAT = 3;
  for (const s of services)
    for (let rep = 0; rep < NAME_REPEAT; rep++)
      for (let len = 3; len <= s.length; len++)
        examples.push({ text: s.slice(0, len), y: labelId.get(s) });
  if (examples.length > MAX_PREFIXES) {
    for (let i = examples.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [examples[i], examples[j]] = [examples[j], examples[i]]; }
    examples = examples.slice(0, MAX_PREFIXES);
    report.caps.push(`Training prefixes capped at ${MAX_PREFIXES.toLocaleString()}.`);
  }
  for (const ex of examples) if (rng() < 0.2) ex.text = corrupt(ex.text, rng);
  report.trainPrefixes = examples.length;
  onProgress(0.15, `Built ${examples.length.toLocaleString()} training prefixes (with ~20% typos)`);
  await yieldNow();

  // Vocabulary: document frequency over prefix examples
  const df = new Map(), tfTotal = new Map();
  const exampleGrams = new Array(examples.length);
  for (let i = 0; i < examples.length; i++) {
    const grams = ngrams(examples[i].text);
    exampleGrams[i] = grams;
    const uniq = new Set(grams);
    for (const g of uniq) df.set(g, (df.get(g) || 0) + 1);
    for (const g of grams) tfTotal.set(g, (tfTotal.get(g) || 0) + 1);
    if (i % 40000 === 39999) { onProgress(0.15 + 0.15 * i / examples.length, "Building vocabulary…"); await yieldNow(); }
  }
  const maxFeatures = Math.min(80000, Math.max(8000, Math.floor(8000000 / C)));
  let vocab = [...df.keys()].filter(g => df.get(g) >= 2);
  if (vocab.length > maxFeatures) {
    vocab.sort((a, b) => tfTotal.get(b) - tfTotal.get(a));
    vocab = vocab.slice(0, maxFeatures);
    report.caps.push(`Vocabulary capped at ${maxFeatures.toLocaleString()} features.`);
  }
  vocab.sort();
  const vocabIndex = new Map(vocab.map((g, i) => [g, i]));
  const V = vocab.length, N = examples.length;
  const idf = vocab.map(g => Math.log((1 + N) / (1 + df.get(g))) + 1);
  report.features = V;
  onProgress(0.35, `Vocabulary: ${V.toLocaleString()} character n-grams`);
  await yieldNow();

  // Vectorize (sparse, sublinear tf, L2 norm)
  const X = new Array(N);
  for (let i = 0; i < N; i++) {
    const counts = new Map();
    for (const g of exampleGrams[i]) {
      const j = vocabIndex.get(g);
      if (j !== undefined) counts.set(j, (counts.get(j) || 0) + 1);
    }
    const idx = [], val = []; let norm = 0;
    for (const [j, c] of counts) {
      const v = (1 + Math.log(c)) * idf[j];
      idx.push(j); val.push(v); norm += v * v;
    }
    norm = Math.sqrt(norm) || 1;
    for (let k = 0; k < val.length; k++) val[k] /= norm;
    X[i] = { idx, val, y: examples[i].y };
  }
  exampleGrams.length = 0;
  onProgress(0.45, "Vectorized training prefixes");
  await yieldNow();

  // SGD log-loss (multiclass softmax), 3 epochs, shuffled
  const W = new Float32Array(C * V);
  const bias = new Float64Array(C);
  const alpha = 1e-5, EPOCHS = 3;
  const order = [...Array(N).keys()];
  const scores = new Float64Array(C);
  let step = 0;
  for (let epoch = 0; epoch < EPOCHS; epoch++) {
    for (let i = N - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    for (let oi = 0; oi < N; oi++) {
      const ex = X[order[oi]];
      const eta = 0.5 / (1 + step * 0.00005); step++;
      for (let c = 0; c < C; c++) scores[c] = bias[c];
      for (let k = 0; k < ex.idx.length; k++) {
        const base = ex.idx[k] * C, v = ex.val[k];
        for (let c = 0; c < C; c++) scores[c] += W[base + c] * v;
      }
      let max = -Infinity;
      for (let c = 0; c < C; c++) if (scores[c] > max) max = scores[c];
      let total = 0;
      for (let c = 0; c < C; c++) { scores[c] = Math.exp(scores[c] - max); total += scores[c]; }
      const decay = 1 - eta * alpha;
      for (let c = 0; c < C; c++) {
        const grad = scores[c] / total - (c === ex.y ? 1 : 0);
        if (Math.abs(grad) < 1e-4) continue; // negligible gradient; keeps big CSVs fast
        const g = eta * grad;
        for (let k = 0; k < ex.idx.length; k++) {
          const j = ex.idx[k] * C + c;
          W[j] = W[j] * decay - g * ex.val[k];
        }
        bias[c] -= g;
      }
      if (oi % 20000 === 19999) {
        onProgress(0.45 + 0.4 * (epoch + oi / N) / EPOCHS,
          `Training… epoch ${epoch + 1} of ${EPOCHS}`);
        await yieldNow();
      }
    }
  }
  onProgress(0.87, "Pruning to top-2,000 features per service…");
  await yieldNow();

  // Prune + export in the exact model.json format
  const K = Math.min(2000, V);
  const keep = new Set(); const pairs = [];
  for (let c = 0; c < C; c++) {
    const abs = new Float32Array(V);
    for (let j = 0; j < V; j++) abs[j] = Math.abs(W[j * C + c]);
    const sorted = Float32Array.from(abs).sort();
    const threshold = sorted[V - K];
    const idx = [];
    for (let j = 0; j < V && idx.length < K; j++) if (abs[j] > threshold) idx.push(j);
    for (let j = 0; j < V && idx.length < K; j++) if (abs[j] === threshold) idx.push(j);
    pairs.push(idx); idx.forEach(j => keep.add(j));
  }
  const kept = [...keep].sort((a, b) => a - b);
  const pos = new Map(kept.map((j, i) => [j, i]));
  const model = {
    format: "311-typeahead-tfidf-lr/v1",
    config: { analyzer: "char_wb", ngram_range: [3, 5], sublinear_tf: true, norm: "l2",
              lowercase: true, prune_top_k_per_class: K, full_features: V,
              trained_in_browser: true },
    labels: services.map(s => ({ city, service: s, aspect: aspectFor(s) })),
    vocab: kept.map(j => vocab[j]),
    idf: kept.map(j => Math.round(idf[j] * 10000) / 10000),
    coef: pairs.map((idx, c) => idx.map(j => [pos.get(j), Math.round(W[j * C + c] * 10000) / 10000])),
    intercept: [...bias].map(v => Math.round(v * 10000) / 10000),
  };
  report.modelBytes = new Blob([JSON.stringify(model)]).size;
  report.keptFeatures = kept.length;

  // Honest eval: exported model on held-out descriptions' prefixes
  onProgress(0.93, "Scoring the exported model on held-out descriptions…");
  await yieldNow();
  const loaded = loadModel(model);
  const bucketStats = BUCKET_NAMES.map(() => ({ n: 0, r1: 0, r3: 0 }));
  let evalN = 0;
  const MAX_EVAL = 20000;
  outer:
  for (const r of holdout) {
    const texts = [];
    for (const [lo, hi] of BUCKETS) {
      if (r.description.length < lo) break;
      texts.push(r.description.slice(0, Math.min(r.description.length, Math.round((lo + hi) / 2))));
    }
    texts.push(r.description);
    for (let b = 0; b < texts.length; b++) {
      const top = predict(loaded, texts[b], city, 3);
      const st = bucketStats[b]; st.n++;
      if (top[0] && top[0].service === r.service) st.r1++;
      if (top.some(t => t.service === r.service)) st.r3++;
      if (++evalN >= MAX_EVAL) break outer;
    }
  }
  report.holdout = bucketStats.map((st, i) => ({
    bucket: BUCKET_NAMES[i], n: st.n,
    r1: st.n ? st.r1 / st.n : null, r3: st.n ? st.r3 / st.n : null,
  }));
  const tot = bucketStats.reduce((a, s) => ({ n: a.n + s.n, r1: a.r1 + s.r1, r3: a.r3 + s.r3 }), { n: 0, r1: 0, r3: 0 });
  report.holdoutOverall = tot.n ? { n: tot.n, r1: tot.r1 / tot.n, r3: tot.r3 / tot.n } : null;
  report.seconds = (Date.now() - t0) / 1000;
  onProgress(1, "Done");
  return { model, report };
}
