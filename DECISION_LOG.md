# Decision log

Data-backed decisions for the public demo package. Each entry: decision, evidence, date.

## P1 — Ship TF-IDF + LR, not the neural model (2026-12-10)

Decision: the public model is char_wb TF-IDF (3–5 grams) + logistic regression with city masking.
Evidence: in the 21-experiment research programme it beat fine-tuned MiniLM (0.4032 vs 0.3681 masked R@1), char-CNN, CANINE, fastText, and cross-encoder reranking (−9.95 points). It is also the only variant that exports to a browser-sized file with exact JS parity.
Status: shipped.

## P2 — Prune to top-2000 features per class (2026-12-10)

Decision: export keeps the top 2,000 features by |coefficient| per class (29,509 of 80,000 features), 2.73 MB raw / 0.91 MB gzipped.
Evidence: pruning sweep on the private holdout (city-masked R@1 / gz): K1000 0.3900/0.48MB, K1500 0.3945/0.71, K2000 0.3973/0.91, K3000 0.3995/1.38, K5000 0.4011/2.23, unpruned 0.4032. K2000 keeps 98.5% of full-model R@1 under 1 MB gzipped; K3000 buys +0.2 points for +52% size.
Status: shipped. Revisit if a pilot city wants the larger file.

## P3 — Holdout set stays private; no resident text published (2026-12-10)

Decision: publish model, code, aggregate scores, and training recipe only. No training or holdout descriptions in any public asset, including demo imagery.
Evidence: descriptions are resident/staff free text; redaction reduces but does not eliminate re-identification risk, and the holdout only stays a valid scoreboard while it is sealed. Aggregate scores carry the evidentiary weight without the exposure.
Status: standing rule.

## P4 — License: MIT code, CC BY 4.0 weights/docs, citation requested (2026-12-10)

Decision: code MIT; model weights and documentation CC BY 4.0. The only ask is a citation/reference (CITATION.cff).
Evidence: the goal is municipal adoption; attribution-only licensing removes procurement friction while keeping provenance. Cory's explicit direction.
Status: shipped.

## P5 — Aspect-first UI below 13 characters (2026-12-10)

Decision: the demo shows topic (aspect) chips while input is under 13 characters, alongside service suggestions.
Evidence: experiment (k): aspect Recall@1 at 3–4 chars 0.369 vs service 0.188 (+18.1 points); exported model aspect R@1 at 3–4 chars 0.4030. Short prefixes cannot reliably identify exact services (identifiability ceiling ~0.30 at 3–4 chars).
Status: shipped.

## P6 — Bring-your-own-city training in the browser (2026-12-10)

Decision: the demo's hero is in-browser training (`trainer.js`): CSV drop / Open311 paste / synthetic sample city, chunked async with progress, honest 90/10 unique-description holdout report, downloadable model.json in the identical export format.
Evidence: the pretrained two-city demo alone gave a visiting city nothing to adopt. Node verification on the synthetic sample (24 invented services, 3,600 template descriptions): holdout R@1 0.629 overall (0.147 at 3–4 chars, 0.897 at 13–20), 8/8 probe queries correct, model 767 KB. Caps (30k descriptions, 2k/service, 180k prefixes) keep large exports trainable in a tab; caps are stated in the UI and report.
Status: shipped.

## P7 — One-line embeddable widget (2026-12-10)

Decision: ship `<city311-typeahead>` (`widget.js`, shadow DOM, accessible combobox, `city311-select` event) as the adoption path; the demo's own pretrained section uses the same widget.
Evidence: adoption cost drops from "a project" to pasting two lines and hosting one static file; inference stays on the resident's device. Verified keyboard-only (type, ArrowDown/Up, Enter) on a bare test page in headless Chrome.
Status: shipped.

## P8 — Synthetic sample city, labeled everywhere (2026-12-10)

Decision: `sample-city.csv` is generated in-repo (`tools/generate-sample-city.mjs`, seeded) from invented Exampleton services and templates; labeled synthetic in UI, README and generator.
Evidence: P3 forbids publishing resident text; a try-it path still needs data. Synthetic scores are never presented as real-city performance.
Status: shipped.

## P9 — Colab notebook + tutorial on the live sites (2026-12-10)

Decision: ship `notebooks/train-your-city.ipynb` (Colab-ready, runs top-to-bottom on the synthetic sample city, then on a city's own CSV), a brief `TUTORIAL.md`, and the same tutorial as `tutorial.html` on GitHub Pages and in the HF Space bundle, linked from the demo hero.
Evidence: Cory asked for a notebook folks can use on Colab or similar, a brief tutorial, and the tutorial on the live sites. Notebook executed end-to-end locally on the synthetic sample (24 services, 3,600 descriptions): holdout R@1 0.6806 overall (0.1472 at 3-4 chars, 0.9722 at 13-20, 1.0000 full; synthetic template text, plumbing check not a performance claim), exported model.json 0.78 MB raw / 0.25 MB gzipped, parity check PASS (exported top-1 matches sklearn on all probe queries). No resident/holdout text in any new asset (P3).
Status: shipped.
