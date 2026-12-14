"""Quick cook ranking (module A): the backend computes the same features and scores as ``tastoria_ml.pantry_match``.

``data/processed/pantry_match/golden.json`` is written by ``python -m tastoria_ml.pantry_match.run`` next to the
serving file; it lists, for a few pantries, the top recipes with their features, score and have/substituted/missing.
Recipes and ingredients here come from the KB bundle itself (no database), ids derived from names.
"""

from __future__ import annotations

import json
import uuid
from pathlib import Path

import pytest
import yaml

from tastoria.modules.catalog.bundle import load_bundle
from tastoria.modules.catalog.schemas import IngredientView, RecipeLine, RecipeView, StepView
from tastoria.modules.meal import quick
from tastoria.modules.substitute.schemas import PairView
from tastoria.modules.substitute.service import context_rank

REPO_ROOT = Path(__file__).resolve().parents[3]
OUT = REPO_ROOT / "data" / "processed" / "pantry_match"
NS = uuid.UUID("6f1c2a4e-0000-4000-8000-000000000a0a")

pytestmark = pytest.mark.skipif(
    not (OUT / "golden.json").is_file() or not (OUT / "serving.json").is_file(),
    reason="run `python -m tastoria_ml.pantry_match.run` first",
)


def _id(name: str) -> uuid.UUID:
    return uuid.uuid5(NS, name)


@pytest.fixture(scope="module")
def kb():
    b = load_bundle(REPO_ROOT / "data" / "kb")
    ings = {
        name: IngredientView(
            id=_id(name),
            name_vi=name,
            food_group_code=i.food_group,
            is_staple=i.is_staple,
            countable=i.countable,
            shelf_life_days=None,
            is_active=True,
            allergen_codes=frozenset(i.allergens),
            units={},
        )
        for name, i in b.ingredients.items()
    }
    by_id = {v.id: v for v in ings.values()}
    recipes = {
        slug: RecipeView(
            id=_id("recipe:" + slug),
            name_vi=r.name_vi,
            slot=r.slot,
            servings=r.servings,
            method_code=r.method,
            status="published",
            lines=tuple(RecipeLine(ings[x.name], x.grams, x.role, x.optional) for x in r.ingredients),
            steps=tuple(StepView(s.step_no, s.text_vi, s.kind, s.minutes, s.uses_burner) for s in r.steps),
            tag_codes=frozenset(r.tags),
            kcal_per_serving=None,
        )
        for slug, r in b.recipes.items()
    }
    raw = yaml.safe_load((REPO_ROOT / "data" / "kb" / "substitution_pairs.yaml").read_text(encoding="utf-8"))
    pairs: dict[uuid.UUID, list[PairView]] = {}
    for p in raw["pairs"]:
        if p["ingredient"] in ings and p["substitute"] in ings:
            pv = PairView(
                _id(p["ingredient"]),
                _id(p["substitute"]),
                p.get("context_slot"),
                p.get("context_method"),
                float(p["score"]),
            )
            pairs.setdefault(pv.ingredient_id, []).append(pv)
    return ings, by_id, recipes, pairs


@pytest.fixture(scope="module")
def model():
    m = quick.load_model(OUT / "serving.json")
    assert m is not None
    return m


@pytest.fixture(scope="module")
def golden():
    return json.loads((OUT / "golden.json").read_text(encoding="utf-8"))


def _match(kb, model, recipe: RecipeView, pantry_names: list[str]) -> quick.Match:
    ings, by_id, _, pairs = kb
    pantry = {ings[n].id for n in pantry_names if n in ings}
    return quick.match(
        recipe, pantry, pairs, by_id.get, lambda _i: True, context_rank, model.idf, model.idf_unseen, model
    )


def test_serving_file_loads_and_matches_the_feature_list(model):
    assert set(model.features) <= set(quick.FEATURES)
    assert len(model.coef) == len(model.mean) == len(model.scale) == len(model.features)
    assert all(s > 0 for s in model.scale)
    assert model.version.startswith("lr-")


def test_missing_serving_file_means_no_model(tmp_path):
    assert quick.load_model(tmp_path / "absent.json") is None
    bad = tmp_path / "bad.json"
    bad.write_text('{"kind": "something.else"}', encoding="utf-8")
    with pytest.raises(ValueError):
        quick.load_model(bad)


def test_features_and_scores_equal_the_ml_golden_file(kb, model, golden):
    _, _, recipes, _ = kb
    checked = 0
    for case in golden["cases"]:
        for g in case["recipes"]:
            m = _match(kb, model, recipes[g["slug"]], case["pantry"])
            for name, v in g["features"].items():
                assert m.features[name] == pytest.approx(v, abs=1e-6), (case["name"], g["slug"], name)
            assert m.score == pytest.approx(g["score"], abs=1e-5), (case["name"], g["slug"])
            assert sorted(ln.ingredient.name_vi for ln in m.have) == sorted(g["have"])
            assert sorted(ln.ingredient.name_vi for ln in m.missing) == sorted(g["missing"])
            assert sorted([s.line.ingredient.name_vi, s.substitute.name_vi] for s in m.substituted) == sorted(
                g["substituted"]
            )
            checked += 1
    assert checked >= 40


def test_ranking_rules_fully_covered_first_and_nothing_covered_hidden(kb, model, golden):
    _, _, recipes, _ = kb
    demo = next(c for c in golden["cases"] if c["name"] == "demo")
    ranked = quick.rank_matches(_match(kb, model, r, demo["pantry"]) for r in recipes.values())
    assert ranked and all(m.covered_share > 0 for m in ranked)
    flags = [m.fully_covered for m in ranked]
    assert flags == sorted(flags, reverse=True)
    full = [m for m in ranked if m.fully_covered]
    assert [m.score for m in full] == sorted((m.score for m in full), reverse=True)
    # Trứng đúc thịt needs "thịt băm"; the pantry has "thịt lợn xay tươi" → cookable through the substitution table
    duc = next(m for m in ranked if m.recipe.name_vi == "Trứng đúc thịt")
    assert duc.fully_covered
    assert [(s.line.ingredient.name_vi, s.substitute.name_vi) for s in duc.substituted] == [
        ("thịt băm", "thịt lợn xay tươi")
    ]


def test_disallowed_substitute_is_not_used(kb, model):
    ings, by_id, recipes, pairs = kb
    duc = next(r for r in recipes.values() if r.name_vi == "Trứng đúc thịt")
    pantry = {ings[n].id for n in ("trứng gà", "thịt lợn xay tươi", "hành lá")}
    m = quick.match(
        duc,
        pantry,
        pairs,
        by_id.get,
        lambda i: i.name_vi != "thịt lợn xay tươi",
        context_rank,
        model.idf,
        model.idf_unseen,
        model,
    )
    assert not m.substituted and "thịt băm" in {ln.ingredient.name_vi for ln in m.missing}


def test_without_a_model_the_score_is_the_covered_share(kb, model):
    ings, by_id, recipes, pairs = kb
    r = next(r for r in recipes.values() if r.name_vi == "Trứng đúc thịt")
    m = quick.match(
        r, {ings["trứng gà"].id}, pairs, by_id.get, lambda _i: True, context_rank, model.idf, model.idf_unseen, None
    )
    assert m.score == m.covered_share
    assert 0 < m.covered_share < 1
