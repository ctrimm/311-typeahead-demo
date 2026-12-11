# 311 Typeahead — train it on your city, in your browser

**Try it:** https://ctrimm.github.io/311-typeahead-demo/ (also on Hugging Face Spaces: https://huggingface.co/spaces/ctrimm/311-typeahead-demo)

**Tutorial:** [TUTORIAL.md](TUTORIAL.md) · [tutorial page](https://ctrimm.github.io/311-typeahead-demo/tutorial.html) — the three paths (browser trainer, Colab notebook, embed widget) step by step.

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/ctrimm/311-typeahead-demo/blob/main/notebooks/train-your-city.ipynb) Train on your city's logs in a notebook: [notebooks/train-your-city.ipynb](notebooks/train-your-city.ipynb) — runs top to bottom on the synthetic sample city, then point it at your own CSV.

Drop a CSV of your city's past 311 requests into the demo page and it **trains a service typeahead model on your data, entirely in your browser** — parsing, training, held-out evaluation and inference are all client-side. **Your data never leaves the page.** You get an honest score report (10% of unique descriptions held out before training), a downloadable `model.json`, and a one-line embed for your site. No file handy? There's a clearly-labeled synthetic sample city (invented services, template-generated descriptions) and an Open311 `services.json` paste mode.

## Embed it in your site (one line)

```html
<script type="module" src="https://ctrimm.github.io/311-typeahead-demo/widget.js"></script>
<city311-typeahead model="https://YOUR-CITY.example/model.json" city="your-city"></city311-typeahead>
```

`<city311-typeahead>` is a dependency-free web component: accessible combobox (arrow keys, Enter, Escape, `aria-expanded`/`aria-activedescendant`), USWDS-inspired styling, shadow-DOM isolated, and it fires a `city311-select` event with `{service, city, aspect, prob}` when a resident picks a suggestion. Host your trained `model.json` anywhere static. Inference runs on the resident's device; no keystroke is sent anywhere. A bare-page test lives at `widget-test.html`.

## Bring your own city

- **CSV mode:** a service/category column + a description/text column (names auto-detected; quoted fields handled). Redact personal data first — nothing is uploaded, but good hygiene travels.
- **Open311 mode:** paste `services.json`; training uses service names, descriptions and keywords only. Weaker than real logs, and the report says so.
- **Recipe:** split by unique description 90/10, prefix augmentation across length buckets, canonical service-name prefixes, ~20% typo corruption, char_wb TF-IDF (3–5 grams, min_df 2, sublinear, L2), SGD log-loss 3 epochs, prune to top-2,000 features per service, export in the same `model.json` format the pretrained model uses. Stated caps keep a large export trainable in a tab: at most 30,000 descriptions sampled, 2,000 per service, 180,000 training prefixes. The full offline recipe is in [TRAINING.md](TRAINING.md); the in-browser trainer is `trainer.js` and runs in Node too (`node tools/verify-trainer.mjs`).

A small, open typeahead model for 311 services online: a resident types a partial request — "trash not pick", "street light ou" — and the system suggests the correct official service request types before they finish typing. The pretrained demo model (`model.json`, 2.73 MB, ~0.91 MB gzipped) loads once; every keystroke is scored locally by `typeahead.js`.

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

- Fastest path: train in your browser on the demo page, download `model.json`, paste the one-line embed above.
- Model weights + model card: https://huggingface.co/ctrimm/311-typeahead
- Train offline on your own 311 logs: [TRAINING.md](TRAINING.md)
- Self-host everything: `index.html` + `model.json` + `typeahead.js` + `trainer.js` + `widget.js` + `sample-city.csv` — any static host works.

## License and citation

Code is MIT ([LICENSE](LICENSE)). Model weights and documentation are CC BY 4.0 ([MODEL_LICENSE](MODEL_LICENSE)) — use them freely, just cite/reference this work. Citation metadata is in [CITATION.cff](CITATION.cff).

## Provenance

Built from the CivicTRACE audit of public 311 data (Bloomington uReport, PDDL/public domain; Louisville Metro311 open data), with all resident free text PII-redacted before training. Research decisions, including the pruning and licensing calls, are logged in [DECISION_LOG.md](DECISION_LOG.md).

Full project page: https://corytrimm.com/311-typeahead/
