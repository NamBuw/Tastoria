"""English flow diagrams for the combined Machine Learning report (drawn with matplotlib; no Graphviz needed).

    python report/ml/diagrams_en.py      → report/ml/fig/d*.png (300 dpi)
"""

from __future__ import annotations

import textwrap
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch, Polygon

plt.rcParams["font.family"] = ["Calibri", "Arial", "DejaVu Sans"]  # narrow faces keep labels large
OUT = Path(__file__).resolve().parent / "fig"

STYLE = {  # fill, edge
    "A": ("#dbe9f6", "#2a6fb0"),  # module A (recognition)
    "B": ("#fde7d9", "#d9622b"),  # module B (recommendation)
    "C": ("#dff3e8", "#2a9d63"),  # module C (assistant)
    "data": ("#fff6d6", "#b38f00"),
    "proc": ("#f3f3f3", "#6b6b6b"),
    "io": ("#ede7f6", "#6a4fb3"),
    "bad": ("#fde2e2", "#c0392b"),
    "dec": ("#ffffff", "#444444"),
}


class Diagram:
    def __init__(self, w: float, h: float, scale: float = 0.78):
        self.fig, self.ax = plt.subplots(figsize=(w * scale, h * scale))
        self.ax.set_xlim(0, w)
        self.ax.set_ylim(0, h)
        self.ax.axis("off")
        self.nodes: dict[str, tuple[float, float, float, float, str]] = {}
        self.labels: list = []

    def group(self, x0, y0, x1, y1, title, kind="proc"):
        fill, edge = STYLE[kind]
        self.ax.add_patch(FancyBboxPatch((x0, y0), x1 - x0, y1 - y0, boxstyle="round,pad=0.02,rounding_size=0.2",
                                         fc=fill, ec=edge, lw=1.0, ls="--", alpha=0.35, zorder=0))  # fmt: skip
        self.ax.text(x0 + 0.15, y1 - 0.12, title, ha="left", va="top", fontsize=13, fontweight="bold", color=edge)

    def box(self, key, x, y, w, h, text, kind="proc", fs=8.0, bold=False):
        fill, edge = STYLE[kind]
        if kind == "dec":
            pts = [(x, y + h / 2), (x + w / 2, y), (x, y - h / 2), (x - w / 2, y)]
            self.ax.add_patch(Polygon(pts, closed=True, fc=fill, ec=edge, lw=1.2, zorder=2))
        else:
            style = "round,pad=0.02,rounding_size=0.12"
            self.ax.add_patch(FancyBboxPatch((x - w / 2, y - h / 2), w, h, boxstyle=style, fc=fill, ec=edge, lw=1.2,
                                             zorder=2))  # fmt: skip
            if kind == "data":  # database look: a second line under the top edge
                self.ax.plot([x - w / 2 + 0.05, x + w / 2 - 0.05], [y + h / 2 - 0.12] * 2, color=edge, lw=0.8,
                             zorder=3)  # fmt: skip
        yy = y - 0.05 if kind == "data" else y
        self.labels.append(self.ax.text(x, yy, text, ha="center", va="center", fontsize=fs, zorder=4,
                                        fontweight="bold" if bold else "normal", linespacing=1.15))  # fmt: skip
        self.nodes[key] = (x, y, w, h, kind)

    def port(self, key, side):
        x, y, w, h, _ = self.nodes[key]
        return {"l": (x - w / 2, y), "r": (x + w / 2, y), "t": (x, y + h / 2), "b": (x, y - h / 2)}[side]

    def _auto(self, a, b):
        xa, ya = self.nodes[a][:2]
        xb, yb = self.nodes[b][:2]
        if abs(xb - xa) >= abs(yb - ya):
            return ("r", "l") if xb > xa else ("l", "r")
        return ("b", "t") if yb < ya else ("t", "b")

    def edge(self, a, b, label=None, sides=None, via=(), dashed=False, color="#333333", lpos=0.5, loff=(0, 0.12),
             fs=11.5):
        sa, sb = sides or self._auto(a, b)
        pts = [self.port(a, sa), *via, self.port(b, sb)]
        ls = (0, (4, 3)) if dashed else "-"
        for p, q in zip(pts[:-2], pts[1:-1], strict=False):
            self.ax.plot([p[0], q[0]], [p[1], q[1]], color=color, lw=1.1, ls=ls, zorder=1)
        self.ax.add_patch(FancyArrowPatch(pts[-2], pts[-1], arrowstyle="-|>", mutation_scale=11, color=color,
                                          lw=1.1, ls=ls, zorder=1, shrinkA=0, shrinkB=1))  # fmt: skip
        if label:
            # put the label on the longest segment
            segs = list(zip(pts[:-1], pts[1:], strict=False))
            p, q = max(segs, key=lambda s: abs(s[1][0] - s[0][0]) + abs(s[1][1] - s[0][1]))
            lx, ly = p[0] + (q[0] - p[0]) * lpos + loff[0], p[1] + (q[1] - p[1]) * lpos + loff[1]
            self.ax.text(lx, ly, label, ha="center", va="bottom", fontsize=fs, color="#222222", style="italic",
                         zorder=5, bbox={"fc": "white", "ec": "none", "pad": 0.6, "alpha": 0.85})  # fmt: skip

    def legend(self, items, x, y):
        for i, (kind, text) in enumerate(items):
            fill, edge = STYLE[kind]
            self.ax.add_patch(FancyBboxPatch((x, y - i * 0.5 - 0.13), 0.35, 0.26, boxstyle="round,pad=0.01",
                                             fc=fill, ec=edge, lw=1.0))  # fmt: skip
            self.ax.text(x + 0.48, y - i * 0.5, text, va="center", fontsize=12)

    def autofit(self, cap: float):
        """Set every box label to the largest size that fits its box, re-wrapping lines when that helps, then level
        the sizes so one figure does not mix very small and very large text."""
        self.fig.canvas.draw()
        ren = self.fig.canvas.get_renderer()
        inv = self.ax.transData.inverted()

        def size_of(t, text, fs):
            t.set_text(text)
            t.set_fontsize(fs)
            bb = t.get_window_extent(ren).transformed(inv)
            return bb.width, bb.height

        picks = []
        for t, (_, _, w, h, kind) in zip(self.labels, self.nodes.values(), strict=True):
            fw, fh = (0.62, 0.56) if kind == "dec" else (0.93, 0.84 if kind == "data" else 0.9)
            original = t.get_text()
            lines = original.split("\n")
            head = [lines[0]] if len(lines) > 2 and lines[0].startswith(("Cluster", "Module", "STEP", "SERVER")) else []
            words = " ".join(lines[len(head):])
            options = {original}
            if kind != "dec":
                options |= {"\n".join(head + textwrap.wrap(words, n, break_on_hyphens=False)) for n in range(10, 60)}
            best = (0.0, original)
            for text in sorted(options, key=lambda x: (x != original, x.count("\n"))):
                bw, bh = size_of(t, text, 10)
                fs = min(cap, 10 * fw * w / bw, 10 * fh * h / bh)
                if fs > best[0] * 1.04:
                    best = (fs, text)
            picks.append((t, *best))
        floor = min(p[1] for p in picks)
        for t, fs, text in picks:
            t.set_text(text)
            t.set_fontsize(min(fs, floor * 1.25))
        return floor

    def save(self, name, cap=14.5):
        OUT.mkdir(parents=True, exist_ok=True)
        low = self.autofit(cap)
        print_w = min(6.28, 7.6 * self.fig.get_size_inches()[0] / self.fig.get_size_inches()[1])
        print(f"{name}: smallest label {low * print_w / self.fig.get_size_inches()[0]:.1f} pt in print")
        self.fig.savefig(OUT / name, dpi=300, bbox_inches="tight", pad_inches=0.04, facecolor="white")
        plt.close(self.fig)


def architecture():
    d = Diagram(18.5, 9.6)
    d.box("fp", 1.6, 7.9, 2.6, 1.0, "Fridge / countertop\nphoto", "io")
    d.box("mp", 1.6, 4.4, 2.6, 1.0, "Meal photo", "io")
    d.box("c1", 5.4, 7.9, 3.4, 1.9, "Cluster 1\nIngredient detection & counting\n(YOLO26s), mushroom safety\ngate, "
          "produce freshness\n(ConvNeXt-Atto)", "A")  # fmt: skip
    d.box("c2", 5.4, 4.4, 3.4, 1.9, "Cluster 2\nDish recognition (SigLIP2),\nplate separation (D-FINE),\n"
          "calorie regression\n(ConvNeXt-Tiny) + M2 fusion", "A")  # fmt: skip
    d.box("pantry", 9.6, 8.1, 2.9, 1.0, "Pantry\n(lots, quantity, urgency U)", "data")
    d.box("kb", 9.6, 6.5, 2.9, 1.2, "Knowledge base:\n569 recipes,\n1,107 ingredients", "data",
          fs=7.4)  # fmt: skip
    d.box("profile", 9.6, 4.9, 2.9, 1.0, "User profile\n(allergies, diet, avoid fried)", "data")
    d.box("log", 9.6, 3.3, 2.9, 1.0, "Energy log\n(kcal eaten, budget)", "data")
    d.box("c3", 13.7, 8.1, 3.3, 1.5, "Cluster 3\nTaste ranking, substitution,\n3-dish tray + cooking\nschedule (CP-SAT)",
          "A")  # fmt: skip
    d.box("mb", 13.7, 5.9, 3.3, 1.4, "Module B — Cluster 4\nNear-cookable dish ranking\n(logistic regression, 9 features)",
          "B")  # fmt: skip
    d.box("mc", 13.7, 3.2, 3.3, 1.9, "Module C — Cluster 5\nLLM router → server step\n(hard constraints, top-K)\n→ "
          "LLM writer + final checks", "C")  # fmt: skip
    d.box("q", 13.7, 0.9, 3.0, 0.8, "User question (Vietnamese)", "io")
    d.box("s1", 17.3, 8.1, 2.1, 0.9, "Meal-tray\nscreen", "io")
    d.box("s2", 17.3, 5.9, 2.1, 0.9, "Quick-cook\ntab", "io")
    d.box("s3", 17.3, 3.2, 2.1, 0.9, "Assistant\ntab", "io")
    d.edge("fp", "c1")
    d.edge("mp", "c2")
    d.edge("c1", "pantry", sides=("r", "l"))
    d.edge("c2", "log", sides=("r", "l"), via=[(7.6, 4.4), (7.6, 3.3)])
    for src in ("pantry", "kb"):
        d.edge(src, "c3", sides=("r", "l"))
    for src in ("pantry", "kb", "profile"):
        d.edge(src, "mb", sides=("r", "l"))
    for src in ("pantry", "profile", "log"):
        d.edge(src, "mc", sides=("r", "l"))
    d.edge("mb", "mc", "top-K dishes", sides=("b", "t"), loff=(0.75, -0.1))
    d.edge("q", "mc", sides=("t", "b"))
    d.edge("c3", "s1")
    d.edge("mb", "s2")
    d.edge("mc", "s3")
    d.legend([("A", "Module A — Recognition (Clusters 1–3)"), ("B", "Module B — Recommendation (Cluster 4)"),
              ("C", "Module C — Kitchen assistant (Cluster 5)"), ("data", "Shared state"),
              ("io", "Input / app screen")], 0.4, 2.4)  # fmt: skip
    d.save("d1_architecture.png")


def lanes(name, rows, w=17.0, col_w=(4.6, 5.2, 5.2), title_kind="A"):
    """Three-step lanes: rows = [(title, step1, step2, step3), ...]."""
    h = 2.3 * len(rows) + 0.1
    d = Diagram(w, h)
    xs = [0.3 + col_w[0] / 2, 0.3 + col_w[0] + 0.6 + col_w[1] / 2, 0.3 + col_w[0] + col_w[1] + 1.2 + col_w[2] / 2]
    for i, (title, s1, s2, s3) in enumerate(rows):
        y = h - 1.35 - i * 2.3
        d.box(f"a{i}", xs[0], y, col_w[0], 1.65, s1, "data", fs=7.6)
        d.box(f"b{i}", xs[1], y, col_w[1], 1.65, s2, title_kind, fs=7.6)
        d.box(f"c{i}", xs[2], y, col_w[2], 1.65, s3, "proc", fs=7.6)
        d.edge(f"a{i}", f"b{i}")
        d.edge(f"b{i}", f"c{i}")
        d.ax.text(0.3, y + 0.92, title, fontsize=13, fontweight="bold", color=STYLE[title_kind][1], va="bottom")
    d.save(name)


def cluster1():
    lanes("d2_cluster1.png", [
        ("(a) Ingredient detection and counting",
         "37-class images, cleaned with pHash\n+ cooked-dish images with no boxes\n(hard negatives, ×2)",
         "Fine-tune YOLO26s (640×640),\nbatch 16, lr0 = 0.002, cosine LR,\nclose_mosaic = 4, best epoch 8",
         "Per-class F0.5 thresholds (36/37 active)\n+ 19 hysteresis counting thresholds\n+ second-pass zoom rescue"),
        ("(b) Mushroom species with a safety gate",
         "4,510 images, 8 mushroom classes,\nSigLIP2 noise filtering\n+ 1/√c_k class-balanced sampling",
         "Train ConvNeXt-Atto (224×224),\nAdamW (1e-3 head / 2.5e-4 body), OneCycleLR,\n18 epochs, EMA 0.999, smoothing 0.04",
         "Temperature T = 1.095 + energy E ≤ −3.127\n+ FungiCLEF-style gate\n(p_edible ≥ 0.85, p_unknown ≤ 0.03)"),
        ("(c) Ordinal produce freshness",
         "33,975 produce images,\n26,126 D8 pHash clusters\n(0 overlap between splits)",
         "ConvNeXt-Atto ordinal regression,\nCORAL + 0.30 · NLL loss,\ntwo-phase, domain-balanced training",
         "Selective abstention on 3,573\ncalibration images → urgency U(i)\nused by Cluster 3"),
    ])  # fmt: skip


def cluster2():
    d = Diagram(18.0, 8.6)
    d.group(0.2, 5.3, 17.8, 8.5, "TRAINING (closed set never broken)", "A")
    d.box("t1a", 2.9, 7.3, 4.8, 1.2, "Phase 1: SigLIP2 ViT-B/16\non 310 closed dish classes", "A", fs=7.6)
    d.box("t1b", 2.9, 5.95, 4.8, 1.0, "Phase 2: freeze all 96M weights (logit drift 0.0),\nlearn a Residual MLP onto "
          "1,220 text prototypes (768-d)", "A", fs=7.2)  # fmt: skip
    d.box("t2a", 8.95, 7.3, 5.0, 1.2, "Nutrition5k (×4) + 17,118 pixel masks\n+ MM-Food + 3,500 Vietnamese dishes",
          "data", fs=7.6)  # fmt: skip
    d.box("t2b", 8.95, 5.95, 5.0, 1.0, "ConvNeXt-Tiny, 7 outputs, masked SmoothL1 (β = 0.45)\non z-scores, AdamW "
          "3.5e-4–4e-4, cosine, 20 epochs", "A", fs=7.2)  # fmt: skip
    d.box("t3a", 14.85, 7.3, 4.8, 1.2, "2,600 LVIS images,\n3 tableware classes (plate, bowl, cup)", "data", fs=7.6)
    d.box("t3b", 14.85, 5.95, 4.8, 1.0, "Fine-tune D-FINE Nano (640×640)\nflat plate AP50: 0.0 → 0.427", "A", fs=7.4)
    for a, b in (("t1a", "t1b"), ("t2a", "t2b"), ("t3a", "t3b")):
        d.edge(a, b)
    d.box("in", 1.6, 2.7, 2.8, 1.1, "Meal photo\n(EXIF rotation,\nRGB normalisation)", "io", fs=7.6)
    d.box("cal", 6.2, 3.95, 4.4, 1.2, "ConvNeXt-Tiny v3 (224×224): 5 nutrients\n+ food area + multi-dish score", "A",
          fs=7.4)  # fmt: skip
    d.box("dish", 6.2, 1.45, 4.4, 1.3, "SigLIP2 dual head (224×224): 310 logits\n+ 768-d open embedding,\n"
          "RAPS set (τ = 0.95) + OOD gate", "A", fs=7.4)  # fmt: skip
    d.box("dec", 10.5, 3.95, 2.6, 1.3, "multi-dish\nphoto?", "dec", fs=7.2)
    d.box("plate", 10.5, 1.45, 3.4, 1.3, "D-FINE Nano: crop up to\n4 main plates/bowls →\nclassify each dish", "A", fs=7.4)
    d.box("fuse", 15.4, 2.7, 4.4, 1.9, "M2 fusion: visual regression\n+ standard portion from the KB\n(FCT 2007)\n→ kcal ± 80% CI, "
          "grams, macros,\nbalance grade A–D", "proc", fs=7.4)  # fmt: skip
    d.ax.text(0.3, 4.95, "SERVING (real-time fusion)", fontsize=13, fontweight="bold", color=STYLE["A"][1])
    d.edge("in", "cal", sides=("r", "l"), via=[(3.6, 2.7), (3.6, 3.95)])
    d.edge("in", "dish", sides=("r", "l"), via=[(3.6, 2.7), (3.6, 1.45)])
    d.edge("cal", "dec")
    d.edge("dec", "plate", "yes", sides=("b", "t"), loff=(0.3, -0.1))
    d.edge("dec", "fuse", "no (single dish)", sides=("r", "l"), via=[(13.0, 3.95), (13.0, 3.2)], lpos=0.5)
    d.edge("plate", "fuse", sides=("r", "l"), via=[(13.0, 1.45), (13.0, 2.2)])
    d.edge("dish", "plate", sides=("r", "l"))
    d.save("d3_cluster2.png")


def cluster3():
    d = Diagram(18.0, 8.6)
    d.group(0.2, 3.5, 9.1, 8.5, "BRIDGING WESTERN DATA TO THE VIETNAMESE KITCHEN", "A")
    d.box("fc", 2.1, 6.5, 3.4, 1.4, "Food.com:\n498,607 positive interactions,\n231,637 recipes", "data", fs=7.6)
    d.box("law", 6.9, 7.25, 3.8, 1.1, "Lessons: popularity ≈ best\nwarm model; content features\nhelp cold items",
          "proc", fs=7.2)  # fmt: skip
    d.box("w2v", 6.9, 5.75, 3.8, 1.2, "Skip-gram on recipes + EN–VI synonyms\n(Vietnamese ×10): 100-d, window 43,\n"
          "10 negatives, 10 epochs", "A", fs=7.0)  # fmt: skip
    d.box("nut", 2.1, 4.3, 3.4, 1.0, "FCT 2007 & USDA nutrients\n+ PMI", "data", fs=7.4)
    d.box("sub", 6.9, 4.3, 3.8, 1.2, "Hybrid substitution vector\n0.60·W2V + 0.35·nutrients + 0.05·PMI\n"
          "(used after the 650 expert pairs)", "A", fs=7.0)  # fmt: skip
    d.edge("fc", "law", sides=("r", "l"), via=[(4.4, 6.8), (4.4, 7.25)])
    d.edge("fc", "w2v", sides=("r", "l"), via=[(4.4, 6.2), (4.4, 5.75)])
    d.edge("nut", "sub", sides=("r", "l"))
    d.edge("w2v", "sub", sides=("b", "t"))
    d.group(9.6, 0.2, 17.8, 8.5, "THREE-DISH TRAY AND COOKING SCHEDULE", "A")
    d.box("rank", 13.7, 7.25, 6.4, 1.3, "Hybrid factor ranker (569 Vietnamese dishes)\n0.50·BPR + 0.30·MF + 0.15·content "
          "+ 0.05·popularity;\nnew users: closed-form Ridge fold-in", "A", fs=7.2)  # fmt: skip
    d.box("tray", 13.7, 4.3, 6.4, 1.6, "Tray search on shared pantry stock (top-20 per slot:\nmain, vegetable, soup);\n"
          "Pareto knee α = 16, β = 2, γ = 1; rice 0.5–3.0 bowls", "proc", fs=7.2)  # fmt: skip
    d.box("cp", 13.7, 1.5, 6.4, 1.2, "OR-Tools CP-SAT: parallel cooking schedule\non 1–3 burners (solve p95 = 5.51 ms)",
          "proc", fs=7.4)  # fmt: skip
    d.edge("law", "rank", sides=("r", "l"))
    d.edge("rank", "tray", sides=("b", "t"))
    d.edge("sub", "tray", sides=("r", "l"))
    d.edge("tray", "cp", sides=("b", "t"))
    d.save("d4_cluster3.png")


def module_b_training():
    d = Diagram(18.0, 7.0)
    d.box("kb", 1.8, 6.0, 3.0, 1.2, "Knowledge base:\n569 dishes\n+ 650 substitution pairs", "data", fs=7.4)
    d.box("split", 5.6, 6.0, 3.6, 1.2, "Split TARGET DISHES:\ntrain / dev / test =\n60 / 20 / 20 per seed", "proc", fs=7.4)
    d.box("sim", 9.9, 6.0, 4.0, 1.2, "Simulate pantries, 5 per dish:\ndrop 0–2 ingredients, substitute\n(p = 0.35), add 3–8 "
          "noise items", "B", fs=7.2)  # fmt: skip
    d.box("feat", 14.4, 6.0, 3.8, 1.2, "Layer-1 matching →\n9 features for all\n569 dishes per pantry", "B", fs=7.4)
    d.box("neg", 14.4, 3.6, 3.8, 1.2, "Sampling per query: 1 positive\n+ 15 hard negatives + 15 random", "proc",
          fs=7.2)  # fmt: skip
    d.box("fit", 9.9, 3.6, 4.0, 1.2, "Train 5 model families\non small hyper-parameter grids", "B", fs=7.4)
    d.box("dev", 5.6, 3.6, 3.0, 1.6, "Dev MRR\n(mean of\n5 seeds)", "dec", fs=7.4)
    d.box("test", 1.8, 3.6, 3.2, 1.6, "Best config per family:\nTEST run once, 2 hard sets,\npaired bootstrap",
          "proc", fs=7.0)  # fmt: skip
    d.box("pick", 5.6, 1.2, 3.6, 1.0, "Chosen: logistic regression,\nL2, C = 0.01", "B", fs=7.6, bold=True)
    d.box("re", 9.9, 1.2, 3.4, 1.0, "Retrain on\ntrain + dev", "proc", fs=7.6)
    d.box("serv", 13.7, 1.8, 3.2, 0.8, "serving.json:\ncoefficients, scaler, IDF", "data", fs=6.8)
    d.box("gold", 13.7, 0.6, 3.2, 0.8, "golden.json:\nparity-test values", "data")
    d.box("be", 16.9, 1.8, 1.9, 1.1, "Backend\nrecomputes\nwith NumPy", "B", fs=7.0)
    d.edge("kb", "split")
    d.edge("split", "sim")
    d.edge("sim", "feat")
    d.edge("feat", "neg", sides=("b", "t"))
    d.edge("neg", "fit", sides=("l", "r"))
    d.edge("fit", "dev", sides=("l", "r"))
    d.edge("dev", "test", sides=("l", "r"))
    d.edge("dev", "pick", sides=("b", "t"))
    d.edge("pick", "re", sides=("r", "l"))
    d.edge("re", "serv", sides=("r", "l"), via=[(11.85, 1.2), (11.85, 1.8)])
    d.edge("re", "gold", sides=("r", "l"), via=[(11.85, 1.2), (11.85, 0.6)])
    d.edge("serv", "be", sides=("r", "l"))
    d.edge("gold", "be", sides=("r", "b"), via=[(16.9, 0.6)], dashed=True)
    d.save("d5_moduleB_training.png")


def module_b_serving():
    d = Diagram(18.6, 5.2)
    d.box("lots", 1.7, 3.9, 2.9, 1.1, "Pantry lots\nstill usable", "data", fs=7.6)
    d.box("lim", 1.7, 1.4, 2.9, 1.2, "Profile: allergies, diet,\ncooking methods\nto avoid", "data", fs=7.4)
    d.box("filt", 5.3, 1.4, 3.0, 1.1, "Drop dishes the user\nmay not eat (hard filter)", "proc", fs=7.4)
    d.box("l1", 5.3, 3.9, 3.0, 1.1, "Layer 1: have / substitute /\nmissing for allowed dishes", "B", fs=7.4)
    d.box("f", 8.9, 3.9, 2.8, 1.1, "9 features\n(NumPy)", "B", fs=7.6)
    d.box("sj", 8.9, 1.4, 2.8, 1.0, "serving.json", "data", fs=7.6)
    d.box("sc", 12.3, 3.9, 2.8, 1.1, "Layer 2: score\n= w · x + b", "B", fs=7.6)
    d.box("l3", 15.7, 3.9, 3.2, 1.1, "Layer 3: cookable first,\nhide dishes below 50%", "B", fs=7.4)
    d.box("api", 13.9, 1.4, 2.6, 0.9, "GET /quick-cook\n→ Quick-cook tab", "io", fs=7.0)
    d.box("topk", 17.1, 1.4, 2.6, 1.2, "Top-K for Module C\n(+ dish type, taste,\nmain group, time)", "C", fs=6.8)
    d.edge("lots", "l1")
    d.edge("lim", "filt")
    d.edge("filt", "l1", sides=("t", "b"))
    d.edge("l1", "f")
    d.edge("f", "sc")
    d.edge("sj", "sc", sides=("r", "b"), via=[(12.3, 1.4)])
    d.edge("sc", "l3")
    d.edge("l3", "api", sides=("b", "t"), via=[(15.7, 2.6), (13.9, 2.6)])
    d.edge("l3", "topk", sides=("b", "t"), via=[(15.7, 2.6), (17.1, 2.6)])
    d.save("d6_moduleB_serving.png")


def module_c():
    d = Diagram(18.0, 12.6)
    d.ax.set_ylim(-0.15, 12.45)
    d.box("u", 2.2, 11.8, 3.6, 0.9, "User types a question", "io", fs=8)
    d.box("app", 2.2, 10.4, 3.9, 1.2, "App sends: chat (≤ 40 messages)\n+ signed memory + consent flag", "io", fs=7.4)
    d.box("gate", 2.2, 8.5, 3.0, 1.9, "Consent?\n≤ 20 questions\nper minute?", "dec", fs=7.4)
    d.box("deny", 2.2, 6.6, 3.2, 0.9, "Refuse, ask for consent", "bad", fs=7.4)
    d.box("r", 7.6, 8.5, 5.0, 1.6, "STEP 1 — LLM ROUTER\nreads the new message + chat + memory\n→ JSON: intent, conditions,\n"
          "declarations, notes", "C", fs=7.4, bold=False)  # fmt: skip
    d.box("legacy", 13.3, 10.9, 4.0, 0.9, "Legacy tool-calling loop", "bad", fs=7.4)
    d.box("rule", 13.3, 9.6, 4.0, 0.9, "Rule fallback: simple greetings only", "bad", fs=7.4)
    d.box("dec", 7.6, 6.0, 3.0, 1.6, "Intent?", "dec", fs=8)
    d.box("q1", 2.6, 4.4, 4.2, 1.2, "greeting, off_topic:\nreturn the router's reply\n(1 LLM call)", "C", fs=7.2)
    d.box("q2", 7.6, 4.4, 4.2, 1.2, "list_pantry, declare,\nclarify: server writes from\ndata (1 LLM call)", "C", fs=7.2)
    d.box("s", 13.3, 6.0, 4.6, 1.6, "SERVER STEP (no LLM)\nsuggest, specific_dish, follow_up,\nhow_to_cook, nutrition, "
          "health", "proc", fs=7.2)  # fmt: skip
    d.box("x1", 11.0, 3.9, 2.4, 1.1, "Module B top-K\namong allowed\ndishes", "B", fs=6.8)
    d.box("x2", 13.6, 3.9, 2.4, 1.1, "Profile card:\nhard constraints\nas actions", "proc", fs=6.8)
    d.box("x3", 16.2, 3.9, 2.4, 1.1, "Pantry + just\nbought; nutrition\nlabels; memory", "proc", fs=6.8)
    d.box("w", 13.6, 2.2, 5.0, 1.0, "STEP 2 — LLM WRITER", "C", fs=7.6, bold=True)
    d.box("k", 9.0, 2.2, 2.6, 1.4, "Final\nchecks", "dec", fs=7.6)
    d.box("rp", 9.0, 0.55, 2.6, 0.8, "Rewrite once", "proc", fs=7.4)
    d.box("ft", 13.6, 0.55, 4.2, 0.8, "Still failing: text built from data", "bad", fs=7.2)
    d.box("out", 4.2, 1.4, 4.4, 1.6, "Response: reply, dish cards,\nnutrition card, save-to-profile\nsuggestion, new "
          "signed memory", "io", fs=7.2)  # fmt: skip
    d.edge("u", "app")
    d.edge("app", "gate")
    d.edge("gate", "deny", "no", sides=("b", "t"), loff=(0.3, -0.05))
    d.edge("gate", "r", "yes", sides=("r", "l"))
    d.edge("r", "legacy", "JSON invalid twice", sides=("t", "l"), via=[(7.6, 10.9)], dashed=True, lpos=0.55)
    d.edge("r", "rule", "NIM unreachable", sides=("r", "l"), via=[(10.75, 8.5), (10.75, 9.6)], dashed=True,
           loff=(1.35, -0.35))  # fmt: skip
    d.edge("r", "dec", sides=("b", "t"))
    d.edge("dec", "q1", sides=("l", "t"), via=[(2.6, 6.0)])
    d.edge("dec", "q2", sides=("b", "t"))
    d.edge("dec", "s", sides=("r", "l"))
    for k in ("x1", "x2", "x3"):
        d.edge("s", k, sides=("b", "t"), via=[(13.3, 4.9), (d.nodes[k][0], 4.9)])
    for k in ("x1", "x2", "x3"):
        d.edge(k, "w", sides=("b", "t"), via=[(d.nodes[k][0], 2.95), (13.6, 2.95)])
    d.edge("w", "k", sides=("l", "r"))
    d.edge("k", "out", "pass", sides=("l", "r"), via=[(7.3, 2.2), (7.3, 1.4)], loff=(0, 0.05))
    d.edge("k", "rp", "fail", sides=("b", "t"), loff=(0.35, -0.1))
    d.edge("rp", "out", "pass", sides=("l", "r"), via=[(7.0, 0.55), (7.0, 1.4)], loff=(0, -0.38))
    d.edge("rp", "ft", "fail again", sides=("r", "l"))
    d.edge("ft", "out", sides=("b", "b"), via=[(13.6, 0.0), (4.2, 0.0)])
    d.edge("q1", "out", sides=("b", "t"), via=[(2.6, 2.6), (4.2, 2.6)])
    d.edge("q2", "out", sides=("b", "t"), via=[(7.6, 3.0), (4.2, 3.0)])
    d.save("d7_moduleC_pipeline.png")


def main():
    architecture()
    cluster1()
    cluster2()
    cluster3()
    module_b_training()
    module_b_serving()
    module_c()
    print("diagrams ->", OUT)


if __name__ == "__main__":
    main()
