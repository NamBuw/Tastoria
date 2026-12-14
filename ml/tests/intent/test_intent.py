from collections import Counter

from tastoria_ml.intent import rules
from tastoria_ml.intent.data import grams, key, load_scenarios, load_test, load_train, similar, strip_accents
from tastoria_ml.intent.generate import parse_list
from tastoria_ml.intent.labels import LABELS
from tastoria_ml.intent.run import build, folds, paired_bootstrap, wilson


def test_accents_are_folded():
    assert strip_accents("Đậu phụ SỐT cà chua") == "dau phu sot ca chua"
    assert key("Tối nay, ăn gì?!") == key("toi nay an gi")


def test_parse_list_ignores_text_around_the_json():
    assert parse_list('<think>[x]</think> Đây: ["a  b", "", 3, "c"] xong') == ["a b", "c"]
    assert parse_list("không có gì") == []


def test_test_set_is_balanced_and_distinct():
    rows = load_test()
    assert Counter(r["label"] for r in rows) == dict.fromkeys(LABELS, 20)
    assert len({key(r["text"]) for r in rows}) == len(rows)


def test_no_training_question_is_close_to_a_held_out_one():
    held = [r["text"] for r in load_test()] + [r["text"] for r in load_scenarios()]
    train, _ = load_train(held)
    h = [grams(t) for t in held]
    assert max(similar(grams(r["text"]), x) for r in train for x in h) < 0.7


def test_folds_keep_a_generation_call_together():
    train, _ = load_train([])
    y, g = [r["label"] for r in train], [r["call"] for r in train]
    for tr, va in folds(g, y, g):
        assert not {g[i] for i in tr} & {g[i] for i in va}


def test_rules_and_model_return_known_labels():
    assert rules.predict("cách nấu canh chua") == "cach_nau"
    assert rules.predict("abc xyz") == "goi_y_mon"
    x = ["luộc trứng mấy phút", "luộc gà mấy phút", "mai có mưa không", "mai trời mưa không"]
    m = build("linear_svm", {"C": 1.0}, "tu").fit(x, ["cach_nau", "cach_nau", "khac", "khac"])
    assert m.predict(["luộc rau mấy phút"])[0] == "cach_nau"


def test_intervals():
    lo, hi = wilson(43, 44)
    assert round(lo, 3) == 0.882 and round(hi, 3) == 0.996
    assert paired_bootstrap(["a"] * 4, ["a"] * 4, ["b"] * 4, n=10) == [1.0, 1.0]
