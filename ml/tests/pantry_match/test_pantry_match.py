"""Module A: bảng món, đồ thay thế, so khớp tủ lạnh, tủ lạnh mô phỏng, chỉ số có hòa điểm, chạy thử toàn bộ."""

import json

import numpy as np
import pytest

from tastoria_ml.kb.recipe_table import load_rows, load_staples
from tastoria_ml.pantry_match import metrics as M
from tastoria_ml.pantry_match import run
from tastoria_ml.pantry_match.features import FEATURES, features, idf_table, match
from tastoria_ml.pantry_match.simulate import Simulator, split_recipes
from tastoria_ml.pantry_match.substitutes import SubstitutionTable

DEMO = frozenset({"cà chua", "hành lá", "rau muống", "thịt lợn xay tươi", "trứng gà"})


@pytest.fixture(scope="module")
def rows():
    return load_rows()


@pytest.fixture(scope="module")
def by_slug(rows):
    return {r.slug: r for r in rows}


@pytest.fixture(scope="module")
def subs():
    return SubstitutionTable.load()


def test_rows_drop_staples_and_required_drops_optional(rows):
    staples = load_staples()
    assert "nước mắm" in staples
    assert all(ln.name not in staples for r in rows for ln in r.lines)
    assert all(not ln.optional for r in rows for ln in r.required)
    assert any(ln.optional for r in rows for ln in r.lines)


def test_substitute_follows_context_and_food_group(subs):
    p = subs.best_in("thịt băm", DEMO, "man", "chien")
    assert p is not None and p.substitute == "thịt lợn xay tươi"
    assert subs.best_in("thịt băm", frozenset({"cà chua"}), "man", "chien") is None
    # a pair limited to another context does not apply
    kho_only = [p for p in subs.options("thịt ba chỉ", "man", "kho") if p.method == "kho"]
    assert kho_only and not [p for p in subs.options("thịt ba chỉ", "rau", "luoc") if p.method == "kho"]


def test_count_ratio_equals_the_app_formula(rows, subs):
    idf = idf_table(rows)
    for r in rows[:50]:
        m = match(r, DEMO, SubstitutionTable.empty())
        n = len(r.required)
        expected = 1.0 if n == 0 else sum(ln.name in DEMO for ln in r.required) / n
        assert features(r, m, idf)[FEATURES.index("ti_le_co")] == pytest.approx(expected)


def test_substitution_makes_trung_duc_thit_cookable(by_slug, subs):
    r = next(r for s, r in by_slug.items() if r.name_vi == "Trứng đúc thịt")
    m = match(r, DEMO, subs)
    assert m.missing == ()
    assert ("thịt băm", "thịt lợn xay tươi") in [(a, b) for a, b, _ in m.substituted]
    assert match(r, DEMO, SubstitutionTable.empty()).missing == ("thịt băm",)


def test_simulated_pantry_keeps_part_of_the_target(rows, subs):
    sim = Simulator(rows, subs, seed=1)
    for r in rows[:80]:
        q = sim.query(r)
        if q is None:
            continue
        req = {ln.name for ln in r.required}
        swapped_in = {b for _, b in q.swapped}
        assert (q.pantry & req) or (q.pantry & swapped_in)
        assert len(q.dropped) <= 2 and set(q.dropped) <= req
    again = Simulator(rows, subs, seed=1).query(rows[0])
    assert again == Simulator(rows, subs, seed=1).query(rows[0])


def test_split_is_disjoint(rows):
    tr, dev, te = split_recipes(rows, seed=3)
    slugs = [r.slug for part in (tr, dev, te) for r in part]
    assert len(slugs) == len(set(slugs)) == len(rows)


def test_metrics_handle_ties():
    scores = np.array([0.9, 0.5, 0.5, 0.5, 0.1])
    g, t = M.rank_stats(scores, 2)
    assert (g, t) == (1, 3)
    assert M.expected_recall_at(g, t, 1) == 0.0
    assert M.expected_recall_at(g, t, 2) == pytest.approx(1 / 3)
    assert M.expected_recall_at(g, t, 4) == 1.0
    assert M.expected_rr(g, t) == pytest.approx(np.mean([1 / 2, 1 / 3, 1 / 4]))


def test_run_trains_beats_the_count_and_exports_serving(tmp_path):
    assert run.main(["--out", str(tmp_path), "--per-recipe", "1", "--seeds", "1"]) == 0
    res = json.loads((tmp_path / "results.json").read_text(encoding="utf-8"))
    test = res["test_mean_std_over_seeds"]
    assert test["S3_logistic"]["mrr"][0] > test["S0_dem_phan_tram"]["mrr"][0]
    serving = json.loads((tmp_path / "serving.json").read_text(encoding="utf-8"))
    assert serving["kind"] == "pantry_match.serving.v1"
    assert len(serving["coef"]) == len(serving["features"]) == len(serving["mean"]) == len(serving["scale"])
    idf = serving["idf_table"]
    assert idf["n_recipes"] == res["n_recipes"] and idf["by_name"] and idf["unseen"] > max(idf["by_name"].values()) - 1e-9
    golden = json.loads((tmp_path / "golden.json").read_text(encoding="utf-8"))
    assert golden["kind"] == "pantry_match.golden.v1" and golden["cases"][0]["name"] == "demo"
