import copy
import json
import shutil
import subprocess
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest

from cdss_worker.training import TrainingInputError, score, train
from cdss_worker.training.core import Parameters, validate_formula, validate_input

FIXTURE = Path(__file__).parent / "fixtures" / "ordinal.json"


@pytest.fixture
def payload():
    return json.loads(FIXTURE.read_text())


@pytest.mark.parametrize("violation", [None, "model", "before", "until"])
def test_frozen_dataset_selection(payload, violation):
    source = payload["baseModel"]["modelVersionId"]
    payload["datasetSelection"] = {
        "sourceModelVersionIds": [source],
        "from": "2026-12-01T00:00:00.000Z",
        "until": "2026-12-18T00:00:00.000Z",
    }
    for sample in payload["samples"]:
        sample["sourceModelVersionId"] = source
        sample["assessmentCreatedAt"] = "2026-12-17T23:59:59.999Z"
    sample = payload["samples"][0]
    if violation == "model":
        sample["sourceModelVersionId"] = payload["questionnaireVersionId"]
    elif violation == "before":
        sample["assessmentCreatedAt"] = "2026-11-30T23:59:59.999Z"
    elif violation == "until":
        sample["assessmentCreatedAt"] = "2026-12-18T00:00:00.000Z"
    if violation:
        with pytest.raises(TrainingInputError, match="Assessment"):
            validate_input(payload)
    else:
        model, order, splits = validate_input(payload)
        assert sum(len(rows) for rows in splits.values()) == len(payload["samples"])


def test_real_nest_scoring_parity(payload):
    # This integration check requires api/node_modules and Node, not a running Nest app.
    assert shutil.which("node"), "Install Node to run scoring.ts parity"
    model = payload["baseModel"]
    formula = model["formula"]
    questions = model["questions"]
    cases = []

    def add(answers, f=None):
        cases.append({"model": model, "formula": copy.deepcopy(f or formula), "answers": answers})

    add([])
    add([{"questionId": questions[0]["id"], "value": False}])
    add([{"questionId": questions[0]["id"], "value": True}])
    for q in questions[1:]:
        for o in q["options"]:
            add(
                [
                    {
                        "questionId": q["id"],
                        "value": o["id"] if q["type"] == "SINGLE_SELECT" else [o["id"]],
                    }
                ]
            )
        if q["type"] == "MULTI_SELECT":
            add([{"questionId": q["id"], "value": []}])
            add([{"questionId": q["id"], "value": [o["id"] for o in q["options"]]}])
    # Two-decimal percentages and question weights round half-up at four places.
    near = copy.deepcopy(formula)
    near["questionRules"][1]["optionRules"][0]["weight"] = "16.67"
    near["questionRules"][1]["optionRules"][1]["weight"] = "83.33"
    near["questionRules"][1]["optionRules"][2]["weight"] = "0"
    answer = [{"questionId": questions[1]["id"], "value": questions[1]["options"][0]["id"]}]
    for threshold in ("3.3339", "3.3340", "3.3341"):
        near["decisionRules"][1]["minScore"] = threshold
        near["decisionRules"][2]["minScore"] = threshold
        add(answer, near)
    all_zero = copy.deepcopy(formula)
    for r in all_zero["decisionRules"]:
        r["minScore"] = "0"
    add([], all_zero)
    for sample in payload["samples"]:
        add(sample["answers"])
    result = subprocess.run(
        ["node", str(Path(__file__).with_name("nest_scoring.cjs"))],
        input=json.dumps(cases),
        text=True,
        capture_output=True,
        check=True,
    )
    expected = json.loads(result.stdout)
    actual = [score(c["model"], c["formula"], c["answers"]) for c in cases]
    assert actual == expected
    assert (
        actual[-len(payload["samples"]) - 1]["decisionOptionId"]
        == model["decisionOptions"][-1]["id"]
    )
    assert any(c["score"] == "3.3340" for c in actual)


def test_candidate_selected_serializable_and_no_test_leakage(payload):
    original = copy.deepcopy(payload)
    result = train(payload)
    assert payload == original
    assert result["report"]["selection"] == "CANDIDATE_SELECTED"
    assert (
        result["report"]["selected"]["VALIDATION"]["meanAbsoluteOrdinalError"]
        < (result["report"]["baseline"]["VALIDATION"]["meanAbsoluteOrdinalError"])
    )
    formula = json.loads(json.dumps(result, allow_nan=False))["proposedFormula"]
    validate_formula(payload["baseModel"], formula)
    for sample in payload["samples"]:
        if sample["split"] == "TEST":
            sample["labelDecisionOptionId"] = payload["ordinal"]["decisionOptionIds"][0]
    changed = train(payload)
    assert changed["proposedFormula"] == formula
    assert changed["report"]["selectedPenalty"] == result["report"]["selectedPenalty"]
    assert changed["report"]["solver"] == result["report"]["solver"]


def test_baseline_retained(payload):
    model = payload["baseModel"]
    for sample in payload["samples"]:
        sample["labelDecisionOptionId"] = score(model, model["formula"], sample["answers"])[
            "decisionOptionId"
        ]
    result = train(payload)
    assert result["report"]["selection"] == "BASELINE_RETAINED"
    assert result["proposedFormula"] == model["formula"]


@pytest.mark.parametrize(
    "kind",
    [
        "ordinal",
        "confirmation",
        "version",
        "number",
        "duplicate",
        "empty",
        "label",
        "question",
        "answer_type",
        "option",
        "duplicate_option",
        "precision",
        "sum",
        "threshold",
        "zero_options",
        "unused_options",
        "decision_position",
        "uuid",
    ],
)
def test_reject_invalid_input(payload, kind):
    model = payload["baseModel"]
    q = model["questions"]
    sample = payload["samples"][0]
    rules = model["formula"]["questionRules"]
    if kind == "ordinal":
        payload["ordinal"]["decisionOptionIds"].reverse()
    elif kind == "confirmation":
        payload["ordinal"]["businessOrderConfirmed"] = False
    elif kind == "version":
        payload["questionnaireVersionId"] = model["modelVersionId"]
    elif kind == "number":
        q[0]["type"] = "NUMBER"
    elif kind == "duplicate":
        payload["samples"].append(copy.deepcopy(sample))
    elif kind == "empty":
        payload["samples"] = [s for s in payload["samples"] if s["split"] != "VALIDATION"]
    elif kind == "label":
        sample["labelDecisionOptionId"] = q[0]["id"]
    elif kind == "question":
        sample["answers"] = [{"questionId": q[1]["options"][0]["id"], "value": True}]
    elif kind == "answer_type":
        sample["answers"] = [{"questionId": q[0]["id"], "value": 1}]
    elif kind == "option":
        sample["answers"] = [{"questionId": q[1]["id"], "value": q[2]["options"][0]["id"]}]
    elif kind == "duplicate_option":
        sample["answers"] = [{"questionId": q[2]["id"], "value": [q[2]["options"][0]["id"]] * 2}]
    elif kind == "precision":
        rules[0]["weight"] = "10.001"
    elif kind == "sum":
        rules[0]["weight"] = "11"
    elif kind == "threshold":
        model["formula"]["decisionRules"][0]["minScore"] = "1"
    elif kind == "zero_options":
        for o in rules[1]["optionRules"]:
            o["weight"] = "0"
    elif kind == "unused_options":
        rules[0]["optionRules"] = copy.deepcopy(rules[1]["optionRules"])
    elif kind == "decision_position":
        model["decisionOptions"][1]["position"] = 0
    elif kind == "uuid":
        sample["assessmentId"] = "bad"
    with pytest.raises(TrainingInputError):
        train(payload)


def test_solver_failures_reported(payload, monkeypatch):
    import cdss_worker.training.core as core

    monkeypatch.setattr(
        core,
        "minimize",
        lambda *a, **kw: SimpleNamespace(
            success=False, status=9, message="Iteration limit reached", nit=200, fun=1.0
        ),
    )
    result = train(payload)
    assert result["report"]["selection"] == "BASELINE_RETAINED"
    assert all(
        c["rejectionReason"] == "SOLVER_NOT_CONVERGED"
        for c in result["report"]["solver"]["candidates"]
    )


def test_invalid_solver_candidate_reported(payload, monkeypatch):
    import cdss_worker.training.core as core

    parameters = Parameters(payload["baseModel"], payload["ordinal"]["decisionOptionIds"])
    x = parameters.initial.copy()
    x[0] = 0.9
    monkeypatch.setattr(
        core,
        "minimize",
        lambda *a, **kw: SimpleNamespace(
            success=True, status=0, message="fake success", nit=1, fun=1.0, x=x
        ),
    )
    result = train(payload)
    assert all(not c["valid"] for c in result["report"]["solver"]["candidates"])
    assert result["report"]["selection"] == "BASELINE_RETAINED"


def test_parameter_constraints_and_percentage_roundtrip(payload):
    model = payload["baseModel"]
    order = payload["ordinal"]["decisionOptionIds"]
    parameters = Parameters(model, order)
    formula = parameters.formula_at(parameters.initial)
    validate_formula(model, json.loads(json.dumps(formula)))
    scaled = copy.deepcopy(model)
    for r in scaled["formula"]["questionRules"]:
        for o in r["optionRules"]:
            o["weight"] = str(float(o["weight"]) * 7)
    other = Parameters(scaled, order)
    assert not np.allclose(parameters.initial, other.initial)
    with pytest.raises(TrainingInputError):
        validate_formula(scaled, scaled["formula"])
    for sample in payload["samples"]:
        assert score(model, formula, sample["answers"]) == score(
            model, model["formula"], sample["answers"]
        )


def test_cli(payload, tmp_path):
    import sys

    path = tmp_path / "invalid.json"
    path.write_text(json.dumps({**payload, "ordinal": {}}))
    result = subprocess.run(
        [sys.executable, "-m", "cdss_worker.training", str(path)], text=True, capture_output=True
    )
    assert result.returncode == 2
    assert json.loads(result.stderr)["error"]["code"] == "TRAINING_INPUT_ERROR"


def test_reject_legacy_snapshot_even_when_weights_sum_to_100(payload):
    del payload["scoringVersion"]
    with pytest.raises(TrainingInputError, match="Legacy option scoring"):
        train(payload)


def test_option_percentages_contribute_directly(payload):
    model = payload["baseModel"]
    formula = copy.deepcopy(model["formula"])
    rule = formula["questionRules"][1]
    for option, weight in zip(rule["optionRules"], ["25", "75", "0"], strict=True):
        option["weight"] = weight
    # This question has 20 points: selecting the largest option gives 15, not 20.
    result = score(
        model,
        formula,
        [{"questionId": rule["questionId"], "value": rule["optionRules"][1]["questionOptionId"]}],
    )
    assert result["score"] == "15.0000"
