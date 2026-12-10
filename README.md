# 311 Typeahead — public demo

A small, open typeahead model for 311 services online: a resident types a partial request — "trash not pick", "street light ou" — and the system suggests the correct official service request types before they finish typing.

**Try it:** https://ctrimm.github.io/311-typeahead-demo/ (also on Hugging Face Spaces: https://huggingface.co/spaces/CDT5058/311-typeahead-demo)

The demo runs **entirely in the browser**. The model (`model.json`, 2.73 MB, ~0.91 MB gzipped) loads once; every keystroke is scored locally by `typeahead.js`. No keystroke leaves the device.

## What the model is

Character n-gram TF-IDF + logistic regression — deliberately boring, because in a 21-experiment programme it beat a fine-tuned MiniLM, a char-CNN, CANINE, fastText, and a cross-encoder reranker (which was actively harmful). Two design choices do most of the work:

- **City masking.** The model is trained on Bloomington (43 services) + Louisville (34 services) jointly, but at inference the softmax is restricted to the resident's city. Telling the model the city was worth +6.2 points of Recall@1 — the single largest gain in the programme.
- **Aspect-first suggestions.** Below ~13 characters, suggesting a broad topic (sanitation, streets, noise…) beats suggesting an exact service by +18 points at 3–4 characters. The demo shows topic chips while the input is short.

The shipped model is pruned to the top 2,000 features per class (29,509 of the original 80,000 features survive). The JavaScript inference replicates scikit-learn exactly: parity against the Python model on 5,000 held-out prefixes was 100% top-1 and top-5 agreement, max probability difference 4.7e-6, ~5.4 ms/query in Node.

## Held-out scores

Evaluated on a private holdout set: 13,099 held-out descriptions, 77,890 prefixes, split by unique description so staff templates could not leak across splits. The holdout text is **not** published; these are the exported model's numbers on it, city-masked.

| Prefix length | Recall@1 | n |
|---|---:|---:|
| 3–4 chars | 0.2408 | 13,318 |
| 5–7 chars | 0.2695 | 13,065 |
| 8–12 chars | 0.3160 | 12,924 |
| 13–20 chars | 0.3684 | 13,197 |
| 21–35 chars | 0.5044 | 13,316 |
| 21+ chars (fuller text) | 0.7086 | 12,070 |
| **Overall** | **0.3973** (R@3 0.5550, R@5 0.6311) | 77,890 |

Per city (overall R@1): Bloomington 0.4274, Louisville 0.3794. Topic (aspect) Recall@1 derived from the same scores: 0.5235 overall, 0.4030 at 3–4 characters. The full unpruned model scores 0.4032; pruning to this size costs 0.6 points.

![Recall@1 by prefix length, with identifiability ceiling](docs/assets/buckets.gif)

![What actually moved the needle across 21 experiments](docs/assets/needle.gif)

## Caveats — read these before piloting

- **Synthetic-prefix evaluation.** Test prefixes are truncations of held-out descriptions, not real keystroke logs. Real typed queries will differ.
- **Staff-written text.** Many training descriptions are call-taker/staff-written or templated, not resident-typed. The model has partly learned how staff describe problems.
- **Two cities, English only.** 77 services across Bloomington, IN and Louisville, KY. It will not know your city's service names — train on your own logs (see [TRAINING.md](TRAINING.md)).
- **The city must be known** at inference for masking to work. In production that's usually free (the resident is on your city's site).
- **Short prefixes have a hard ceiling.** At 3–4 characters, identical prefixes frequently have different true labels; the best possible Recall@1 there is ~0.30. This model gets 0.24. Suggest topics early, services later.
- **No resident text is published here.** Training descriptions were PII-redacted before use and are not redistributed; the holdout set stays private.

## Use it in your city

- Model weights + model card: https://huggingface.co/CDT5058/311-typeahead
- Train the same model on your own 311 logs: [TRAINING.md](TRAINING.md)
- Embed the demo: `index.html` + `model.json` + `typeahead.js` are the whole thing — any static host works.

## License and citation

Code is MIT ([LICENSE](LICENSE)). Model weights and documentation are CC BY 4.0 ([MODEL_LICENSE](MODEL_LICENSE)) — use them freely, just cite/reference this work. Citation metadata is in [CITATION.cff](CITATION.cff).

## Provenance

Built from the CivicTRACE audit of public 311 data (Bloomington uReport, PDDL/public domain; Louisville Metro311 open data), with all resident free text PII-redacted before training. Research decisions, including the pruning and licensing calls, are logged in [DECISION_LOG.md](DECISION_LOG.md).
