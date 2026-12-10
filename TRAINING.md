# Train 311 Typeahead on your own city's logs

> **New here?** Start with the brief [TUTORIAL.md](TUTORIAL.md) (also as a [web page](https://ctrimm.github.io/311-typeahead-demo/tutorial.html)), or run the recipe in the [Colab notebook](https://colab.research.google.com/github/ctrimm/311-typeahead-demo/blob/main/notebooks/train-your-city.ipynb) (`notebooks/train-your-city.ipynb`).
>
> **Fastest path:** the demo page trains this exact recipe in your browser (`trainer.js`, dependency-free, also runs in Node) — drop a CSV, get a scored `model.json` and a one-line embed. This guide is the offline/full-control version of the same recipe.

This is the exact recipe behind the demo model. It is intentionally simple: character n-gram TF-IDF + logistic regression, trained on prefix-augmented historical requests, with city masking at inference. A city with a few tens of thousands of historical requests and a service taxonomy can reproduce it in an afternoon on a laptop.

## 1. Data you need

One row per historical service request:

| Field | Example | Notes |
|---|---|---|
| `city` | `louisville` | Slug for the jurisdiction. One city is fine; several can share a model. |
| `service_name` | `Litter Issue` | The official category the request was ultimately filed under. This is the label. |
| `description` | free text | What the resident (or call-taker) wrote. This is the training signal. |

Get the canonical service list from your Open311 `GET /services` endpoint if you have one — the labels should match what residents will actually pick.

Practical cleaning, from the reference build:

- Drop labels with fewer than ~200 examples; they can't be learned reliably and mostly add noise. (Reference: 77 labels kept, 34 dropped.)
- Drop generic/internal buckets ("Other", internal routing queues). They teach the model to suggest a dead end.
- Cap training descriptions per class (reference cap: 2,000/class) so a few huge categories don't drown the tail.

## 2. Redact PII first — non-negotiable

Descriptions contain names, addresses, phone numbers, license plates, and worse. Run every description through a PII/PHI redactor **before** it is stored, shared, or trained on, and never publish raw resident text. The reference build redacted with phi-redact (https://phiredact.com) before training and keeps its holdout set private. Your model weights will memorize some n-grams; redaction is what makes publishing them safe.

## 3. Split honestly

Split **by unique (label, normalized description)**, stratified 80/10/10 into train/val/test. Splitting by row leaks: staff templates repeat verbatim hundreds of times, and identical text in train and test inflates every score. Keep the test set private and untouched until final evaluation.

## 4. Prefix augmentation

Residents type prefixes, not full descriptions. For each training description, sample prefixes covering these length buckets (characters): **3–4, 5–7, 8–12, 13–20, 21–35**, plus the full text. Also add prefixes of the canonical service names themselves — residents often start typing the official name.

Then corrupt ~20% of the prefix examples with realistic typos (character swaps, deletions, insertions, keyboard-adjacent substitutions). In the reference programme, typo augmentation did not move aggregate scores much, but it costs nothing and protects the tail.

Reference scale: 93,735 training descriptions → 558,551 prefix examples.

## 5. Train

```python
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import SGDClassifier

vec = TfidfVectorizer(
    analyzer="char_wb",      # character n-grams within word boundaries
    ngram_range=(3, 5),
    min_df=2,
    max_features=80_000,
    sublinear_tf=True,
    lowercase=True,
)
X = vec.fit_transform(train_prefixes)

clf = SGDClassifier(
    loss="log_loss",         # logistic regression
    alpha=1e-5,
    max_iter=3,
)
clf.fit(X, train_label_ids)
```

Why char n-grams: prefixes end mid-word, and residents misspell. Character n-grams degrade gracefully on both; word features and subword transformers did worse in head-to-head tests on this task.

## 6. City masking at inference

If several cities share one model, restrict the softmax to the resident's city before ranking: compute scores for all labels, set other cities' scores to −∞, then softmax. This was worth +6.2 points of Recall@1 in the reference build — more than any model change. Single-city models get this for free.

## 7. Aspect (topic) layer

Map each service to a broad topic (sanitation_waste, streets_roads, noise, parking_vehicles, …). The reference taxonomy has 16–19 aspects; map yours by hand once — it takes an hour and pays off twice:

- **UI:** below ~13 typed characters, suggest topics, not services (+18 points at 3–4 chars). Derive topic scores by summing service probabilities within each topic; no second model needed.
- **Transfer:** topics are the layer that generalizes to a city with no training data. Leave-one-city-out topic Recall@1 was 0.23–0.33 in the reference build, while service-level transfer to unseen labels is impossible by construction.

## 8. Evaluate like you mean it

Report Recall@1/3/5 and MRR@10 on the private test prefixes:

- **Overall and per prefix-length bucket** (3–4, 5–7, 8–12, 13–20, 21+). Short-prefix behaviour is where typeahead lives or dies.
- **Per city**, never pooled only.
- **Against a dumb baseline** (trie/popularity over service names) in every bucket. If the model doesn't beat the trie everywhere, ship the trie.
- Know your ceiling: at 3–4 characters, identical prefixes often have different true labels; best-possible Recall@1 was ~0.30 in the reference data. Don't chase short-prefix gains past identifiability.

Expect roughly: R@1 ~0.24 at 3–4 chars rising to ~0.5+ past 21 chars, ~0.40 overall (city-masked), if your data resembles Bloomington/Louisville. Staff-written descriptions will inflate these numbers relative to real resident typing — say so wherever you publish them.

## 9. Prune and export for the browser

The full model (80k features × 77 classes) is ~53 MB — too big to ship to a browser. Keep only the **top-K features by |coefficient| per class**, drop vocabulary no class kept, and renormalize at inference over the pruned vocabulary. Measured trade-off (city-masked R@1 / gzipped size):

| K per class | R@1 | gz size |
|---:|---:|---:|
| 100 | 0.3329 | 0.06 MB |
| 300 | 0.3677 | 0.16 MB |
| 500 | 0.3803 | 0.25 MB |
| 1,000 | 0.3900 | 0.48 MB |
| 1,500 | 0.3945 | 0.71 MB |
| **2,000 (shipped)** | **0.3973** | **0.91 MB** |
| 3,000 | 0.3995 | 1.38 MB |
| 5,000 | 0.4011 | 2.23 MB |
| unpruned | 0.4032 | — |

Export format (`311-typeahead-tfidf-lr/v1`, see `model.json`):

```json
{
  "format": "311-typeahead-tfidf-lr/v1",
  "config": {"analyzer": "char_wb", "ngram_range": [3, 5], "sublinear_tf": true,
             "norm": "l2", "lowercase": true,
             "prune_top_k_per_class": 2000, "full_features": 80000},
  "labels": [{"city": "louisville", "service": "Litter Issue", "aspect": "sanitation_waste"}],
  "vocab": [" li", " lit", "..."],
  "idf": [9.0182],
  "coef": [[[vocab_index, weight]]],
  "intercept": [-5.5819]
}
```

`coef[c]` is a sparse list of `[vocab_index, weight]` pairs for class `c`. Inference (see `typeahead.js`, ~50 lines, no dependencies): lowercase, collapse whitespace, extract char_wb 3–5-grams (pad each word with spaces; a word shorter than the n-gram size contributes its padded form once), sublinear tf `1 + ln(count)`, multiply by idf, L2-normalize, dot with each class's sparse coefficients plus intercept, mask to the city, softmax.

**Parity-check your export** before shipping: run the JS and Python models over a few thousand test prefixes and require ~100% top-1 agreement. The reference export: 100% top-1/top-5, max probability difference 4.7e-6.

## 10. Pilot checklist

- [ ] PII redacted before storage/training; raw text never published
- [ ] Split by unique description; holdout private
- [ ] Beats trie/popularity baseline in every prefix bucket
- [ ] Scores reported per bucket and per city, with the synthetic-prefix caveat
- [ ] Topic suggestions below ~13 characters
- [ ] Export parity-checked; model file gzips to a size your residents' phones forgive
- [ ] Keystrokes scored on-device (or, if server-side, logged only with consent and a retention policy)

## Citation

If this recipe or the reference model helps your city, please cite it — see `CITATION.cff`.
