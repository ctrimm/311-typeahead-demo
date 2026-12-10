// 311 typeahead inference: char_wb TF-IDF (3-5 grams, sublinear tf, L2 norm)
// + logistic regression, city-masked softmax. Replicates scikit-learn exactly.
export function loadModel(model) {
  const vocabIndex = new Map(model.vocab.map((g, i) => [g, i]));
  return { ...model, vocabIndex };
}
export function ngrams(text) {
  const doc = text.toLowerCase().replace(/\s+/g, " ");
  const out = [];
  for (const word of doc.split(" ")) {
    if (!word) continue;
    const w = " " + word + " ";
    for (let n = 3; n <= 5; n++) {
      let offset = 0;
      out.push(w.slice(offset, offset + n));
      while (offset + n < w.length) { offset++; out.push(w.slice(offset, offset + n)); }
      if (offset === 0) break; // short word counted once, as in sklearn
    }
  }
  return out;
}
export function predict(m, text, city, topK = 5) {
  const counts = new Map();
  for (const g of ngrams(text)) {
    const i = m.vocabIndex.get(g);
    if (i !== undefined) counts.set(i, (counts.get(i) || 0) + 1);
  }
  const x = new Map(); let norm = 0;
  for (const [i, c] of counts) {
    const v = (1 + Math.log(c)) * m.idf[i];
    x.set(i, v); norm += v * v;
  }
  norm = Math.sqrt(norm) || 1;
  const scores = m.labels.map((lab, c) => {
    if (city && lab.city !== city) return -Infinity;
    let s = m.intercept[c];
    for (const [j, w] of m.coef[c]) { const v = x.get(j); if (v !== undefined) s += w * (v / norm); }
    return s;
  });
  const max = Math.max(...scores.filter(Number.isFinite));
  const exps = scores.map(s => (Number.isFinite(s) ? Math.exp(s - max) : 0));
  const total = exps.reduce((a, b) => a + b, 0) || 1;
  return m.labels
    .map((lab, c) => ({ index: c, ...lab, prob: exps[c] / total }))
    .sort((a, b) => b.prob - a.prob)
    .slice(0, topK);
}
export function predictAspects(m, text, city, topK = 5) {
  const all = predict(m, text, city, m.labels.length);
  const byAspect = new Map();
  for (const r of all) byAspect.set(r.aspect, (byAspect.get(r.aspect) || 0) + r.prob);
  return [...byAspect.entries()].map(([aspect, prob]) => ({ aspect, prob }))
    .sort((a, b) => b.prob - a.prob).slice(0, topK);
}
