# Tutorial: get a 311 typeahead running for your city

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/ctrimm/311-typeahead-demo/blob/main/notebooks/train-your-city.ipynb)

A resident types a partial request — "trash not pick", "street light ou" — and your site suggests the correct official service types before they finish typing. This tutorial covers the three ways to get there, from fastest to most control. All three use the same recipe and produce the same `model.json` format: character n-gram TF-IDF + logistic regression, trained on prefix-augmented historical requests, pruned for the browser. The full recipe and evidence are in [TRAINING.md](TRAINING.md); the live demo is at https://ctrimm.github.io/311-typeahead-demo/ and this tutorial as a web page at https://ctrimm.github.io/311-typeahead-demo/tutorial.html.

## The three paths

| Path | Time | You need | Best for |
|---|---|---|---|
| 1. Browser trainer | ~5 minutes | A CSV export of past requests | First look, no installs, data never leaves the page |
| 2. Colab notebook | ~15 minutes | A Google account, or any Jupyter | Inspecting every step, bigger files, reproducible runs |
| 3. Embed widget | ~10 minutes | A trained `model.json` + a web page | Shipping it on your 311 site |

Most cities should do 1 to see their own scores, 2 if they want to adapt the recipe, then 3 to pilot.

## Path 1: train in your browser

1. Export past 311 requests to CSV — one row per request, with the official service/category it was filed under and the description text. Redact personal data first.
2. Open https://ctrimm.github.io/311-typeahead-demo/ and drop the CSV onto the page (or paste your Open311 `services.json`, or click the synthetic sample city to see the flow first). Column names are auto-detected. Parsing, training, evaluation and inference are all client-side — your data never leaves the page.
3. Read the score report: 10% of unique descriptions were held out before training, and the exported model is scored on their typed prefixes, per prefix-length bucket.
4. Type against your own services, download `model.json`, and copy the embed snippet (Path 3).

Stated caps keep a large export trainable in a tab: at most 30,000 descriptions sampled, 2,000 per service, 180,000 training prefixes. If your export is much bigger, or you want the caps lifted, use the notebook.

## Path 2: the Colab notebook

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/ctrimm/311-typeahead-demo/blob/main/notebooks/train-your-city.ipynb)

1. Click the badge. The notebook (`notebooks/train-your-city.ipynb`) runs top to bottom with no edits — Runtime, then Run all. With no changes it trains on the synthetic sample city ("Exampleton", 24 invented services, 3,600 template-generated descriptions) so you can verify the plumbing and see every output.
2. To train on your city, either uncomment the upload cell and pick your CSV (it stays inside your Colab runtime), or set `CSV_PATH`. The notebook also runs unchanged in JupyterLab or a local Jupyter.
3. Walk the cells: load and auto-detect columns; clean (drop tiny/generic services, cap per service); split 90/10 by unique description so staff templates cannot leak across the split; prefix augmentation across length buckets plus ~20% typo corruption; train; evaluate per bucket; prune to the top 2,000 features per service and export `model.json`; try probe queries; run the parity check, which requires the exported model's top-1 to match the sklearn pipeline's on every probe before you ship.
4. Download `model.json` from the last cell, then embed it (Path 3).

## Path 3: embed the widget

Host your `model.json` anywhere static (your site, GitHub Pages, a CDN), then paste two lines where the search box goes:

```html
<script type="module" src="https://ctrimm.github.io/311-typeahead-demo/widget.js"></script>
<city311-typeahead model="https://YOUR-CITY.example/model.json" city="your-city"></city311-typeahead>
```

`<city311-typeahead>` is a dependency-free web component: accessible combobox (arrow keys, Enter, Escape, `aria-expanded`/`aria-activedescendant`), USWDS-inspired styling, shadow-DOM isolated. It fires a `city311-select` event with `{service, city, aspect, prob}` when a resident picks a suggestion — wire that to your intake form. Inference runs on the resident's device; no keystroke is sent anywhere. Show topic (aspect) suggestions while the text is under about 13 characters and exact services after that; map your services to broad topics once by hand (TRAINING.md, section 7) and fill in the `aspect` field in `model.json`.

## What your CSV should look like

One row per historical request. Recognized column names include `service_name`/`service`/`category`/`sr_type` for the label and `description`/`text`/`details` for the free text, plus an optional `city` column if several jurisdictions share one model.

```csv
service_name,description
Missed Trash Pickup,"Trash not picked up on our street again this week"
Pothole Repair,"Big pothole near the corner, getting worse"
```

What good data looks like:

- **Volume:** a few hundred descriptions per service is a workable floor; thousands is better. Services with under ~20 examples are dropped by the notebook (the reference build, on a much larger corpus, dropped under ~200).
- **Labels match reality:** use the official service names residents will actually pick — your Open311 `GET /services` list is the canonical source.
- **Resident words beat staff words:** descriptions written by residents train the model residents need. Call-taker/staff-templated text still works, but scores will flatter you.
- **Drop dead ends:** generic buckets ("Other", internal routing queues) teach the model to suggest a dead end. Remove them before training.
- **Redact first, always:** names, addresses, phone numbers and plates live in descriptions. Run a PII redactor before storage or training, and never publish raw resident text. Model weights memorize some n-grams; redaction is what makes publishing them safe.

## Reading the evaluation

Both the browser trainer and the notebook hold out 10% of unique descriptions before training, then score the exported model on typed prefixes of the held-out text. Recall@1 is how often the correct service is suggested first; Recall@3/5 is how often it is in the top 3/5.

- **Read per bucket, not pooled.** At 3–4 characters even a perfect model caps out near 30% Recall@1 — identical prefixes often have different true labels. Expect roughly 0.24 at 3–4 chars rising to 0.5+ past 21 chars on real data resembling the reference cities; suggest topics early, exact services as they type.
- **Synthetic sample scores are template-easy.** The sample city's long-prefix numbers will look great and mean little. Judge the method on your own holdout.
- **Beat the dumb baseline.** Compare against a trie/popularity dropdown over service names in every bucket. If the model does not beat the trie everywhere, ship the trie.
- **Keep the holdout private and untouched** until final evaluation; it only stays an honest scoreboard while sealed.

## Caveats

Test prefixes are synthetic truncations of held-out descriptions, not real keystroke logs, so real typed queries will differ. Many reference descriptions are staff-written, which inflates scores relative to resident typing. The pretrained demo covers two cities, English only, and city masking assumes the resident's city is known at inference — usually free, since they are on your site. None of this blocks a pilot; all of it belongs in the pilot report.

## License and citation

Code is MIT; model weights and documentation are CC BY 4.0. Use them freely — just cite/reference this work (see `CITATION.cff`). Model card: https://huggingface.co/ctrimm/311-typeahead. Full recipe: [TRAINING.md](TRAINING.md).

Full project page: https://corytrimm.com/311-typeahead/
