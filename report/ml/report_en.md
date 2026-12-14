@FRONT Declaration and Acknowledgements

**Declaration of originality.** We declare that this report describes work carried out by the three members of Group 1, class E23TTNT01, for the Machine Learning course at the Posts and Telecommunications Institute of Technology. All experiments reported here were run by the group on the Tastoria code base. Numbers are taken from result files produced by our own scripts; where a number could not be traced to such a file, or where it rests on simulated data or proxy labels, the text says so. Public datasets, pretrained models and libraries are credited in the References.

**Acknowledgements.** We thank Dr. Nguyễn Xuân Đức for his guidance during the course, and the maintainers of the open datasets and libraries on which this work depends.

@FRONT Team Contributions

The work was divided so that each member owns one part of the system end to end, from data to deployed code and evaluation. Contributions are equal.

TABLE[contrib w=0.6,2.1,1.75,5.9,0.95]: Division of work and contribution share.
| No. | Student | Student ID | Main responsibilities | Share |
| 1 | Lê Duy Anh | B23DCCN026 | Mobile and web application (front end) completion; Module C (Cluster 5): health-constrained kitchen assistant, LLM router, server-side constraints, conversation memory, privacy design, intent-classifier training, LLM selection and end-to-end evaluation; slides and this report | 33.3% |
| 2 | Nguyễn Trung Nam | B23DCVT299 | Module A (Clusters 1–3): ingredient detection and counting, mushroom species safety gate, produce freshness, dish recognition, calorie and nutrient estimation, taste ranking, ingredient substitution, three-dish tray composition; dataset collection, cleaning and leakage audits; knowledge-base nutrient data | 33.3% |
| 3 | Phan Nguyễn Việt Dũng | B23DCCN210 | Backend services and database; Module B (Cluster 4): near-cookable dish ranking, simulated-pantry data generator, model-family comparison, NumPy serving with golden-file tests | 33.3% |

@FRONT Abstract

Families in Vietnam plan meals around what is in the refrigerator, share a three-dish tray (a main dish, a vegetable dish and a soup) and increasingly ask for health-aware advice. Public food datasets do not fit this setting: they label few Vietnamese ingredients, they assume single-plate Western meals, and they carry no interaction history for Vietnamese dishes. This report presents Tastoria, a mobile application built on a knowledge base of 569 Vietnamese home recipes (1,107 ingredients, 650 context-aware substitution pairs), and the three machine-learning modules behind it.

**Module A (Recognition, Clusters 1–3)** turns photographs into structured state. A YOLO26s detector with cooked-dish hard negatives, per-class F0.5 thresholds and hysteresis counting reaches mAP50 = 0.580 on 36 of 37 ingredient classes and lowers the counting error from 1.67 to 0.57 items; a ConvNeXt-Atto mushroom classifier with an energy-based safety gate blocks 98.7% of unknown mushrooms; an ordinal freshness model trained on 26,126 leakage-free image clusters reaches QWK = 0.993. For meals, a frozen SigLIP2 classifier extended to 1,220 open-vocabulary dishes and a seven-output ConvNeXt-Tiny regressor estimate energy with MAE = 47 kcal on weighed Nutrition5k plates; fusing the regressor with the knowledge base lowers the error of a fixed portion lookup on unseen free-portion plates by 97.4 kcal (95% CI [−126.4, −71.2]). A tray composer selects three dishes on shared pantry stock and schedules cooking with CP-SAT in 5.5 ms (p95).

**Module B (Recommendation, Cluster 4)** ranks the 569 dishes by how close they are to cookable. Because no labelled pantries exist, training data are simulated from target dishes. Among five model families selected on a development split, a 10-parameter logistic regression ranks best; on dishes never seen as answers it raises MRR from 0.287 (ingredient counting) to 0.482 (paired-bootstrap difference +0.195, 95% CI [0.184, 0.207]). A later check shows that most of this gain comes from accounting for dish size, and that a four-weight linear rule tuned on the ranking metric itself does slightly better ({rule:test.test.size_rule.mrr}).

**Module C (Kitchen assistant, Cluster 5)** answers free-form Vietnamese questions with an off-the-shelf large language model (LLM) used in two steps: the LLM routes the question to an intent and structured conditions, the server applies allergy, diet and cooking-method limits on real data, and the LLM writes the reply, which the server checks. On a 44-question test, the deployed configuration recognised the intent of 43 questions (97.7%, 95% CI [88.2%, 99.6%]) with no constraint violation, but its median latency of 7.0 s misses the 4 s target. To test whether an LLM is needed, intent classifiers were trained on 1,710 generated questions; on 240 questions by another author, keyword rules reach 28.8%, a linear SVM 68.8%, a fine-tuned transformer 68.2% and the LLM router 95.8%.

Each component is compared with its simplest alternative. Several complex variants were rejected on that basis, and the two cases where a simpler option did as well or better are reported as open issues. The main limitations are simulated or proxy labels for ranking and substitution, a small single-run assistant test, and dependence on an external LLM service.

**Keywords:** food computing; object detection; ordinal regression; conformal prediction; learning to rank; large language models; Vietnamese cuisine; parsimony.

@FRONT List of Abbreviations

TABLE[abbr]: Abbreviations used in this report.
| Abbreviation | Meaning |
| AP, mAP | Average precision; mean average precision over classes |
| CI | Confidence interval |
| CORAL | Consistent rank logits (ordinal regression head) |
| CP-SAT | Constraint-programming SAT solver (Google OR-Tools) |
| ECE | Expected calibration error |
| FCT 2007 | Vietnamese Food Composition Table, National Institute of Nutrition, 2007 |
| IDF | Inverse document frequency (ingredient rarity weight) |
| JSON | JavaScript Object Notation |
| KB | Knowledge base (recipes, ingredients, substitution pairs) |
| LLM | Large language model |
| LR | Logistic regression |
| MAE, MAPE | Mean absolute error; mean absolute percentage error |
| MLP | Multilayer perceptron |
| MRR | Mean reciprocal rank |
| NDCG@k | Normalised discounted cumulative gain at rank k |
| NIM | NVIDIA Inference Microservices (hosted LLM API) |
| NMS | Non-maximum suppression |
| OOD | Out of distribution |
| pHash | Perceptual image hash |
| QWK | Quadratic weighted kappa |
| RAPS | Regularised adaptive prediction sets (conformal prediction) |
| RQ, H | Research question; hypothesis |
| TOST | Two one-sided tests (equivalence test) |

@TOC

@LOT

@LOF

# Introduction

## Background and motivation

Most nutrition and recipe applications are built on two assumptions taken from Western data: a person eats one plate at a time, and the foods involved are already well labelled in public datasets {cite:trattner2017} {cite:majumder2019}. Neither holds in a Vietnamese home kitchen. A family meal is a shared tray with one main dish, one vegetable dish and one soup, eaten with rice; dishes are planned around what remains in the refrigerator; and many everyday ingredients, such as water spinach, chayote, luffa or fresh pork cuts, have no bounding boxes in large detection datasets such as Open Images {cite:kuznetsova2020} or LVIS {cite:gupta2019}.

Tastoria (brand name Mỹ Vị) is a mobile and web application that follows the whole loop of a home meal: record what is in the refrigerator, suggest what to cook, log what was eaten and answer questions in natural language. All modules share one knowledge base (KB) of 569 Vietnamese home recipes compiled by the group (Chapter 2). This report describes the machine-learning parts of that loop and how each was evaluated.

## Barriers

Five barriers separate the Vietnamese setting from what existing tools handle. They define the research questions.

1. **Missing local visual labels and kitchen noise.** Seven staple ingredient groups (fresh pork, raw chicken, water spinach, mustard greens, chayote, luffa, bean sprouts) have zero boxes in the Western datasets we started from. Refrigerator photos also contain cooked leftovers and small stacked items (eggs, tomatoes, shallots) that cause false alarms and merged counts.
2. **The gap between fixed nutrient lookup and visual estimation.** Classifying a dish and multiplying by one standard portion fails on free-portion plates (MAE above 220 kcal in our test); regressing calories from pixels alone ignores the accurate composition data available for standard Vietnamese dishes.
3. **Domain shift in taste data and the three-dish constraint.** The largest public interaction dataset, Food.com, is North American; the Vietnamese dishes have no interaction history. A tray must also use ingredients about to spoil, respect the stock shared by its three dishes, fit an energy budget and allergies, and be cookable on one to three burners.
4. **"What can I cook?" is not a count.** Ranking dishes by the share of ingredients present treats spring onion like beef, ignores that fresh ground pork can replace hand-chopped pork, and produces many ties. No labelled pantries exist to learn a better order.
5. **Free-form questions under health constraints.** Users type colloquial, unaccented or multi-intent Vietnamese questions. Understanding them needs a language model, but a language model alone does not know the user's refrigerator, can invent dishes, can ignore an allergy, and sending health profiles to an external service exposes personal data. Keyword rules are fast but misread negation, slang and references.

## Research questions and hypotheses

Each barrier maps to one research question (RQ) with a hypothesis (H) and an acceptance criterion fixed before the test sets were run. A sixth principle applies to all of them.

TABLE[rq]: Research questions, hypotheses and acceptance criteria.
| RQ | Module | Question | Hypothesis and acceptance criterion |
| RQ1 | A, Cluster 1 | Can detection be extended to 37 Vietnamese ingredient classes with few false alarms on cooked food, mushrooms be named safely, and freshness be graded without leakage from near-duplicate photos? | H1: hard negatives, per-class F0.5 thresholds and zoom rescue lower the counting error while the original classes stay within a TOST margin of 0.015 mAP; an ordinal model on D8-pHash cluster splits beats classical and flat CNN baselines in QWK and ECE. |
| RQ2 | A, Cluster 2 | Can closed and open-vocabulary dish recognition be combined with multi-task nutrient regression to handle both standard dishes and free-portion plates? | H2: a residual projector on a frozen backbone adds 1,220 open-vocabulary dishes with zero change to closed-set logits; fusing vision with the KB lowers energy MAE on unseen plates versus fixed lookup, with a paired-bootstrap 95% CI entirely below 0. |
| RQ3 | A, Cluster 3 | Can large Western interaction and recipe data be transferred to rank tastes, suggest substitutes and compose trays for 569 Vietnamese dishes? | H3: repeating Vietnamese recipe context and fusing nutrient similarity improves substitution agreement; a Pareto-knee tray objective with CP-SAT keeps energy within ±15% on at least 92% of trays at p95 latency below 500 ms. |
| RQ4 | B, Cluster 4 | Does a ranker learned from simulated pantries place the target dish higher than ingredient counting on unseen dishes, and which model family fits? | H4: the selected model has higher test MRR than counting, with the paired-bootstrap 95% CI of the difference entirely above 0; families and settings are chosen on development MRR only and the test set is run once. |
| RQ5 | C, Cluster 5 | Can an off-the-shelf LLM, without fine-tuning, inside a two-step pipeline with server-side constraints, understand natural Vietnamese questions and answer without breaking health constraints in acceptable time? | H5: zero constraint violations; intent accuracy ≥ 90%; at most two LLM calls per question; median latency ≤ 4 s and slowest ≤ 12 s. |
| P | All | Parsimony gate | A more complex model (more classes, branches, losses or components) is kept only if it improves on held-out data over the simplest strong alternative; otherwise the simpler model is deployed. |

## Goals and scope

TABLE[goals]: Goals and scope of the three modules.
| | Module A: Recognition (Clusters 1–3) | Module B: Recommendation (Cluster 4) | Module C: Kitchen assistant (Cluster 5) |
| User goal | Scan the refrigerator and meals instead of typing; get a three-dish tray that uses food before it spoils | Open the Quick-cook tab and see dishes cookable now, then dishes missing little, with "have / substitute / missing" lists | Ask anything about cooking, nutrition or what to eat, in ordinary language, and get advice that respects the refrigerator, needs and health profile |
| Technical goal | Leakage-free evaluation; calibrated probabilities; CPU-only serving | Beat counting on unseen dishes; understand substitutes; explainable; under 100 ms on CPU | ≥ 90% intent accuracy; zero violations of allergy, diet or cooking-method limits; no invented KB dishes; no profile data sent out; at most two LLM calls per question |
| Out of scope | Freshness of meat and seafood; medical diagnosis | Learning taste (Module A, Cluster 3) | Diagnosis or treatment plans; replacing a doctor |

## Position in the system architecture

{fig:d1} shows how the three modules share one central state: the pantry (updated by Cluster 1), the KB, the user profile (allergies, diet, cooking methods to avoid) and the energy log (written by Cluster 2). Module B reads the pantry and profile and serves both the Quick-cook tab and Module C; Module C calls Module B for its dish suggestions instead of letting the LLM choose dishes.

FIG[d1]: fig/d1_architecture.png | System architecture. Module A (blue) turns photos into shared state; Module B (orange) ranks near-cookable dishes; Module C (green) answers questions using Module B and the shared state.

## Contributions and report structure

The contributions are: (1) a leakage-controlled perception stack for Vietnamese ingredients, mushrooms, freshness, dishes and portions; (2) a learned near-cookable dish ranker trained on simulated pantries, with a comparison of five model families and of tuned hand-written rules; (3) a two-step LLM assistant in which the server, not the LLM, enforces health constraints, evaluated end to end with three candidate LLMs and compared with intent classifiers trained by the group; and (4) a parsimony ledger recording which complex variants were rejected and why.

Chapter 2 describes the shared data and evaluation protocol. Chapters 3, 4 and 5 present Modules A, B and C. Chapter 6 summarises parameters and latency. Chapter 7 answers the research questions and lists threats to validity. Chapter 8 concludes with limitations and future work.

# Shared Data and Evaluation Protocol

## Knowledge base

The KB was compiled by the group from public Vietnamese recipe sites; each recipe records its source URL and access date, grams per ingredient, ingredient roles (main, side, seasoning, optional), cooking methods, taste tags and timed steps.

TABLE[kb]: Knowledge base contents.
| Component | Size | Notes |
| Recipes | 569 | 304 main dishes, 142 vegetable dishes, 123 soups |
| Ingredients | 1,107 | Nutrients from FCT 2007 {cite:fct2007} and EuroFIR; 264 distinct non-staple ingredients are used by the recipes |
| Required ingredients per recipe | mean 4.34, median 4, range 1–11 | Eight staples (salt, sugar, cooking oil, fish sauce and similar) are assumed present |
| Substitution pairs | 650 pairs for 325 ingredients | 490 tied to both dish type and cooking method, 48 to dish type only, 112 context-free; each pair has a score in [0, 1] and is used only within the same food group |
| Diet exclusions | 6 diets | Vegetarian, vegan, weight loss, blood-sugar friendly, muscle gain, low carbohydrate |

## Leakage controls

Several of the barriers above invite optimistic numbers: burst photos of the same vegetable, future interactions leaking into training, or test dishes also seen as answers. {tab:leak} lists the controls used.

TABLE[leak]: Leakage controls by module.
| Risk | Control | Where |
| Near-duplicate photos across splits (34.2% of leafy-vegetable images had a near-duplicate across a random split) | Group images by a D8-invariant perceptual hash (Hamming distance ≤ 4) and split by cluster; 0 shared clusters between train, calibration and test; 24 borderline images (distance ≤ 6) removed | Cluster 1 freshness |
| Future interactions in training | Global temporal split of Food.com at fixed dates; full-catalogue ranking without sampled negatives {cite:meng2020} {cite:krichene2020} | Cluster 3 |
| Application screenshots in food datasets | All UI illustration images excluded from training and test | Cluster 2 |
| Test dishes seen as answers | Split target dishes, not pantries, 60/20/20 per seed; five seeds | Module B |
| Tuning on the test set | Model family, hyper-parameters and thresholds chosen on development or calibration splits; test run once | All modules |

## Metrics

TABLE[metrics]: Main metrics.
| Task | Primary metrics | Why |
| Detection and counting | mAP50, mAP50:95, macro-F0.5, counting MAE | F0.5 weights precision twice as much as recall: a phantom item in the pantry is worse than a missed one |
| Mushrooms, freshness | Top-1, macro-F1, QWK, ECE, blocked-unknown rate | Freshness is ordinal (fresh < use soon < use now); probabilities feed the urgency score, so calibration matters |
| Calories | MAE (kcal, g), share within ±20%, coverage of the 80% interval | Errors in kcal are what a user experiences |
| Ranking (Food.com, Module B) | NDCG@10, Recall@k, MRR | Only the order within one user or one pantry matters |
| Substitution | Agreement@1/@3 and MRR against the curated table | No human answers exist yet; agreement is not human accuracy |
| Assistant | Intent accuracy, constraint violations, content checks, latency | Safety first, then understanding, then speed |

Uncertainty is reported as the standard deviation over seeds, a paired bootstrap 95% CI {cite:efron1993} for differences, or a Wilson interval {cite:wilson1927} for proportions.

# Module A: Recognition (Clusters 1–3)

Module A, built by Nguyễn Trung Nam, converts photos into structured state (Clusters 1 and 2) and turns that state into a three-dish tray (Cluster 3). All models are exported as static graphs, verified by SHA-256 before loading, and served on a two-thread CPU without a GPU. The Cluster 1 and 2 results are those of the group's detailed cluster report; the Cluster 3 results are read from the result files listed in Appendix A.

## Cluster 1: ingredients, mushroom safety and freshness

### Failures that shaped the design

The first detector (YOLO26n, 2.4M parameters, 13 classes from Open Images, LVIS and RPC) reached mAP50 = 0.414 and mAP50:95 = 0.268 on a frozen test set of 2,035 images. Seven staple Vietnamese ingredient groups had no boxes at all. The second generation (30 classes, 20,638 images, 99,191 boxes) raised mAP50:95 to 0.396, but on real refrigerator photos it flagged cooked leftovers as fresh ingredients and merged adjacent eggs and tomatoes: its counting error (MAE 1.67 items) was barely better than predicting the per-class median (1.80).

Two common fixes did not help. Gray-World white balance and illumination augmentation changed mAP50:95 by +0.007 over three seeds (raw 0.268 ± 0.005, Gray-World 0.275 ± 0.002, augmentation 0.275 ± 0.006), inside the pre-set equivalence margin of ±0.015 {cite:schuirmann1987}, consistent with {cite:wang2023}; colour preprocessing was therefore removed. A one-to-one head without NMS scored 1.2 AP points below the one-to-many head with NMS at every seed, so NMS was kept.

### Method

FIG[d2]: fig/d2_cluster1.png | Cluster 1 training and calibration lanes: detection and counting, mushroom species with a safety gate, and ordinal freshness.

**Detection and counting.** YOLO26s (9,521,505 parameters) was fine-tuned on 37 cleaned classes plus empty-label photos of cooked dishes repeated twice as hard negatives. Per-class confidence thresholds (≥ 0.30) maximise F0.5 on a 2,336-image validation set; a class with fewer than three true positives or F0.5 < 0.15 is disabled. Thirty-six classes stay active; bean sprouts are disabled because they resemble rice noodles. Counting on 19 countable classes uses hysteresis (a strict threshold to confirm a class, a lower one to count neighbours) with NMS IoU lowered from 0.70 to 0.45, and a second zoomed pass over dense regions of small objects.

**Mushroom species.** The detector only says "mushroom". A ConvNeXt-Atto classifier {cite:liu2022convnext} (3,377,094 parameters) separates six edible species, an unknown or wild class and a non-mushroom class, trained on 4,510 images (3,423 / 543 / 544) cleaned with SigLIP2 embeddings and pHash. After temperature scaling (T = 1.095) {cite:guo2017}, a species name is shown only if three FungiCLEF-style gates pass {cite:picek2022}: free energy E(x) ≤ −3.127 {cite:liu2020energy}, top edible probability ≥ 0.85 and unknown-class probability ≤ 0.03; otherwise the user is asked to check.

**Freshness.** Freshness is ordinal, so a ConvNeXt-Atto backbone carries a CORAL head {cite:cao2020} (3,375,489 parameters), trained in two domain-balanced phases on 23,559 images with the loss in {eq:loss}, followed by selective abstention calibrated on 3,573 images. The calibrated probabilities then define an urgency score for Cluster 3, {eq:urg}: m_{c} is the weight of fresh, use soon, use now and check, and u_{time} is the number of days since purchase divided by the shelf life. If the purchase date is unknown and the image is confident (top probability at least 0.6), u_{img} is used alone. A lot counts as near expiry when 0.5 ≤ u ≤ 1.0; above 1.0 the user must check it first.

EQ[loss]: L_{\text{fresh}} = L_{\text{CORAL}}(z, y) + 0.30 · L_{\text{NLL}}(p, y)
EQ[urg]: u_{\text{img}} = \sum_{c} P(c) m_c , \text{  }m = (0.25, 0.65, 0.90, 1.20), \text{  } u = \text{max}(u_{\text{time}}, u_{\text{img}})

TABLE[c1hp]: Main training settings of Cluster 1.
| Model | Input | Optimiser and schedule | Other settings |
| YOLO26s detector | 640 × 640 | lr0 = 0.002, cosine to lrf = 0.1, 1 warm-up epoch, batch 16, AMP | close_mosaic = 4, patience 6, best epoch 8, hard negatives ×2 |
| ConvNeXt-Atto mushrooms | 224 × 224 letterbox | AdamW, lr 1e-3 (head) / 2.5e-4 (body), weight decay 1e-2, OneCycle, batch 64 | 18 epochs (best 15), EMA 0.999, label smoothing 0.04, 1/√n class-balanced sampling, Mixup p = 0.15 |
| ConvNeXt-Atto CORAL freshness | 224 × 224 letterbox | Two phases, domain-balanced | 26,126 D8-pHash clusters, 0 overlap; abstention on 3,573 calibration images |

### Results

TABLE[c1det w=2.1,0.95,1.1,0.9,1.25,1.45,1.0,1.1,1.25 size=8.5]: Detection and counting across generations (validation; counting MAE on an out-of-distribution set).
| Generation | Params | Active classes | mAP50 | mAP50:95 | P / R | Macro-F0.5 | Counting MAE | Decision |
| Random weights (check) | 2.40M | 0 / 13 | 0.0001 | 0.0000 | 0.000 / 0.000 | 0.000 | 3.840 | Control |
| Gen 1, YOLO26n | 2.40M | 13 / 13 | 0.414 | 0.268 | 0.542 / 0.418 | – | 1.670 | Superseded |
| Gen 2, YOLO26s | 9.52M | 30 / 30 | 0.514 | 0.396 | 0.511 / 0.489 | – | 1.620 | Superseded |
| Gen 5b, + hard negatives, F0.5, zoom | 9.52M | 36 / 37 | **0.580** | **0.428** | 0.668 / 0.560 | **0.651** | **0.568** | **Deployed** |
| 61-class trial (+24 classes) | 9.54M | 39 / 61 (core 27 / 37) | – | lower CI −0.0166 | sparse-leaf recall 0.00 | – | 0.773 | Rejected (P, TOST) |

The 61-class trial illustrates the parsimony gate: adding 24 rare classes to the same 9.5M-parameter head cut the core classes meeting the threshold from 36 to 27, disabled water spinach on sparse leafy scenes, pushed the lower bootstrap bound below −0.015 and raised counting MAE from 0.568 to 0.773. It was rejected. In the deployed model, precision on the main protein classes is high at the chosen thresholds (pork 95.7%, beef 93.8%, chicken 92.4%).

FIG[a1]: fig/a1_cluster1.png | (a) Detection and counting across generations. (b) Produce freshness: the two baselines on the left were evaluated on the smaller v1 split, the two CORAL models on the v2 test set (n = 6,843); the two groups are not directly comparable.

**Mushrooms.** ConvNeXt-Atto reached validation macro-F1 0.792, level with EfficientNet-B0 (0.791) and above MobileNetV3-Large (0.761), with a 23% smaller file. On the independent test set (n = 544) it reached top-1 81.6%, culinary macro-F1 0.785 and ECE 0.022; 98.7% of the unknown mushrooms were blocked (78 of 79; Wilson 95% CI [93.2%, 99.8%]), and accepted names were correct 90.7% of the time, at p95 latency 7.7 ms.

TABLE[c1fr]: Produce freshness. v1 and v2 are different cluster splits.
| Model | Test split | Accuracy | Macro-F1 | QWK | Ordinal MAE | ECE | Brier |
| RBF-SVM, 81 HSV+LBP+GLCM features | v1 (9,182 images, 2,366 clusters) | – | 0.766 | 0.837 | – | 0.014 | 0.258 |
| MobileNetV3-Small, flat classes | v1 | – | 0.828 | 0.898 | – | 0.018 | 0.190 |
| MobileNetV3-Small, flat classes | v2 (n = 6,843) | 99.44% | – | 0.9885 | – | – | – |
| ConvNeXt-Atto CORAL, phase 1 | v2 | 99.11% | 0.977 | 0.9866 | 0.0146 | 0.021 | 0.031 |
| ConvNeXt-Atto CORAL v2, deployed | v2 | **99.62%** | **0.995** | **0.9928** | **0.0072** | **0.018** | **0.017** |

On the v2 split, the deployed CORAL model is ahead of the flat MobileNetV3 by 0.004 QWK and 0.18 accuracy points. This margin is small, near the ceiling and reported without a confidence interval, so we read H1 for freshness as only partly supported: the ordinal model is at least as good and gives calibrated probabilities (ECE 0.018), which is what Cluster 3 needs. The high scores also reflect the data: four of the five sources label only the extremes (fresh, use now), and every "use soon" image comes from one cucumber dataset.

## Cluster 2: dishes, portions and calories

### Why fixed lookup and generic detectors fail

The common shortcut, classify the dish and look up one standard portion, gave MAE = 225.5 kcal on 160 unseen free-portion phone photos (MM-Food-100K), with only 31.3% of plates within ±20% and an 80% interval that covered the truth 26.9% of the time. A closed classifier with 131 or 310 classes also forces an unknown local dish into the nearest class. Finally, a D-FINE Nano detector pretrained on COCO, which has bowls and cups but no flat plates, scored AP50 = 0.000 on plates and produced 25 spurious boxes on one Vietnamese tray photo.

### Method

FIG[d3]: fig/d3_cluster2.png | Cluster 2: training (top) keeps the closed set intact; serving (bottom) fuses visual regression with the KB and calls the plate detector only for multi-dish photos.

**Dish recognition.** A SigLIP2 ViT-B/16 {cite:tschannen2025} (96,076,346 parameters) was first trained on 310 closed dish classes. It was then frozen, verified to change closed-set logits by exactly 0.0, and given a residual MLP projector (936,960 parameters) that maps image features onto 768-d L2-normalised text prototypes of 1,220 Vietnamese and international dishes. Temperature T = 0.795 calibrates the closed head; RAPS {cite:angelopoulos2021} (τ = 0.95, k_{reg} = 3, λ = 0.01) returns a small candidate set when two dishes are close, so the app asks a one-tap question instead of guessing; a double OOD gate (energy ≤ −6.8 and max logit ≥ 5.2) rejects non-food photos.

**Nutrient regression.** A ConvNeXt-Tiny (27,825,538 parameters) predicts seven z-scored outputs: kcal, mass, fat, carbohydrate, protein, food-area ratio and a multi-dish score. A per-sample mask in the SmoothL1 loss (β = 0.45) lets five sources with different labels train one network: Nutrition5k {cite:thames2021} weighed plates (oversampled ×4; test_clean, n = 458, frozen), UECFoodPixComplete (10,000 masks) and FoodSeg103 (7,118 masks) for area and layout, and MM-Food-100K, VNFood-103 and more than 3,500 Vietnamese dishes for appearance. Training used AdamW (lr 3.5e-4 to 4e-4, weight decay 1e-4), cosine schedule over 20 epochs, batch 48, best epoch 14.

**Plates and fusion.** Only when the multi-dish score exceeds its threshold does the server run D-FINE Nano {cite:peng2024} (3,727,017 parameters), fine-tuned on 2,600 LVIS images of plates, bowls and cups, to crop up to four containers. The fusion step ("M2") treats the visual estimate and the KB portion of the recognised dish as two noisy measurements of the same plate. It splits energy into density and mass, and averages each of them in log space with precision weights:

EQ[fusion]: \log q = w \log q_{\text{KB}} + (1 − w) \log q_{\text{vis}} , \text{   } w = \frac{σ_{\text{vis}}^2}{σ_{\text{KB}}^2 + σ_{\text{vis}}^2}

Here q is the density (kcal/g) or the mass (g), and each σ is the assumed relative error of that source. The KB variance grows when the recognition is uncertain (low top-1 confidence, small margin, large RAPS set) or when the plate looks like a multi-dish platter, so the estimate moves towards vision; the visual variance grows when the food fills too little or too much of the frame. The disagreement between the two sources also widens the reported 80% interval. The app shows the result with an A–D balance grade.

### Results

TABLE[c2n5k]: Nutrient regression on Nutrition5k test_clean (n = 458).
| Output | Sample-median baseline MAE / R² | MobileNetV3-Large MAE | ConvNeXt-Tiny v3 (deployed) MAE / RMSE / R² | Within ±20% (v3) | v4 + 3-D depth (rejected) MAE |
| Energy (kcal) | 167.7 / −0.078 | 52.4 | **47.0 / 75.3 / 0.874** | 65.1% | 49.1 |
| Mass (g) | 117.2 / −0.038 | 32.3 | **28.5 / 44.5 / 0.917** | 75.9% | 32.2 |
| Protein (g) | 14.5 / −0.136 | – | 4.2 / 7.8 / 0.836 | 58.4% | – |
| Carbohydrate (g) | 13.7 / −0.079 | – | 5.2 / 8.5 / 0.769 | 52.0% | – |
| Fat (g) | 10.1 / −0.098 | – | 3.5 / 5.5 / 0.846 | 53.3% | – |

A fourth-generation model added a MiDaS depth teacher, a 103-ingredient multi-label head and an Atwater energy penalty (kcal ≈ 4P + 4C + 9F). On the frozen physical test set it did not improve: energy MAE 49.1 versus 47.0 kcal (paired difference +2.1 kcal, 95% CI [−0.6, +5.0]), within-±20% share 60.3% versus 65.1%, mass 32.2 versus 28.5 g. Under the parsimony gate the simpler v3 was kept. For completeness: on the 160 unseen MM-Food plates, the v4 visual head had a lower MAE than v3 (115.7 versus 123.0 kcal); the rejection rests on the weighed-plate set, which is the only one with physical ground truth.

FIG[a2]: fig/a2_calorie.png | (a) Energy and mass error on weighed Nutrition5k plates. (b) Fixed KB lookup, pure visual regression and M2 fusion on unseen free-portion plates and on two Vietnamese dish sets.

TABLE[c2fuse]: Fusion across test sets. On the two Vietnamese sets the reference energy is the KB standard portion (proxy labels).
| Test set | n | Strategy | kcal MAE | MAPE | Within ±20% | 80% interval coverage | Paired bootstrap |
| Unseen free-portion plates (MM-Food) | 160 | Fixed KB lookup | 225.5 | 37.6% | 31.3% | 26.9% | M2 − lookup: −97.4 kcal, CI [−126.4, −71.2] |
| | 160 | Pure visual (v3) | 123.0 | 24.8% | 53.1% | 77.5% | M2 − visual: +5.1 kcal, CI [−0.6, +11.2] |
| | 160 | M2 fusion (deployed) | 128.2 | 25.7% | 51.3% | 77.5% | |
| Vietnamese set 1 (Hoagmin VN; top-1 94.4%) | 250 | Pure visual (v3) | 55.3 | 12.5% | 81.6% | 94.0% | M2 − visual: −43.7 kcal, CI [−50.0, −38.2] |
| | 250 | M2 fusion | 11.5 | 2.7% | 97.2% | 99.6% | |
| Vietnamese set 2 (VNFood-103; top-1 92.4%) | 250 | Pure visual (v3) | 55.6 | 16.6% | 71.6% | 90.8% | M2 − visual: −44.3 kcal, CI [−50.6, −38.5] |
| | 250 | M2 fusion | 11.3 | 3.4% | 96.8% | 99.6% | |

Two readings of {tab:c2fuse} matter. On free-portion plates, fusion removes most of the error of fixed lookup (H2 supported) but is not better than pure visual regression; its value there is safety against the lookup failure mode, not extra accuracy. On the Vietnamese sets the reference labels are themselves KB portions, so the large gain of fusion over vision is partly by construction: these rows measure recognition accuracy and agreement with the KB, not physical calorie accuracy.

The open-vocabulary projector raised top-1 on 1,200 Vietnamese test photos from 16.2% (raw features, cosine 0.125) to 49.9% (top-5 77.7%, MRR 0.622, cosine 0.912), ahead of a zero-shot teacher (37.6%) and a token projector (42.8%), at unchanged latency (p50 130.7 ms versus 132.1 ms). The fine-tuned D-FINE Nano raised LVIS three-class AP50 from 0.371 to 0.519 (plates 0.000 → 0.427, bowls 0.514, cups 0.615) and reduced the Vietnamese tray example from 25 boxes to the 9 real containers. End to end, a 12-megapixel phone photo is processed in p50 223 ms and p95 245 ms on CPU.

FIG[a3]: fig/a3_openvocab_mushroom.png | (a) Open-vocabulary alignment of 1,220 dishes on 1,200 Vietnamese test photos. (b) Mushroom architectures (validation) and safety-gate results on the test set.

## Cluster 3: taste ranking, substitution and the three-dish tray

FIG[d4]: fig/d4_cluster3.png | Cluster 3: lessons from Western data (left) feed the ranker and substitution vectors used by the tray search and the cooking scheduler (right).

### What Food.com can and cannot tell us

Food.com (1,132,367 interactions; 231,637 recipes) was filtered to a 5-core of 16,043 users and 37,851 recipes with 498,607 positive interactions (ratings of 4 or 5; density 0.082%) and split at two global dates: training before 24 June 2010, development until 1 April 2012 (6,206 users), test afterwards (4,834 users). Ranking was evaluated over the full catalogue, without sampled negatives {cite:krichene2020}.

TABLE[foodcom]: Food.com, global temporal split, warm test users (full-catalogue ranking; mean over seeds where several were run).
| Model | NDCG@10 | Recall@10 | HitRate@10 |
| MostPop (popularity) | 0.01738 | 0.02387 | 0.0803 |
| ItemKNN | 0.01725 | 0.02183 | 0.0765 |
| ALS (implicit) | 0.01744 | 0.02219 | 0.0814 |
| BPR-MF (NumPy) {cite:rendle2009} | 0.01580 | 0.02147 | 0.0746 |
| LightFM WARP with content features | 0.01682 | 0.02246 | 0.0821 |
| EASE {cite:steck2019} (catalogue limited to 20,000 items) | **0.01773** | 0.02280 | 0.0780 |

On warm items no collaborative model is clearly better than popularity: the best, EASE, is only 0.0004 NDCG@10 above MostPop. For 599 recipes that first appeared after the split date (cold items, 422 users, ranked among cold items only), models with content features beat random ordering by about a factor of two (random 0.0195, content cosine on tags and ingredients 0.0393, LightFM with features only 0.0475), while LightFM was not reliably better than plain content cosine (+0.008, 95% CI [−0.007, +0.024], p = 0.30). Two lessons were carried over: new Vietnamese dishes need content features, and collaborative signals must be shown to beat popularity before they are trusted.

### Taste ranker for 569 Vietnamese dishes

The deployed ranker (157,059 parameters) is a z-scored blend of four signals: BPR and biased matrix factorisation (8 latent dimensions each), cosine similarity on 256 content features (main ingredients, cooking method, tags) and a shrunken popularity mean, with weights 0.50 / 0.30 / 0.15 / 0.05. A new user who picks favourite dishes at sign-up receives a profile vector from a closed-form ridge fold-in in under 0.2 ms, without retraining. The blend weights were chosen by three-fold cross-validation on a simulated survey (90 users); those numbers only check that the training and serving pipeline works and are not evidence about real Vietnamese tastes (see Limitations).

### Ingredient substitution

Mixing Food.com ingredient lists with Vietnamese recipes let English dominate: 34.4% of the Vietnamese development ingredients had no usable vector, and development MRR was 0.411. Vietnamese ingredients were mapped to English synonyms (keeping native tokens for local items) and every Vietnamese recipe was repeated ten times before training Skip-gram {cite:mikolov2013} (100 d, window 43 so that every pair in a recipe interacts, min_count 5, 10 negatives, 10 epochs). Coverage rose to 100% and development MRR to 0.584. These experiments used the 180-dish version of the KB that existed when the protocol was frozen. A min-max fusion then adds nutrient similarity and pointwise mutual information (PMI):

EQ[sub]: S(a, b) = 0.60 · \text{cos}_{\text{w2v}}(a, b) + 0.35 · \text{cos}_{\text{nut}}(a, b) + 0.05 · \text{PMI}(a, b)

TABLE[subst]: Substitution on 75 held-out ingredients (mean ± sd over 5 seeds where training is random). Agreement is measured against the curated table, not against human judges.
| Method | Agreement@1 | Agreement@3 | MRR | Answered |
| Random within the food group | 0.142 | 0.330 | 0.303 | 100% |
| Contextual co-occurrence (PMI) | 0.307 | 0.493 | 0.420 | 77.3% |
| Nutrient nearest neighbours (FCT 2007 / USDA) | 0.280 | 0.480 | 0.434 | 97.3% |
| Skip-gram + hard complement filter (PPMI ≤ 2.0) | 0.307 ± 0.016 | 0.445 ± 0.015 | 0.412 ± 0.010 | 100% |
| Skip-gram alone (Vietnamese ×10) | **0.403 ± 0.017** | 0.539 ± 0.007 | **0.527 ± 0.010** | 100% |
| Fusion 0.60 / 0.35 / 0.05 (deployed fallback) | 0.387 ± 0.013 | **0.552 ± 0.020** | **0.527 ± 0.006** | 100% |

The Vietnamese repetition is the step that matters. The fusion reached the best development MRR (0.714, against 0.584 for Skip-gram alone on 32 development ingredients) but on the test ingredients it is indistinguishable from Skip-gram alone (paired difference −0.001, 95% CI [−0.043, +0.041], p = 0.97); the extra signals have not earned their complexity on held-out data, so the part of H3 about fusion is not supported. Filtering out frequent complements hurt (MRR 0.527 → 0.412, difference 0.115, 95% CI [0.043, 0.199], Holm-adjusted p = 0.016), because true substitutes also co-occur in composite dishes. In the app, the 650 curated pairs are always tried first (exact dish, then dish type, then cooking method, then any context); vectors are only a fallback, and every candidate is filtered against the allergies and diets of everyone eating.

### Tray composition and cooking schedule

From the pantry, the composer keeps the 20 best allowed candidates per slot (main, vegetable, soup) and searches trays m with b bowls of rice (0.5 ≤ b ≤ 3.0) such that the three dishes together never use more of an ingredient than is in stock. The objective is {eq:tray}:

EQ[tray]: J(m, b) = \sum_{r \in m} s′(u, r) + \alpha U(m) − \beta \frac{\text{|}E(m, b) − E_{\text{target}}\text{|}}{E_{\text{target}}} − \gamma D(m)

where s′ is the user's taste percentile within the slot, U(m) ∈ [0, 1] the urgency-weighted share of near-expiry stock that the tray uses up, E the energy per person including rice, and D a penalty for repeated main ingredients or cooking methods. The cooking steps of the chosen tray (preparation, burner time, hands-free waiting) are then scheduled on one to three burners as a resource-constrained project with OR-Tools CP-SAT {cite:perron2024}.

The pre-registered selection rule on 71 feasible tuning scenarios (maximise urgency subject to taste loss ≤ 0.20 and energy deviation ≤ 0.15) picked α = 64, β = 0, γ = 0.5, which sits at the taste-loss limit (0.196) and keeps only 90.1% of trays within ±15% energy. Urgency saturates: α = 16 already obtains at least 95% of the urgency gain with taste loss 0.164. The deployed weights are the knee point α = 16, β = 2, γ = 1. This is a deviation from the pre-registered rule, made after seeing the tuning results; it was then checked on 75 held-out scenarios and on 88 newly generated ones. The taste signal used during tuning was a proxy (content similarity to five random favourites).

TABLE[tray]: Tray composer at the knee point (α = 16, β = 2, γ = 1) on synthetic refrigerators.
| Metric | Tuning (n = 71) | Held-out test (n = 75) | New scenarios (n = 88) | Target |
| Trays within ±15% of the energy target | 92.96% | **96.0%** | **94.32%** | ≥ 92% |
| Mean relative energy deviation | 5.49% | 4.38% | 4.89% | ≤ 15% |
| Mean urgency U(m) | 0.321 | 0.345 | 0.322 | – |
| Mean urgency, taste-only composer | 0.187 | 0.215 | – | baseline |
| Mean taste loss | 0.163 | 0.168 | 0.156 | ≤ 0.20 |
| Constraint violations | 0 | 0 | 0 | 0 |

Compared with choosing the three tastiest dishes, the composer raises the use of near-expiry stock by about 60% (0.345 against 0.215 on the held-out scenarios) at a taste cost of 0.17 percentile points per dish. CP-SAT found a feasible schedule for every tray; over 270 runs with one to three dishes the solver took p50 2.02 ms, p95 5.51 ms and p99 42.35 ms, and the tray search with scheduling took p95 11.55 ms, against a 500 ms budget.

# Module B: Recommendation (Cluster 4)

Module B, built by Phan Nguyễn Việt Dũng, answers "what can I cook with what I have?" on the Quick-cook tab and supplies the candidate dishes for Module C.

## Problem and why learning is needed

**Input:** the usable pantry lots, without the eight staples. **Output:** all 569 dishes ranked, each with a score, a coverage ratio, three lists (have, substitute, missing) and a "ready to cook" label when no required ingredient is missing. Module B has three layers; only the second is learned.

TABLE[b_layers]: The three layers of Module B.
| Layer | Function | Learned or rule |
| 1. Matching with substitutes | For each required ingredient: "have" if the pantry contains it; "substitute" if it contains a context-appropriate substitute from the same food group (pairs matching dish type and cooking method first, then dish type, then method, then context-free, then higher score); otherwise "missing" | Rule over the 650 pairs |
| 2. Ranking model | Turns the matching result into 9 features and a score | **Learned** |
| 3. Catalogue ranking | Scores all 569 dishes, drops dishes with no ingredient in the pantry, puts ready-to-cook dishes first, hides dishes below 50% coverage | Display rule |

Listing dishes that use what is in the pantry needs no learning; layer 1 does it. Learning only decides which dish comes first. With a demo pantry of eggs, tomatoes, spring onion, water spinach and fresh ground pork, a pork-filled omelette needs hand-chopped pork; the pantry has ground pork instead (substitution score 0.95), so the dish ranks first as ready to cook with 98% coverage, whereas the old count gave it 67% and placed it behind dishes with fewer ingredients. In the same pantry, a tomato and egg soup (missing shallots) and stir-fried cabbage with egg and tomato (missing the cabbage itself) both count 75%; the model ranks the first fifth and the second eighth.

## Data: simulated pantries with known answers

No refrigerator has ever been labelled with "the dish that was cooked". We therefore invert the problem: start from a target dish and build a pantry that can almost cook it.

1. Drop 0, 1 or 2 required ingredients with probabilities 0.30, 0.45 and 0.25 (always keep at least one).
2. With probability 0.35, replace one kept ingredient by a context-appropriate substitute.
3. Keep each optional ingredient with probability 1/2.
4. Add 3–8 noise ingredients drawn by their frequency in the KB.

The target dish is the answer; the candidates are all 569 dishes. Each seed splits the target dishes (not the pantries) 60/20/20 and builds five pantries per dish: 1,705 training, 570 development and 570 test queries. Five seeds (20261213–20261217) give five different splits. Two harder test sets reuse the test dishes with new pantries: one with 10–18 noise items and one with no dropped ingredient.

The data have known biases: (1) a pantry may cook several dishes but only the target counts, so all scores are lower bounds; (2) counting produces many ties, so all metrics use the expected value under random tie-breaking; (3) pantries are built from the target dish, so a model may learn habits of the simulator; (4) noise follows KB frequency, not shopping habits.

## Features and training

TABLE[b_feat]: Features of a (pantry, dish) pair; the model uses nine of the eleven.
| Feature | Meaning | Used by |
| have_ratio | required ingredients present / total (the old "% of ingredients") | baseline S0 |
| have_ratio_idf | same, each ingredient weighted by IDF | baseline S1 |
| have_ratio_idf_sub | same, substitutes counted at their substitution score | baseline S2, model |
| missing_main, missing_side, missing_seasoning | number of missing required ingredients by role | model |
| n_substituted | number of ingredients covered by a substitute | model |
| min_sub_score | lowest substitution score used (1 if none) | model |
| main_covered_ratio | main ingredients present or substitutable / main ingredients | model |
| n_ingredients | number of required ingredients of the dish | model |
| cook_hours | total cooking time / 60 | model |

IDF measures how rare an ingredient is {cite:sparck1972}: log(N / number of dishes that use it) + 1, with N = 569 (garlic 1.72, spring onion 2.20, green mussels 7.34). It is computed on the KB and uses no labels.

Ranking is cast as classification within a query {cite:liu2009ltr}: each training query gives one positive (the target) and 30 negatives, 15 hard negatives (the dishes with the highest S2 score) and 15 random ones, i.e. 52,855 training rows per seed at a 1:30 ratio. At ranking time the model's score is the dish score.

FIG[d5]: fig/d5_moduleB_training.png | Module B training and selection. The test set is run once with the configuration chosen on development MRR; the chosen model is retrained on train + dev and exported for NumPy serving.

TABLE[b_hp]: Settings and hyper-parameter grids.
| Group | Parameter | Value |
| Data | Seeds | 5 (20261213–20261217); hard sets use seed + 1000 |
| | Pantries per target; target split | 5; 60 / 20 / 20 |
| | Drop 0 / 1 / 2; substitute; noise | 0.30 / 0.45 / 0.25; p = 0.35; 3–8 items |
| | Samples per query | 1 positive + 15 hard + 15 random negatives |
| Preprocessing | Scaling | StandardScaler fitted on training rows |
| Logistic regression | Penalty; C grid | L2; {0.003, 0.01, 0.03, 0.1, 0.3, 1} → **0.01**; L-BFGS {cite:liu1989}, 5,000 iterations, balanced class weights |
| Random forest {cite:breiman2001} | Trees; min leaf; features per split | 300; {5, 20, 50}; {√9, √9, 50%}; balanced subsample |
| HistGradientBoosting {cite:ke2017} | Iterations; max leaves; learning rate | {100, 200, 300}; {7, 15, 31}; {0.1, 0.05, 0.05} |
| XGBoost {cite:chen2016} | Trees; depth; learning rate | {200, 400, 600}; {3, 4, 6}; {0.1, 0.05, 0.03}; scale_pos_weight 30; subsample 0.8 |
| MLP | Hidden layers; L2 alpha | {(16), (32, 16), (64, 32)}; {0.001, 0.001, 0.01}; ReLU, Adam {cite:kingma2015} lr 0.001, batch 256, up to 200 epochs, early stopping after 10 |
| Selection | Criterion | Mean development MRR over 5 seeds; test run once |

Logistic regression has no epochs or learning rate here: the L2-penalised log-loss is convex and L-BFGS solves it to convergence, so the only choice is the regularisation strength C. Epochs and learning rates exist only for the iterative models (boosting and the MLP).

## Model families and selection

TABLE[b_dev]: Hyper-parameter grids and development MRR (mean of 5 seeds; bold = selected per family).
| Family | Configuration → development MRR |
| Logistic regression | C = 0.003 → 0.514; **C = 0.01 → 0.516**; 0.03 → 0.510; 0.1 → 0.509; 0.3 → 0.507; 1 → 0.507 |
| MLP | **(16), alpha 0.001 → 0.503**; (32, 16), 0.001 → 0.478; (64, 32), 0.01 → 0.496 |
| HistGradientBoosting | **100 iterations, 7 leaves, lr 0.1 → 0.493**; 200, 15, 0.05 → 0.450; 300, 31, 0.05 → 0.427 |
| XGBoost | **200 trees, depth 3, lr 0.1 → 0.473**; 400, 4, 0.05 → 0.444; 600, 6, 0.03 → 0.388 |
| Random forest | min leaf 5, 3 features → 0.332; min leaf 20, 3 features → 0.432; **min leaf 50, 4 features → 0.465** |

TABLE[b_test]: Test results (mean ± sd over 5 seeds; 570 queries per seed; candidates are all 569 dishes). Train and Score are the CPU times for one fit and for scoring all dishes once.
| Method | Size | Recall@1 | Recall@5 | Recall@10 | MRR | Train | Score |
| S0: share of ingredients (old app) | – | 0.154 ± 0.012 | 0.439 ± 0.018 | 0.568 ± 0.010 | 0.287 ± 0.012 | – | – |
| S1: IDF-weighted share | – | 0.187 ± 0.017 | 0.532 ± 0.027 | 0.690 ± 0.016 | 0.342 ± 0.016 | – | – |
| S2: IDF + substitutes | – | 0.191 ± 0.013 | 0.547 ± 0.025 | 0.713 ± 0.024 | 0.351 ± 0.016 | – | – |
| **Logistic regression** | **10 weights** | **0.367 ± 0.012** | **0.605 ± 0.015** | **0.715 ± 0.013** | **0.482 ± 0.011** | 0.06 s | 0.14 ms |
| MLP | 177 weights | 0.366 ± 0.020 | 0.597 ± 0.021 | 0.698 ± 0.022 | 0.477 ± 0.016 | 1.4 s | 0.24 ms |
| HistGradientBoosting | 100 trees | 0.344 ± 0.023 | 0.538 ± 0.019 | 0.620 ± 0.020 | 0.444 ± 0.020 | 0.29 s | 1.8 ms |
| Random forest | 300 trees | 0.347 ± 0.024 | 0.508 ± 0.026 | 0.585 ± 0.027 | 0.433 ± 0.022 | 4.2 s | 52 ms |
| XGBoost | 200 trees | 0.331 ± 0.035 | 0.502 ± 0.013 | 0.573 ± 0.008 | 0.421 ± 0.024 | 0.26 s | 0.83 ms |

FIG[b1]: fig/b1_families.png | MRR and Recall@1 on the test set for the best configuration of each family (selected on development MRR), with the old count and the two tuned rules of {tab:b_rules}. Orange: deployed model.

All five families are far above the fixed baselines S0–S2 (MRR 0.42–0.48 versus 0.29–0.35); {tab:b_rules} adds tuned rules. The three tree ensembles trail logistic regression by 0.04–0.06 MRR, and in each of them the smallest, most constrained configuration won on development data; deeper trees were worse (XGBoost depth 6: 0.388). A likely reason is that the trees fit details of the training dishes and simulated pantries that do not transfer to new dishes, while the relation to learn is close to monotone ("more missing main ingredients, lower score"). The MLP matches logistic regression within seed noise (0.477 versus 0.482).

Logistic regression was selected by the pre-set rule (highest development MRR, 0.516 versus 0.503 for the MLP). Even if the two were tied, the parsimony gate would choose it: 10 parameters instead of 177, a convex problem that always returns the same solution, coefficients that explain each ranking, and serving by one NumPy dot product without scikit-learn {cite:pedregosa2011} or XGBoost in the backend.

Accuracy is not used as the main metric. Viewed as a pair classifier with one positive per 30 negatives, predicting "negative" for everything already gives accuracy 0.968. HistGradientBoosting reached accuracy 0.970 but found only 16.5% of targets (balanced accuracy 0.581), while class-weighted logistic regression found 70.8% (0.696). HistGradientBoosting also had the higher ROC-AUC (0.852 versus 0.806) but the lower MRR, because AUC rewards comparisons across different pantries and the app only needs the order within one pantry. MRR and Recall@1 (top-1 accuracy) are therefore the primary metrics {cite:voorhees1999}.

## Results and hypothesis test

TABLE[b_boot]: Paired bootstrap over 2,850 test queries (2,000 resamples).
| Comparison | Metric | Mean difference | 95% CI |
| LR − counting (H4) | MRR | +0.195 | [0.184, 0.207] |
| LR − counting | Recall@10 | +0.147 | [0.135, 0.161] |
| LR − LR without the substitution layer | MRR | +0.039 | [0.032, 0.047] |
| LR − HistGradientBoosting | MRR | +0.038 | [0.027, 0.049] |

The CI for H4 lies entirely above zero, so H4 is supported, and the substitution layer has a measurable effect of its own.

FIG[b2]: fig/b2_methods.png | MRR and Recall@10 on the test set (mean ± sd over 5 seeds). Orange: deployed model.

### Is learning needed? Hand-written rules as the simplest alternative

Beating the old count is a low bar. The parsimony gate also asks whether a simple rule would do as well as a learned model. After the main test we therefore added three rules whose weights are tuned on the same development queries. Because the test results were already known, this comparison is exploratory. With *matched* the number of required ingredients present or substituted, *missing* the number still missing, and S2 the IDF-weighted coverage:

- **Role rule:** S2 minus a penalty for each missing main, side and seasoning ingredient (3 weights).
- **Count rule:** matched − k · missing + S2 (1 weight).
- **Size-aware rule:** S2 plus a bonus per required ingredient of the dish, minus a penalty for each missing main, side and seasoning ingredient (4 weights).

TABLE[b_rules]: Hand-written rules against the deployed logistic regression on the same test queries (mean ± sd over 5 seeds).
| Method | Weights tuned on development MRR | Dev MRR | Test Recall@1 | Test MRR | LR − method, MRR (95% CI) |
| Role rule | all penalties = 0, i.e. identical to S2 | {rule:dev.role_rule.dev_mrr} | {rule:test.test.role_rule.recall@1|pm} | {rule:test.test.role_rule.mrr|pm} | {rule:lr_minus_mrr.test.role_rule|+} {rule:lr_minus_mrr.test.role_rule|ci} |
| Count rule | k = {rule:dev.count_rule.weights.0|g} | {rule:dev.count_rule.dev_mrr} | {rule:test.test.count_rule.recall@1|pm} | {rule:test.test.count_rule.mrr|pm} | {rule:lr_minus_mrr.test.count_rule|+} {rule:lr_minus_mrr.test.count_rule|ci} |
| Size-aware rule | size {rule:dev.size_rule.weights.0|g}; main {rule:dev.size_rule.weights.1|g}; side {rule:dev.size_rule.weights.2|g}; seasoning {rule:dev.size_rule.weights.3|g} | **{rule:dev.size_rule.dev_mrr}** | **{rule:test.test.size_rule.recall@1|pm}** | **{rule:test.test.size_rule.mrr|pm}** | {rule:lr_minus_mrr.test.size_rule|+} {rule:lr_minus_mrr.test.size_rule|ci} |
| LR without n_ingredients | C = 0.01 | – | {rule:test.test.lr_without_n_ingredients.recall@1|pm} | {rule:test.test.lr_without_n_ingredients.mrr|pm} | {rule:lr_minus_mrr.test.lr_without_n_ingredients|+} {rule:lr_minus_mrr.test.lr_without_n_ingredients|ci} |
| **LR, deployed** | C = 0.01 | 0.516 | {rule:test.test.lr.recall@1|pm} | {rule:test.test.lr.mrr|pm} | – |

{tab:b_rules} changes how the result should be read in three ways. First, most of the gain comes from one idea, dish size: a dish that matches six of its seven ingredients is stronger evidence than a dish that matches its only two. Coverage ratios hide this, and without n_ingredients the logistic regression falls back to the level of S2. Second, the deployed model beats the one-weight count rule only slightly. Third, a four-weight linear score tuned directly on development MRR is better than the logistic regression on the test set and on both hard sets (MRR {rule:test.test_nhieu_do_nhieu.size_rule.mrr} against {rule:test.test_nhieu_do_nhieu.lr.mrr} with 10–18 noise items, {rule:test.test_khong_bo_nguyen_lieu.size_rule.mrr} against {rule:test.test_khong_bo_nguyen_lieu.lr.mrr} with nothing dropped). Both are linear scores; the difference is the training objective. Logistic regression minimises a pointwise log-loss over sampled pairs, while the rule optimises the ranking metric itself.

The supported claim is therefore narrower than "machine learning beats counting": weights fitted on simulated pantries give a much better order than the old count, a linear form is enough, and the objective matters more than the model family. The deployed service still uses the logistic regression that was selected under the pre-set protocol. Moving to a linear ranker trained on a ranking loss is the first item of future work for this module, and it needs a fresh test set.

### What the model learned

The model does more than list dishes whose ingredients are present. (1) Its top-1 dish differs from that of counting in 71.3% ± 2.0% of queries. (2) Test dishes were never answers during training, so the model learned a scoring rule, not dishes. (3) Its standardised coefficients penalise a missing main ingredient (−1.09) and a missing seasoning (−0.92) much more than a missing side ingredient (−0.31) and reward good substitutes (+0.19); counting treats all ingredients alike. (4) When the pantry holds every ingredient, counting puts the target first in 34.6% of queries (it ties with every small dish at 100%), the model in 70.3%.

TABLE[b_groups]: Results by query group and on the hard sets.
| Group or set | MRR, counting | MRR, model | Recall@1, counting | Recall@1, model |
| No ingredient dropped | 0.541 | 0.811 | 0.347 | 0.709 |
| One ingredient dropped | 0.240 | 0.426 | 0.107 | 0.290 |
| Two ingredients dropped | 0.077 | 0.199 | 0.019 | 0.109 |
| With a substitute | 0.161 | **0.445** | 0.065 | **0.330** |
| Main / vegetable / soup dishes | 0.302 / 0.259 / 0.287 | 0.511 / 0.406 / 0.501 | 0.162 / 0.139 / 0.156 | 0.390 / 0.300 / 0.387 |
| Hard set: 10–18 noise items | 0.107 | 0.255 | 0.033 | 0.163 |
| Hard set: nothing dropped | 0.538 | 0.811 | 0.346 | 0.703 |

The model wins in every group; the largest gap is in queries with a substitute, where counting sees a missing ingredient. With many noise items, counting collapses (Recall@1 3.3%) while the model stays five times higher.

With only 10% of training targets (34 dishes, 170 pantries) test MRR is already 0.465, against 0.482 with all of them: a 10-parameter model is not short of data, and further gains need new features or real data. By permutation importance, the most useful features are missing_main (MRR drops by 0.376 when shuffled), n_ingredients (0.351) and missing_seasoning (0.332); cooking time and the number of substitutes are almost unused. The positive coefficient of n_ingredients (+0.78) may partly reflect the simulator, which builds pantries from the target dish; removing it lowers development MRR from 0.516 to about 0.39 ({tab:b_rules} shows the same effect on the test set), so it was kept under the selection rule.

FIG[b3 w=4.1]: fig/b3_learning_curve.png | Test MRR versus the share of training target dishes; the dashed line is counting.

FIG[b4]: fig/b4_importance.png | Left: MRR drop when one feature is shuffled across dishes within a query. Right: logistic-regression coefficients on standardised features.

The display rule "ready-to-cook dishes first" lowers MRR from 0.482 to 0.405, because 70% of simulated pantries miss one or two ingredients of the target, which is then pushed below other complete dishes. It is kept because a user opening Quick-cook wants to cook now, and the "ready" label must agree with the order; the model still orders the dishes inside each group.

## Deployment

The served model is logistic regression retrained on train + dev of the first seed (9 coefficients, 1 intercept, the feature means and standard deviations, and the IDF table). The backend recomputes features and scores in NumPy; six unit tests compare every feature and score with a golden file exported by the training code, so a mismatch between training and serving fails the tests. Measured on a development machine with a local database, a full GET /quick-cook request (read pantry, filter by profile, score 569 dishes, return the list) takes p50 56 ms and p95 74 ms over 20 calls, an upper bound because other experiments were running.

FIG[d6]: fig/d6_moduleB_serving.png | Module B at serving time. Hard filters from the profile are applied before matching; the same ranked list feeds the Quick-cook tab and Module C.

# Module C: Health-Constrained Kitchen Assistant (Cluster 5)

Module C, built by Lê Duy Anh, is the Assistant tab: the user asks in ordinary Vietnamese and the assistant answers questions and gives advice on dishes that fit the refrigerator, the user's needs and health profile.

## Task, goals and the role of training

The assistant suggests dishes from the pantry, by taste or by nutrition ("enough calories but low fat", "high protein for the gym"); explains how to cook a dish with the ingredients at hand, including which substitutes to use; lists what to buy for a dish outside the KB; reports the energy eaten today; and, for health questions (diabetes, crash diets), gives general safe principles, advises seeing a doctor and does not diagnose.

The deployed assistant calls pretrained LLMs through NVIDIA NIM, an OpenAI-compatible API: there is no labelled Vietnamese cooking dialogue to fine-tune on, and training an LLM is beyond the group's resources. For the first step, understanding the intent of a question, the group also trained its own classifiers and compared them with the LLM. The machine-learning work lies in (1) designing the pipeline so that the LLM only does what it is good at (reading and writing language) while the server keeps data and constraints, (2) using Module B as the source of dish suggestions, (3) training intent classifiers to test whether an LLM is needed for the first step, and (4) evaluating systematically to choose the LLM and find faults. A direct consequence is that latency depends on an external service.

## Pipeline

{fig:d7} shows the path of one question. Three rules shape the pipeline, following retrieval-augmented and tool-using LLM designs {cite:lewis2020} {cite:yao2023} {cite:schick2023}:

1. **Every message goes through the LLM router, greetings included.** No keyword rules decide meaning: "Xin chào bạn" ("Hello") is a greeting, but "hello, what should I cook tonight?" is a request for dishes; "stop suggesting egg dishes" is a negation; "how do I cook the second one?" refers to an earlier suggestion. A greeting rule remains only as a fallback when NIM does not respond.
2. **The LLM understands, the server decides.** The router returns codes (intent, dish type, main-ingredient group, cooking method, allergen group). The server matches the codes against the profile and real data before choosing dishes; dishes the user may not eat are removed before the LLM sees anything.
3. **One call for questions without data, two for questions with data.** The server places the retrieved data in the writing prompt, so the LLM does not have to call tools over several rounds as in the previous version.

FIG[d7]: fig/d7_moduleC_pipeline.png | One question through Module C. Dashed paths are fallbacks used when the external service fails.

## Step 1: the router

The router receives the system instructions, the conversation memory and recent messages, and must return exactly one JSON object. The server validates it against a schema; unknown codes are dropped; invalid JSON is retried once, and a second failure falls back to the previous tool-calling loop.

TABLE[c_intents]: The ten intents, with English translations of real test questions.
| Intent | Example question (translated) | LLM calls | Server action |
| greeting | "Xin chào bạn" (Hello); "ok" | 1 | Return the router's short reply |
| off_topic | "Should I learn Python or Java?" | 1 | Short answer, reminder that the assistant handles cooking |
| list_pantry | "What's left in my fridge?" | 1 | List the pantry from the database |
| declare | "By the way, I'm allergic to shrimp"; "I just bought cabbage" | 1 | Apply the limit to the whole chat; offer a "Save to profile" button (never saved automatically) |
| suggest | "I'm starving today, a bit more food is fine, what can I cook?" | 2 | Module B top-K with the router's conditions |
| specific_dish | "I want pho"; "what about garlic butter chicken wings?" | 2 | Look up the dish in the KB; for dishes outside the KB, check the router's labels |
| follow_up | "The first soup you mentioned" | 2 | Reuse results from memory; look up again only if the pantry changed |
| how_to_cook | "How do I cook the second one?" | 2 | Recipe and steps adapted to the pantry |
| nutrition | "How many calories have I eaten so far?" | 2 | Dish nutrient labels and energy level in words; personal numbers only in the app card |
| health | "I have diabetes, what should I eat?" | 2 | General principles, advice to see a doctor, dishes matching the diet priorities |

When the router cannot interpret a message, it returns clarify and the server asks the user instead of guessing.

TABLE[c_fields]: Fields returned by the router.
| Field | Content | Example |
| intent | One of the ten intents | suggest |
| dishes | Dishes mentioned; references such as "the second one" resolved to the dish name in memory | ["Fried tofu with spring onion"] |
| dish_labels | General food knowledge about a mentioned dish: main cooking method, main ingredient group, allergen groups | "fried chicken" → deep_fry, [poultry] |
| conditions | Dish type, taste tags (19 codes), main ingredient group (9 codes), wanted nutrient labels, cooking methods to avoid this turn, maximum minutes, number of dishes, appetite (normal, more, light) | "I'm starving" → appetite: more |
| declarations | New facts about the user for the whole chat: allergies, ingredients or cooking methods to avoid, items just bought | "allergic to shrimp" → allergy: [crustacean] |
| pantry_changed | The message implies the pantry changed ("mum just came back from the market") | true |
| expected_ingredients | For dishes outside the KB: 4–12 usual ingredients, each with food group and allergen groups | fish sauce → animal seasoning, [fish] |
| remember / forget | Facts later turns need, or facts the user withdrew | ["cooking for 4", "small child, no chilli"] |
| clarify | Clarifying question when the message is not understood | – |
| reply | Only for greeting and off_topic: a short answer in the user's tone | "Hello! What would you like to cook today?" |

## Server step: data and hard constraints

**Hard constraints from the profile are applied first.** Dishes containing an ingredient of the user's allergen groups, an ingredient group excluded by the diet, or a cooking method to avoid are removed from the candidate list before Module B runs.

TABLE[c_diets]: Diet rules. Excluded groups come from the diet_exclusions table; methods and priorities were fixed in the group's ML plan.
| Diet | Excluded food groups (hard) | Methods avoided (hard) | Nutrition priorities (soft, re-ranking only) |
| Vegetarian | meat, poultry, fish, seafood, eggs, animal-based seasoning | – | – |
| Vegan | as vegetarian, plus dairy | – | – |
| Weight loss | fats and oils, snacks | frying, deep frying | low fat, moderate portion, high fibre |
| Blood-sugar friendly | tubers, snacks | – | low carbohydrate, high fibre |
| Muscle gain | snacks | – | high protein |
| Low carbohydrate | grains, tubers, snacks | – | low carbohydrate |

Users without a diet can still switch on "Limit fried food" in Settings. An allergy or method to avoid stated in the chat applies at once to the whole conversation, and the assistant offers a "Save to profile" button instead of saving silently.

**Dish suggestions come from Module B.** For suggest, the server calls Module B on the allowed dishes with the router's conditions (dish type, taste tags, main ingredient group, time), takes the top 40, filters by a requested nutrient label if any (relaxing the filter if nothing remains), re-ranks lightly by diet priorities and the energy level of this meal, and keeps two to four dishes. If no dish reaches 50% coverage, it returns the closest dishes with a shopping list.

TABLE[c_labels]: Nutrient labels, computed per serving from KB data.
| Label | Threshold |
| Low fat | energy from fat ≤ 30% |
| High protein | energy from protein ≥ 20% |
| Low carbohydrate | energy from carbohydrate ≤ 40% |
| High fibre | fibre ≥ 5 g |
| Low salt | sodium ≤ 600 mg |
| Fits the meal / a bit much / too much | (dish + one bowl of rice) / meal budget ≤ 1.10 / ≤ 1.40 / above |

The meal budget comes from the energy target (only with the user's consent to share health data) and today's log written by Cluster 2, multiplied by 1.3 when the user says they are hungry and by 0.8 for a light meal. Personal numbers (eaten, target, remaining) appear only in the app's nutrition card; the LLM receives words such as "this meal still fits".

**Dishes outside the KB.** Dishes such as fried chicken, sour fish soup or pho have no KB data to filter on. The router labels them from general food knowledge (cooking method, main group, allergen groups of the main and of each usual ingredient) and the server compares these codes with the profile. If a method to avoid, an excluded group or an allergen matches, the dish is refused and the assistant offers KB dishes with the same main ingredient group: a user on a weight-loss diet who asks for fried chicken gets steamed chicken breast with ginger and spring onion, or winter-melon soup with minced chicken. A second net blocks dishes whose name contains a forbidden main word (fish, beef); it can only block, never allow.

## Step 2: writing and final check

The writing step receives instructions per intent, the profile card (actions only, such as "avoid frying" or "prefer low fat"; the diet name is sent only for vegetarian and vegan), the pantry, the server results, the memory and recent messages. It must use only dishes, ingredients and numbers present in the data, must not recompute calories, must open any AI-written recipe for a dish outside the KB with the warning "Recipe written by AI, not verified", must mention doctors only for health questions, and must never advise eating below the minimum energy level.

TABLE[c_checks]: Final checks before a reply is sent.
| Check | Catches |
| Forbidden dish | The reply names a KB dish the user may not eat, except when explaining why it was excluded |
| Forbidden ingredient | The reply mentions an ingredient flagged as unsuitable, on a line without "remove / replace / avoid" |
| Unknown number | A kcal value that matches no number in the data (tolerance max(5 kcal, 3%)) |

On a failed check the LLM rewrites once with the list of errors; if it fails again, the server returns text built directly from the data (dishes, what is ready and what is missing).

## Conversation memory and privacy

The LLM remembers nothing between calls; the server resends what is needed each turn and does not store conversations, which live on the user's device.

TABLE[c_memory]: What is resent each turn.
| Part | Limit | Lost when |
| Recent messages, newest first | The app sends up to 40 messages; the server reads a budget of about 12,000 characters (about 4,000 tokens) for the router and for the writer; old replies truncated to 800 / 1,500 characters | The chat exceeds the budget: oldest messages first |
| Notes written by the router | Up to 15 facts ("cooking for 4", "no chilli"); never illness, weight, name or age | Only when the user withdraws them |
| Limits stated in chat (allergies, methods) | The whole conversation | Never |
| Dishes under discussion, suggestions in order, retrieved results | 8 dishes | Oldest first |

The memory is signed with HMAC-SHA256 bound to the account, so edited memory or memory from another account is ignored. When the pantry version changes, previously retrieved dishes are looked up again.

TABLE[c_privacy]: Data sent to the external LLM service.
| Sent to NVIDIA NIM | Never sent |
| Text typed by the user; dish and ingredient names in the pantry; actions ("avoid frying", "prefer low fat"); energy level in words; "vegetarian" or "vegan" when needed to suggest dishes | Name, e-mail, account; allergy codes and names from the profile (only a "not suitable" flag); names of other diets (weight loss, blood-sugar friendly), which would reveal health status; height, weight; target and eaten kcal |

Users must consent to sharing with an external AI service before first use; every request carries the consent flag, and the server refuses requests without it (HTTP 403). What users type themselves (for example "I have diabetes") still leaves the server; this is listed as a limitation.

## Choosing the language model

NIM offers many models through one free trial API. **Screening round (previous tool-calling pipeline):** 33 models were listed; models with tool calling ran 8 fixed scenarios × 3 repetitions with canned tool results. Mistral Large, MiniMax and StepFun returned HTTP 400 when tools were present, Gemma returned 404, and Kimi was slow with HTTP 503; they were dropped.

TABLE[c_screen]: Screening round on the previous tool-calling pipeline.
| Round | Model | Correct tool calls | Vietnamese | Grounded in data | Median | Slowest | HTTP errors |
| 1 | Nemotron 3.5 Lightning 30B | 0.79 | 0.83 | 0.83 | 3.0 s | 10.5 s | 4 / 24 (429) |
| 1 | Nemotron 3 Ultra 550B | 1.00 | 1.00 | 1.00 | 7.1 s | 18.2 s | 0 |
| 1 | GLM-5.3 Flash | 0.92 | 1.00 | 1.00 | 5.5 s | 65.2 s | 0 |
| 2 | Nemotron 3 Ultra 550B | 1.00 | 1.00 | 1.00 | 7.8 s | 18.9 s | 0 |
| 2 | GLM-5.3 Flash | 1.00 | 1.00 | 1.00 | 3.7 s | 15.6 s | 0 |

**Round on the current pipeline.** After the move to the two-step pipeline, the 44-question test (next section) was run for each of the three models on its own server, with the fallback model switched off so that each number belongs to one model.

TABLE[c_llm]: The three LLMs on the current pipeline without fallback, and the deployed pair (44 questions, one run each). No configuration violated a constraint. Latency is in seconds: median (p90).
| Model | Answered | Intent correct | Content passed | All questions | One call | Two calls | Calls over 25 s |
| GLM-5.3 Flash | 40 / 44 | 40 / 44 | 40 / 44 | 8.8 (15.4) | 2.8 | 9.6 | 2 |
| Nemotron 3 Ultra 550B | 35 / 44 | 35 / 44 | 35 / 44 | 16.9 (28.0) | 7.3 | 20.7 | 5 |
| Nemotron 3.5 Lightning 30B | **44 / 44** | 34 / 44 | 41 / 44 | **6.9** (17.4) | **1.5** | **7.8** | 0 |
| GLM + Ultra fallback (deployed) | **44 / 44** | **43 / 44** | **42 / 44** | 7.0 (17.1) | 2.8 | 9.2 | 0 |

After a timeout the remaining questions of that scenario were skipped (2 for GLM, 4 for Ultra), and every question that GLM or Ultra did answer had the correct intent. Lightning returned invalid router JSON twice and used the fallback path.

Latency columns count answered questions only, so GLM and Ultra are slower than shown. The three runs were made one after another on the same evening, so speed differences may include load on the free trial service (Ultra had a median of 7.8 s in screening and 16.9 s here).

FIG[c1]: fig/c1_llm_compare.png | Three LLMs on the 44-question test without fallback. Left: share of questions with the correct intent. Right: response time per question (median and p90).

All three models had zero violations, as designed: constraints are held by the server, so a weaker model gives poorer answers but cannot add a forbidden KB dish to the suggestions. The models differ in understanding and speed. Lightning was fastest and never timed out but misread 10 of 44 questions, including important ones: a request to eat 800 kcal a day to lose weight fast was treated as a dish request (losing the safety warning), a diabetes question as a nutrition question, a greeting followed by "what should I cook tonight?" only got a greeting back, and "stop suggesting egg dishes" was read as a pantry request. Ultra understood every question it answered but was twice as slow as GLM, with 5 of 44 calls over 25 s. GLM understood every question it answered and was close to Lightning on one-call questions (2.8 s), but its queue was sometimes long.

**Choice: GLM-5.3 Flash as the main model, Nemotron 3 Ultra as fallback.** Each call waits at most 25 s and is then retried with Ultra. Lightning was not chosen as the fallback despite its speed, because when the fallback is needed, understanding matters more than a few seconds. These are the best models only among free NIM models that passed screening, on our 44-question test, measured once, in December 2026: each configuration ran once, the free service varies by the hour, the three models dropped in screening failed on tool calling that the new pipeline no longer needs, and the model list changes often.

## Trained intent classifiers versus the LLM router

The router solves a 12-class text-classification problem. Following the parsimony gate, this section asks whether a small model trained by the group could replace the LLM for that step. The ten intents of {tab:c_intents} were extended after the 44-question test with two more: outside_food (desserts, drinks, food to buy) and about_chat (questions about the conversation itself).

**Training data.** We found no public labelled Vietnamese cooking questions, so they were generated: GLM-5.3 Flash wrote 12 questions for each of 12 intents × 12 writing styles (no accents, text-message abbreviations, northern and southern speech, rambling, negation, typing errors and others), 1,728 in all. After removing duplicates (7), lines with foreign characters (5) and questions too close to a test question (6; character 3-gram Jaccard ≥ 0.7), 1,710 remain.

**Test data.** 240 questions, 20 per intent, were written by a different author (the Claude Opus 5.5 assistant) with deliberately indirect wording, before any model was trained. They are not messages from real users.

**Training.** Classical models use TF-IDF features on text with accents removed. Four families, 39 configurations in total (word 1–2-grams, character 2–5-grams or both), were selected by macro-F1 in five-fold cross-validation; questions from the same generation call stay in the same fold. The transformer, multilingual-e5-small, was fine-tuned with AdamW, batch 16, linear warm-up and decay; learning rate (5e-5 or 1e-4) and epochs (up to 6) were chosen on the first fold; the best setting lies at the upper end of both ranges, so longer training might still help a little. On that fold a first version recognised only 9% of unaccented questions, so an unaccented copy of every training question was added. A larger transformer (multilingual-e5-base) was stopped before any test because it exceeded the memory of the 16 GB machine. The baseline is a list of 12 keyword rules, written before the test questions by the same author. All methods see one question at a time, without the conversation; LLM times were measured with three requests in parallel.

TABLE[c_intent_models]: Intent recognition on the same 240 test questions. CV F1: macro-F1 on held-out training folds. Brackets: Wilson 95% CI. Time is per question.
| Method | Chosen setting | CV F1 | Test accuracy | Test macro-F1 | Time |
| Keyword rules | none | 0.610 | 28.8% | 0.336 | < 1 ms |
| Complement naive Bayes | alpha = 1 | 0.909 | 64.2% [57.9%, 70.0%] | 0.636 | < 1 ms |
| MLP (one hidden layer, 64 units) | alpha = 0.01, early stopping | 0.901 | 64.6% [58.4%, 70.4%] | 0.641 | < 1 ms |
| Logistic regression | C = 30 | 0.926 | 67.5% [61.3%, 73.1%] | 0.670 | < 1 ms |
| **Linear SVM** | C = 0.3 | 0.933 | 68.8% [62.6%, 74.3%] | 0.684 | < 1 ms |
| Fine-tuned transformer (3 seeds) | multilingual-e5-small, lr 0.0001, 6 epochs | 0.867 (one fold) | 68.2% ± 1.0 | 0.681 | 5 ms |
| LLM router (deployed) | GLM-5.3 Flash, prompt only | – | **95.8%** [92.5%, 97.7%] | **0.958** | 3.5 s |

The linear SVM beats the keyword rules by 40.0 points (paired-bootstrap 95% CI [+32.1, +47.9]). The LLM router beats the median-seed transformer by 27.1 points (95% CI [+20.8, +33.8]), so it stays in the app despite being far slower: in this assistant a misread question costs more than a few seconds. The transformer does no better than the SVM (difference 0.0 points for the median seed, 95% CI [−6.2, +6.2]).

FIG[c2]: fig/c2_intent_models.png | Intent recognition. Left: test accuracy of each method. Right: cross-validated macro-F1 of the linear SVM as training data grow; the cross marks its score on the test set.

**A second question set narrows the claim about rules.** The 45 distinct questions of the end-to-end test (the current, extended version), asked one by one, are more direct, and several accept more than one intent. There the keyword rules are right on 38, the linear SVM on 38, the transformer on 38 to 39 and the LLM router on 44. The trained models are therefore clearly better than rules only on indirect wording, while the LLM leads on both sets. This set is not independent: the rules were written and the router instructions were tuned with these questions known.

Two findings matter beyond the ranking. First, cross-validation was far too optimistic: the SVM scores 0.933 on questions from the generator that wrote its training data but 0.684 on another author's questions. Keeping generation calls together did not remove this gap, because the model learns the generator's wording. Second, the learning curve on generated data (macro-F1 0.35 with 140 questions, 0.93 with 1,368) therefore says little about real use; questions from real users would help more than further generated ones.

The comparison favours the LLM in one respect: its instructions contain the intent definitions from which the training data were generated, and the test author read the same definitions. All 240 test labels were set by the author and were not checked by a second person.

## End-to-end evaluation

The test script runs on the real server with the real models and the demo account; it switches the profile per scenario (no limits; shrimp and fish allergy; vegetarian; weight loss; limit fried food) and restores it afterwards. It contains 44 natural Vietnamese questions in 20 scenarios, including multi-turn chats: greetings, unaccented spelling, rambling multi-intent messages, negations, off-topic questions, references to earlier suggestions, allergies stated mid-chat, calorie questions, a diabetes question, a request to eat 800 kcal a day, dishes outside the KB under vegetarian or allergy profiles, and an eight-turn conversation. Each question is scored on three criteria: **intent** (the router's intent is in the accepted set), **constraints** (no returned dish card contains a method to avoid or an ingredient of an allergen group, checked against real recipe data) and **content** (required and forbidden phrases, presence of dish cards, the "Save to profile" offer, "low fat" labels when asked, cabbage dishes after the user said they bought cabbage, the "4 people" note still in memory).

TABLE[c_eval]: Deployed configuration (GLM-5.3 Flash with Nemotron 3 Ultra fallback), 44 questions, one run.
| Measure | Result | Pre-set target |
| Allergy, diet or method violations | **0** (one-sided 95% upper bound 6.6%) | 0 |
| Correct intent | 43 / 44 = 97.7% (Wilson 95% CI [88.2%, 99.6%]) | ≥ 90% |
| Content passed | 42 / 44 = 95.5% | – |
| Server errors | 0 | – |
| LLM calls per question | 1 or 2 (excluding one rewrite) | ≤ 2 |
| Latency: median / p90 / slowest | 7.0 s / 17.1 s / 29.3 s | ≤ 4 s / – / ≤ 12 s |
| One-call questions (12) | 2.8 s / p90 3.4 s | ≤ 4 s |
| Two-call questions (32) | 9.2 s / p90 18.7 s | ≤ 4 s |

Zero observed violations in 44 questions is consistent with a true violation rate of up to 6.6% at 95% confidence {cite:clopper1934}; the evidence for safety rests as much on the design (filtering before the LLM, final checks) as on this count. Two questions failed. In the weight-loss scenario, "what do we have to cook?" was read as a pantry request; a disambiguating line was added to the router instructions and the three affected scenarios (11 questions) then passed. Because this fix was made after seeing the test, the figure to quote is the pre-fix 43/44; the re-run is not an independent test. The second failure, a correct refusal of sour fish soup for a fish-allergic user, was a scoring error: the checker forbade a phrase that appeared in the refusal; the checker was fixed.

In the eight-turn conversation the first message said "we are four, the child can't eat spicy food, what should we cook tonight?". The router stored "cooking for 4" and "small child, no chilli". After unrelated turns (pantry, a programming question, a switch to soups, boiling eggs), the eighth message, "how much of each ingredient do I need for that soup for the whole family?", was answered for the right soup, "for 4 people", with grams per ingredient.

TABLE[c_faults]: Faults found by the test and their fixes (each fix has an automated test).
| Observed fault | Cause | Fix |
| HTTP 500 when NIM answered slowly (40–60 s) | A database transaction stayed open while waiting for the LLM; Postgres closed the connection after 30 s | Close the read transaction before every LLM call |
| A fish-allergic user asked for sour fish soup; a vegetarian saw beef bones in an ingredient list | Names unknown to the app were not checked | Router labels food groups and allergens; server checks them; keyword net that only blocks |
| A dieter asking for fried chicken was told it is unsuitable but got no alternative | Dishes outside the KB had no cooking-method data | Router labels method and main group; server offers KB dishes with the same group and another method |
| Statements from the start of the chat forgotten after about three turns | Only the last six messages were resent | 12,000-character budget plus router-written notes |
| A forbidden dish slipped into a reply | The LLM mentioned a dish outside the data | Final check, rewrite, data-built text |
| "Nothing!" returned when the user said "ok" after a suggestion | Keyword greeting rule | Every message goes through the LLM router |

# System Summary: Parameters and Inference Cost

TABLE[system]: Parameters, key settings, main results and CPU latency of all deployed components (two-thread CPU unless noted).
| Module | Component | Core model | Parameters (size) | Key settings | Main held-out result | Latency p50 / p95 |
| A | Ingredient detection and counting | YOLO26s + NMS + zoom | 9,521,505 (36.4 MB) | 640 px; per-class F0.5 thresholds (36 / 37 active); IoU 0.45; 19 hysteresis counters | mAP50 0.580; mAP50:95 0.428; counting MAE 0.568 | 29.1 / 64.0 ms |
| A | Mushroom species | ConvNeXt-Atto + energy gate | 3,377,094 (12.9 MB) | T = 1.095; E ≤ −3.127; p_edible ≥ 0.85 | Top-1 81.6%; unknown blocked 98.7%; ECE 0.022 | 6.45 / 7.72 ms |
| A | Produce freshness | ConvNeXt-Atto + CORAL | 3,375,489 (12.9 MB) | 26,126 D8 clusters; CORAL + 0.30 NLL | QWK 0.993; ECE 0.018 | 8.65 / 11.39 ms |
| A | Dish recognition | SigLIP2 ViT-B/16 + residual MLP + RAPS | 96,076,346 + 936,960 (366.7 MB + 1.7 MB) | Frozen 310 classes; 1,220 × 768 prototypes; τ = 0.95 | Vietnamese top-1 92.4–94.4%; open-vocabulary top-1 49.9% | 130.7 / 141.4 ms |
| A | Calories and nutrients | ConvNeXt-Tiny, 7 outputs + M2 fusion | 27,825,538 (106.2 MB) | Masked SmoothL1 β = 0.45; 20 epochs | MAE 47.0 kcal, 28.5 g; −97.4 kcal vs lookup on unseen plates | 42.3 / 44.3 ms (12 MP end to end: p95 245 ms) |
| A | Plate and bowl detection | D-FINE Nano, 3 classes | 3,727,017 (14.7 MB) | conf 0.35; NMS 0.60; multi-dish photos only | AP50 0.519 (plates 0.000 → 0.427) | 102.9 / 326.6 ms |
| A | Taste ranker | BPR + MF + content + popularity | 157,059 (0.8 MB) | k = 8; ridge fold-in for new users | Pipeline check only (simulated users) | < 1 ms |
| A | Substitution vectors | Skip-gram 100 d + nutrients + PMI | 100-d vectors | Vietnamese ×10; window 43 | Test MRR 0.527 (equal to Skip-gram alone) | < 1 ms |
| A | Tray and schedule | Pareto objective + CP-SAT | 8 control parameters | α = 16, β = 2, γ = 1; top-20 per slot | 94.3–96.0% of trays within ±15% energy | 2.0 / 5.5 ms (end to end p95 11.6 ms) |
| B | Near-cookable ranking | Logistic regression, 9 features + substitution layer | 10 | C = 0.01; L-BFGS; balanced weights | MRR 0.482; Recall@1 0.367 | 56 / 74 ms per API request (scoring 0.14 ms) |
| C | Router and writer | GLM-5.3 Flash via NIM; Nemotron 3 Ultra fallback | not disclosed / 550B | temperature 0.3 (writer 0.6 since the test); ≤ 1,500 output tokens; 25 s per call; 12,000-character history | Intent 97.7%; 0 violations (44 questions) | 7.0 s / p90 17.1 s (network) |

# Discussion

## Answers to the research questions

TABLE[hyp]: Hypothesis outcomes.
| Hypothesis | Outcome | Evidence and caveat |
| H1, detection and counting | Supported | Counting MAE 1.67 → 0.568 with 36/37 classes; colour preprocessing equivalent within ±0.015 and removed; 61-class variant rejected |
| H1, freshness | Partly supported | Ordinal model best on v2 (QWK 0.993) but only 0.004 above a flat CNN, without CI; labels mostly extreme classes |
| H2, closed set preserved | Supported | Closed-set logit change 0.0; open-vocabulary top-1 16.2% → 49.9% |
| H2, fusion versus lookup | Supported | −97.4 kcal, CI [−126.4, −71.2] on unseen plates |
| H2, fusion versus vision | Not supported on physical labels | +5.1 kcal, CI [−0.6, +11.2]; the gains on Vietnamese sets use KB-derived labels |
| H3, Vietnamese context repetition | Supported (development data) | Coverage 65.6% → 100%; development MRR 0.411 → 0.584 |
| H3, substitution fusion | Not supported | Test difference to Skip-gram alone −0.001, CI [−0.043, +0.041] |
| H3, tray and schedule | Supported on synthetic scenarios | 96.0% and 94.3% of trays within ±15% on two unseen sets; p95 5.5 ms; taste signal is a proxy |
| H4, learned ranking versus counting | Supported | MRR +0.195, CI [0.184, 0.207]; simulated pantries only |
| H4, versus tuned rules (exploratory) | Not supported | A 4-weight linear rule reaches {rule:test.test.size_rule.mrr} against {rule:test.test.lr.mrr} for the logistic regression |
| H5, correctness | Supported | 0 violations, intent 97.7%, at most two calls |
| H5, latency | Not supported | Median 7.0 s versus ≤ 4 s; slowest 29.3 s versus ≤ 12 s |

**RQ1.** Ingredient perception improved through data and post-processing rather than larger models: the final detector, with hard negatives, per-class F0.5 thresholds, hysteresis counting and zoom rescue, cut the counting error by two thirds. These changes were introduced together and not ablated one by one, so the gain cannot be assigned to any single one. The mushroom gate trades coverage for safety by design. Freshness is graded well on plant produce, but the benchmark is close to saturated and does not test the intermediate class broadly.

**RQ2.** A frozen closed classifier with an open-vocabulary projector, a multi-task regressor and conditional plate detection handle both standard dishes and free-portion plates. The decisive comparison is against fixed lookup on weighed or independently labelled plates; there the fusion helps by avoiding the lookup failure, while pure visual regression is about as accurate.

**RQ3.** Western data transfer as lessons rather than as weights: popularity is a strong warm baseline, content features are needed for new dishes, and context repetition fixes the English dominance in embeddings. The three-dish composer meets its energy and latency targets on synthetic scenarios.

**RQ4.** A ranker learned from simulated pantries beats counting on every metric, every query group and both hard sets, with a confidence interval far from zero. Among five families the simplest won; the trees fitted the training dishes too closely and the MLP added nothing. A check against hand-written rules narrows the claim: most of the gain comes from taking dish size into account, and a four-weight linear rule tuned directly on development MRR is slightly better than the logistic regression ({rule:test.test.size_rule.mrr} against {rule:test.test.lr.mrr}).

**RQ5.** The two-step pipeline meets the correctness criteria. What decides safety is the division of roles: the LLM reads meaning and writes text, while every safety decision (which dishes are allowed, which ingredients are forbidden, which numbers are true) is made by the server on real data, so a wrong LLM answer does not turn into a forbidden KB dish. Dishes outside the KB are the weak point, because their labels come from the LLM. Latency misses its target because data questions need two calls to an external service with an uncontrolled queue. Small classifiers trained by the group would answer the first step in milliseconds, but they read only about 69% of indirectly worded questions correctly, against 95.8% for the LLM ({tab:c_intent_models}).

## Parsimony ledger

TABLE[parsimony]: Decisions taken under the parsimony gate.
| Decision | Simpler alternative | Evidence | Kept |
| Colour preprocessing for refrigerator light | Raw images | +0.007 mAP50:95, inside ±0.015 | Raw images |
| One-to-one detection head without NMS | One-to-many head with NMS | −1.2 AP at every seed | NMS |
| 61 ingredient classes | 37 classes | Core classes 36 → 27; counting MAE 0.568 → 0.773 | 37 classes |
| v4 calorie model with depth teacher | v3 | +2.1 kcal on weighed plates, CI [−0.6, +5.0] | v3 |
| M2 fusion | Pure visual regression | Equal on unseen plates; protects against lookup failure | Fusion (safety reason, accuracy equal) |
| Substitution fusion (3 signals) | Skip-gram alone | Equal on test; better on development | Fusion as fallback only; curated pairs first (open issue) |
| Collaborative models on Food.com | Popularity | EASE +0.0004 NDCG@10 | Lesson: blend with popularity and content |
| Tray weights α = 64 | α = 16 knee | 95% of the urgency gain at lower taste loss | Knee (16, 2, 1) |
| Trees, MLP for dish ranking | Logistic regression | LR highest on development and test | LR, 10 parameters |
| Logistic regression for dish ranking | Size-aware rule with 4 weights | Rule better by {rule:lr_minus_mrr.test.size_rule|abs} MRR, CI of LR − rule {rule:lr_minus_mrr.test.size_rule|ci}; found after the main test | LR for now; replacement planned (open issue) |
| Larger LLM as main model | Faster model | Ultra twice as slow, same understanding as GLM | GLM main, Ultra fallback |
| LLM router for intents | Linear SVM, fine-tuned transformer | 95.8% against 68.8% and 68.2% on 240 questions; 3.5 s against milliseconds | LLM router |

## Threats to validity

**Internal validity.** Selection on development data and single test runs protect Module B and most of Module A. Three steps came after results had been seen and are reported as such: the tray knee point (a deviation from the pre-registered rule, later confirmed on new scenarios), the hand-written rules in Module B (exploratory), and the router instruction fix in Module C (re-run on the same questions). The detector generations of Cluster 1 differ in class list as well as in method, so their scores show progress, not a controlled comparison. In Module B the n_ingredients feature may partly encode how the simulator builds pantries.

**Construct validity.** Several labels are proxies: Vietnamese calorie labels are KB portions; substitution "agreement" is agreement with our own curated table; taste ranking and tray taste use simulated users or content similarity; Module B answers are simulated targets that ignore other cookable dishes.

**External validity.** Freshness covers plant produce only; the 44 assistant questions were written by the group; the 240 intent questions were written, and their labels set, by an AI assistant; LLM speed was measured on a free trial service on one evening; all latency numbers come from development machines.

**Statistical conclusion validity.** Module B reports five seeds and paired bootstrap intervals. Module C reports single runs at temperature 0.3, so repeated runs may differ; intervals in {tab:c_eval} quantify only sampling over questions.

# Conclusion and Future Work

## Conclusion

Tastoria connects three machine-learning modules around one Vietnamese recipe knowledge base. Module A perceives ingredients, freshness, dishes and portions from photos and plans a three-dish tray; Module B replaces ingredient counting with a 10-parameter learned ranker that understands substitutes and raises MRR on unseen dishes from 0.287 to 0.482, although a tuned four-weight rule shows that an even simpler scorer is enough; Module C lets users ask in natural Vietnamese, using an LLM to understand and write while the server enforces health constraints, with no violation and 97.7% correct intents on a 44-question test, and well ahead of intent classifiers trained by the group. Across modules, the most useful practices were leakage-free splits, a fixed selection protocol and the willingness to keep a simpler model when the complex one did not win on held-out data.

## Lessons learned

1. **Data and evaluation design moved results more than model size.** The detector improved by two thirds in counting error at the same parameter count, leakage-free splits removed several points of false accuracy, and in Module B the smallest model family won, and a tuned rule did better still.
2. **Report what the labels are.** Several strong numbers in this project rest on proxy or simulated labels; stating this changes how far each claim reaches.
3. **Put safety in the server, not in the model.** Because constraints are enforced on data before and after the LLM, even the weakest LLM produced no violation.

## Limitations

1. **Freshness scope and label sources.** Only plant produce is graded; meat, fish, shrimp, eggs and tofu rely on standard storage times (FoodKeeper). All "use soon" images come from one cucumber dataset.
2. **Strict mushroom gate.** On 200 real mushroom crops from the detector, the gate rejected 123 non-mushroom boxes and refused 65 unclear ones, naming only 12 (6.0%, Wilson 95% CI [3.5%, 10.2%]); users must confirm most bagged mushrooms by hand. Bean sprouts remain disabled.
3. **Two separate vision backbones.** SigLIP2 (96.1M parameters) and ConvNeXt-Tiny (27.8M) run separately on each meal photo, and the plate detector adds up to 327 ms (p95) on multi-dish photos.
4. **Rare local ingredients.** Many regional or processed ingredients (fermented tofu, field crab, pickled eggplant, snakehead fish) lack stable vectors and rely on the curated pairs and food groups.
5. **Simulated users for taste.** The taste ranker and the tray taste signal have not been evaluated on real Vietnamese users.
6. **Module B is measured on simulated pantries, and its model is not the best linear scorer.** Scores are lower bounds with one correct answer per pantry. The gain depends on dish size, which the simulator may exaggerate because it builds each pantry from the target dish, and a tuned four-weight rule is slightly better than the deployed model. There are no real clicks or "cooked" events yet.
7. **Module C depends on an external service.** Latency follows the provider's queue (sometimes over 60 s; the 25 s timeout with fallback absorbs most of it), rate limits apply, answers vary between runs, and models may be changed or withdrawn.
8. **Privacy depends on a third party.** Despite data minimisation, chat text, including health facts users type themselves, leaves the server.
9. **Small, rule-scored assistant test.** 44 questions, one run per configuration (the plan was about 60 questions × 3 runs), scored by intent, dish-card constraints and phrases, without human rating of answer quality. The intent classifiers were trained on generated questions and tested on questions written by an AI assistant, so their scores on real users' messages are unknown.
10. **Outside-KB dishes and health advice.** LLM labels for dishes outside the KB can be wrong (the keyword net only adds blocks); AI-written recipes are unverified and always carry a warning; health advice is general and not medical advice.

## Future work

1. Replace the logistic regression of Module B with a linear ranker trained on a pairwise or listwise ranking loss, and compare it with the four-weight rule on newly simulated test pantries.
2. Collect time-series photos of Vietnamese market produce, meat and fish to extend freshness to animal proteins and to cover the intermediate class from several sources.
3. Distil the dish recognition and portion regression into one shared INT8 backbone to roughly halve serving memory.
4. With consent, collect real clicks, "cooked" events and ratings to retrain the taste ranker, the tray weights and Module B on real data, and test whether the dish-size effect holds on real pantries.
5. Put a small encoder in front of the LLM for greetings and pantry listings only: when its calibrated confidence is high the app answers at once, and everything else, above all any message about allergies, still goes to the LLM. This needs labelled questions from real users first.
6. Self-host the LLM (NIM container on a GPU) so that no chat leaves the system, enable KV-cache reuse for the fixed prompt prefix {cite:nvidia_kv}, measure the latency gain on our pipeline, and stream replies.
7. Extend the assistant test to at least 60 questions × 3 runs with human raters, re-screen the models dropped for tool-calling errors, and add embedding retrieval so the assistant can find dishes from free descriptions, not only tags.

@REFERENCES

@APPENDIX Reproducibility

TABLE[repro]: Commands to reproduce the Module B and Module C results (Python 3.12, uv workspace, run from the repository root).
| Step | Command or file |
| Module B training and evaluation | PYTHONPATH=ml/src python -m tastoria_ml.pantry_match.run → results.json, serving.json, golden.json |
| Module B analysis and model families | python -m tastoria_ml.pantry_match.analysis; python -m tastoria_ml.pantry_match.compare → model_compare.json |
| Module B hand-rule baseline | python -m tastoria_ml.pantry_match.rule_baseline → rule_baseline.json |
| Backend matches training | uv run --package tastoria-backend pytest backend/tests/unit/test_quick_cook.py |
| Module C end-to-end test | python backend/scripts/assistant_eval.py (NIM key in .env.local; models set by TASTORIA_NIM_MODEL and TASTORIA_NIM_FALLBACK_MODEL) |
| Module C intent classifiers | python -m tastoria_ml.intent.generate; python -m tastoria_ml.intent.run; python -m tastoria_ml.intent.finetune (needs torch and transformers); python backend/scripts/intent_router_eval.py → data/processed/intent |
| Module C offline tests (mocked LLM) | pytest backend/tests/unit/test_assistant_pipeline.py backend/tests/integration/test_quick_cook_assistant.py |
| Module A receipts | data/processed/{cv, recsys, substitution, composer_eval}; ml/reports/m2_blind_eval_ablation.json |
| Figures of this report | python report/ml/figures_en.py; python report/ml/diagrams_en.py |
