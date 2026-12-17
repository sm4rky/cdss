"""NestJS-compatible scoring and bounded local SLSQP candidate search."""

import copy
import re
from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal, localcontext
from uuid import UUID

import numpy as np
from scipy.optimize import minimize

PENALTIES = (0.01, 0.1, 1.0)
MAX_ITERATIONS = 200
SPLITS = ("TRAIN", "VALIDATION", "TEST")


class TrainingInputError(ValueError):
    """Invalid frozen dataset or formula, safe to expose to an offline caller."""


def require(condition, message):
    if not condition:
        raise TrainingInputError(message)


def uid(value):
    require(isinstance(value, str), "IDs must be UUID strings")
    try:
        UUID(value)
    except ValueError as error:
        raise TrainingInputError(f"Invalid UUID: {value}") from error
    require(str(UUID(value)) == value.lower(), "UUID must use hyphenated representation")
    return value


def indexed(rows, key):
    require(isinstance(rows, list), f"{key}: expected list")
    result = {}
    for row in rows:
        identity = uid(row[key])
        require(identity not in result, f"Duplicate {key}: {identity}")
        result[identity] = row
    return result


def decimal(value, places, maximum, integer_digits=3):
    require(
        isinstance(value, str)
        and re.fullmatch(rf"[0-9]{{1,{integer_digits}}}(\.[0-9]{{1,{places}}})?", value)
        is not None,
        f"Expected nonnegative decimal string with at most {places} places: {value}",
    )
    number = Decimal(value)
    require(number <= maximum, f"Decimal outside range: {value}")
    return number


def validate_formula(model, formula):
    questions = indexed(model["questions"], "id")
    decisions = indexed(model["decisionOptions"], "id")
    require(bool(questions) and len(decisions) >= 2, "Need questions and at least two decisions")
    positions = [d["position"] for d in decisions.values()]
    require(
        all(type(p) is int and p >= 0 for p in positions) and len(set(positions)) == len(positions),
        "Decision positions must be unique nonnegative integers",
    )
    rules = indexed(formula["questionRules"], "questionId")
    drules = indexed(formula["decisionRules"], "decisionOptionId")
    require(
        rules.keys() == questions.keys(), "Question rules must cover exactly this questionnaire"
    )
    require(
        drules.keys() == decisions.keys(), "Decision rules must cover exactly this questionnaire"
    )
    total = Decimal(0)
    all_options = set()
    allowed = {
        "YES_NO": {"YES_NO"},
        "SINGLE_SELECT": {"SINGLE_OPTION"},
        "MULTI_SELECT": {"SUM_SELECTED", "ANY_SELECTED"},
    }
    for identity, q in questions.items():
        require(q["type"] != "NUMBER", "NUMBER scoring is unsupported by backend")
        r = rules[identity]
        require(r["scoringMethod"] in allowed.get(q["type"], set()), "Incompatible scoring method")
        options = indexed(q["options"], "id")
        require(not all_options.intersection(options), "Option IDs must be globally unique")
        all_options.update(options)
        total += decimal(r["weight"], 2, 100)
        weights = indexed(r["optionRules"], "questionOptionId")
        if r["scoringMethod"] in {"SINGLE_OPTION", "SUM_SELECTED"}:
            require(weights.keys() == options.keys(), "Incomplete/out-of-scope option rules")
            option_total = sum(
                (decimal(o["weight"], 2, 100) for o in weights.values()),
                Decimal(0),
            )
            require(option_total == 100, "Option weights must sum to exactly 100")
        else:
            require(not weights, "Scoring method does not use option weights")
    require(total == 100, "Question weights must sum to exactly 100")
    previous = Decimal(0)
    for i, d in enumerate(sorted(decisions.values(), key=lambda d: d["position"])):
        threshold = decimal(drules[d["id"]]["minScore"], 4, 100)
        require(i != 0 or threshold == 0, "First threshold must be zero")
        require(threshold >= previous, "Thresholds must not decrease by position")
        previous = threshold


def validate_answers(model, answers):
    questions = {q["id"]: q for q in model["questions"]}
    result = indexed(answers, "questionId")
    for identity, answer in result.items():
        require(identity in questions, "Unknown questionId")
        q, value = questions[identity], answer["value"]
        if q["type"] == "YES_NO":
            require(type(value) is bool, "YES_NO value must be boolean")
        else:
            ids = [value] if q["type"] == "SINGLE_SELECT" else value
            require(isinstance(ids, list), "MULTI_SELECT value must be array")
            permitted = {o["id"] for o in q["options"]}
            for option in ids:
                require(uid(option) in permitted, "Out-of-scope option ID")
            require(len(set(ids)) == len(ids), "Duplicate option IDs")
    return {identity: a["value"] for identity, a in result.items()}


def _score(model, formula, answers):
    # Decimal.js (Prisma) uses 20 significant digits, ROUND_HALF_UP by default.
    with localcontext() as ctx:
        ctx.prec = 20
        ctx.rounding = ROUND_HALF_UP
        total = Decimal(0)
        rules = {r["questionId"]: r for r in formula["questionRules"]}
        for question in model["questions"]:
            r = rules[question["id"]]
            value = answers.get(r["questionId"])
            method = r["scoringMethod"]
            if method in {"YES_NO", "ANY_SELECTED"}:
                fraction = Decimal(int(value is True or isinstance(value, list) and bool(value)))
            else:
                options = r["optionRules"]
                selected = value if isinstance(value, list) else [value]
                numerator = sum(
                    (Decimal(o["weight"]) for o in options if o["questionOptionId"] in selected),
                    Decimal(0),
                )
                fraction = numerator / 100
            total += fraction * Decimal(r["weight"])
        total = total.quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
    thresholds = {r["decisionOptionId"]: Decimal(r["minScore"]) for r in formula["decisionRules"]}
    decision = None
    for d in sorted(model["decisionOptions"], key=lambda d: d["position"]):
        if total >= thresholds[d["id"]]:
            decision = d["id"]
    return {"score": str(total), "decisionOptionId": decision}


def score(model, formula, answers):
    """Validate and score answers with backend precision and decision precedence."""
    validate_formula(model, formula)
    return _score(model, formula, validate_answers(model, answers))


def timestamp(value):
    require(isinstance(value, str), "Expected assessment timestamp")
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError as error:
        raise TrainingInputError("Invalid assessment timestamp") from error
    require(parsed.utcoffset() is not None, "Timestamp must include timezone")
    return parsed


def validate_input(payload):
    model = payload["baseModel"]
    require(
        payload.get("scoringVersion") == 2
        or not any(r["optionRules"] for r in model["formula"]["questionRules"]),
        "Legacy option scoring snapshot; create a new training run",
    )
    uid(model["modelVersionId"])
    require(
        uid(payload["questionnaireVersionId"]) == uid(model["calculatorVersionId"]),
        "Questionnaire version does not match base model",
    )
    validate_formula(model, model["formula"])
    order = [d["id"] for d in sorted(model["decisionOptions"], key=lambda d: d["position"])]
    ordinal = payload["ordinal"]
    require(
        ordinal["businessOrderConfirmed"] is True,
        "Ordinal training requires explicit confirmation of meaningful business order",
    )
    require(
        ordinal["decisionOptionIds"] == order,
        "Explicit ordinal order must match model decision positions",
    )
    samples = indexed(payload["samples"], "assessmentId")
    selection = payload.get("datasetSelection")
    if selection is not None:
        require(isinstance(selection, dict), "Invalid dataset selection")
        source_ids = selection.get("sourceModelVersionIds")
        require(isinstance(source_ids, list) and bool(source_ids), "Missing source models")
        sources = {uid(identity) for identity in source_ids}
        require(len(sources) == len(source_ids), "Duplicate source models")
        start = timestamp(selection["from"]) if "from" in selection else None
        until = timestamp(selection["until"]) if "until" in selection else None
        require(start is None or until is None or start < until, "Invalid dataset date range")
    splits = {s: [] for s in SPLITS}
    for sample in samples.values():
        if selection is not None:
            require(
                uid(sample.get("sourceModelVersionId")) in sources,
                "Assessment outside source models",
            )
            created = timestamp(sample.get("assessmentCreatedAt"))
            require(start is None or created >= start, "Assessment before selected date range")
            require(until is None or created < until, "Assessment after selected date range")
        require(sample["split"] in splits, "Unknown split; expected TRAIN, VALIDATION or TEST")
        require(uid(sample["labelDecisionOptionId"]) in order, "Unknown label decision ID")
        splits[sample["split"]].append(
            (
                validate_answers(model, sample["answers"]),
                order.index(sample["labelDecisionOptionId"]),
            )
        )
    require(all(splits.values()), "TRAIN, VALIDATION and TEST must all be nonempty")
    return model, order, splits


def metrics(model, formula, samples, order):
    matrix = [[0] * len(order) for _ in order]
    for answers, label in samples:
        prediction = order.index(_score(model, formula, answers)["decisionOptionId"])
        matrix[label][prediction] += 1
    count = len(samples)
    return {
        "accuracy": sum(matrix[i][i] for i in range(len(order))) / count,
        "meanAbsoluteOrdinalError": sum(
            abs(i - j) * matrix[i][j] for i in range(len(order)) for j in range(len(order))
        )
        / count,
        "confusionMatrix": matrix,
    }


def single_option_ties(formula):
    result = []
    for r in formula["questionRules"]:
        if r["scoringMethod"] == "SINGLE_OPTION":
            maximum = max(Decimal(o["weight"]) for o in r["optionRules"])
            ids = [
                o["questionOptionId"] for o in r["optionRules"] if Decimal(o["weight"]) == maximum
            ]
            if len(ids) > 1:
                result.append({"questionId": r["questionId"], "maxOptionIds": ids})
    return result


class Parameters:
    """Question and option groups use unit-scale percentage simplexes."""

    def __init__(self, model, order):
        self.model = model
        self.formula = copy.deepcopy(model["formula"])
        self.rules = self.formula["questionRules"]
        self.order = order
        self.nq = len(self.rules)
        initial = [float(r["weight"]) / 100 for r in self.rules]
        self.options = []
        self.groups = [slice(0, self.nq)]
        for r in self.rules:
            if r["optionRules"]:
                start = len(initial)
                weights = np.array([float(o["weight"]) for o in r["optionRules"]])
                initial.extend(weights / 100)
                group = slice(start, len(initial))
                self.options.append((r, group))
        self.threshold_start = len(initial)
        if self.options:
            self.groups.append(slice(self.nq, self.threshold_start))
        thresholds = {
            r["decisionOptionId"]: float(r["minScore"]) / 100 for r in self.formula["decisionRules"]
        }
        initial.extend(thresholds[d] for d in order[1:])
        self.groups.append(slice(self.threshold_start, len(initial)))
        self.initial = np.array(initial)

    def movement(self, x):
        # Equal group influence, independent of group length or physical units.
        return float(np.mean([np.mean((x[g] - self.initial[g]) ** 2) for g in self.groups]))

    def scores(self, x, samples):
        result = np.zeros(len(samples))
        option_groups = {r["questionId"]: g for r, g in self.options}
        for i, r in enumerate(self.rules):
            for j, (answers, _) in enumerate(samples):
                value = answers.get(r["questionId"])
                if r["scoringMethod"] in {"YES_NO", "ANY_SELECTED"}:
                    fraction = float(value is True or isinstance(value, list) and bool(value))
                else:
                    weights = x[option_groups[r["questionId"]]]
                    selected = value if isinstance(value, list) else [value]
                    numerator = sum(
                        w
                        for w, o in zip(weights, r["optionRules"], strict=True)
                        if o["questionOptionId"] in selected
                    )
                    fraction = numerator
                result[j] += x[i] * fraction
        return result

    def constraints(self):
        constraints = [{"type": "eq", "fun": lambda x: x[: self.nq].sum() - 1}]
        for _, group in self.options:
            constraints.append({"type": "eq", "fun": lambda x, g=group: x[g].sum() - 1})
        if len(self.order) > 2:
            constraints.append(
                {"type": "ineq", "fun": lambda x: np.diff(x[self.threshold_start :])}
            )
        return constraints

    def formula_at(self, x):
        require(np.isfinite(x).all(), "Nonfinite solver parameters")
        require(np.min(x) >= -1e-7 and np.max(x) <= 1 + 1e-7, "Solver bounds violated")
        for constraint in self.constraints():
            value = np.asarray(constraint["fun"](x))
            require(
                bool(
                    np.all(abs(value) <= 1e-6)
                    if constraint["type"] == "eq"
                    else np.all(value >= -1e-7)
                ),
                "Solver constraints violated",
            )
        formula = copy.deepcopy(self.formula)
        # Largest remainder apportionment preserves the exact 100.00 total.
        units = np.maximum(x[: self.nq], 0)
        units = units / units.sum() * 10000
        rounded = np.floor(units).astype(int)
        for i in np.argsort(-(units - rounded), kind="stable")[: 10000 - rounded.sum()]:
            rounded[i] += 1
        for r, weight in zip(formula["questionRules"], rounded, strict=True):
            r["weight"] = f"{Decimal(int(weight)) / 100:.2f}"
        for original, group in self.options:
            r = next(
                r for r in formula["questionRules"] if r["questionId"] == original["questionId"]
            )
            weights = np.maximum(x[group], 0)
            units = weights / weights.sum() * 10000
            rounded = np.floor(units).astype(int)
            for i in np.argsort(-(units - rounded), kind="stable")[: 10000 - rounded.sum()]:
                rounded[i] += 1
            for o, weight in zip(r["optionRules"], rounded, strict=True):
                o["weight"] = f"{Decimal(int(weight)) / 100:.2f}"
        thresholds = [0.0, *np.clip(x[self.threshold_start :], 0, 1)]
        by_id = {r["decisionOptionId"]: r for r in formula["decisionRules"]}
        for identity, threshold in zip(self.order, thresholds, strict=True):
            by_id[identity]["minScore"] = str(
                Decimal(str(threshold * 100)).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
            )
        validate_formula(self.model, formula)
        return formula

    def vector_at(self, formula):
        model = {**self.model, "formula": formula}
        return Parameters(model, self.order).initial


def _train(payload):
    model, order, splits = validate_input(payload)
    baseline = copy.deepcopy(model["formula"])
    parameters = Parameters(model, order)
    labels = np.array([label for _, label in splits["TRAIN"]])
    sides = np.where(labels[:, None] >= np.arange(1, len(order)), 1.0, -1.0)
    baseline_validation = metrics(model, baseline, splits["VALIDATION"], order)
    candidates, diagnostics = [], []
    for penalty in PENALTIES:

        def objective(x, penalty=penalty):
            distance = (
                parameters.scores(x, splits["TRAIN"])[:, None] - x[parameters.threshold_start :]
            )
            # Temperature 0.05 = five score points; no rounding during fit.
            loss = np.logaddexp(0, -sides * distance / 0.05).mean()
            return float(loss + penalty * parameters.movement(x))

        diagnostic = {"penalty": penalty}
        try:
            fit = minimize(
                objective,
                parameters.initial.copy(),
                method="SLSQP",
                bounds=[(0, 1)] * len(parameters.initial),
                constraints=parameters.constraints(),
                options={"maxiter": MAX_ITERATIONS, "ftol": 1e-9},
            )
            diagnostic.update(
                success=bool(fit.success),
                status=int(fit.status),
                message=str(fit.message),
                iterations=int(fit.nit),
                fitLoss=float(fit.fun) if np.isfinite(fit.fun) else None,
            )
            if fit.success:
                formula = parameters.formula_at(fit.x)
                validation = metrics(model, formula, splits["VALIDATION"], order)
                movement = parameters.movement(parameters.vector_at(formula))
                diagnostic.update(
                    valid=True,
                    validation=validation,
                    movement=movement,
                    singleOptionMaxTies=single_option_ties(formula),
                )
                if (
                    validation["meanAbsoluteOrdinalError"]
                    < baseline_validation["meanAbsoluteOrdinalError"]
                ):
                    candidates.append(
                        (
                            validation["meanAbsoluteOrdinalError"],
                            -validation["accuracy"],
                            movement,
                            penalty,
                            formula,
                        )
                    )
            else:
                diagnostic.update(valid=False, rejectionReason="SOLVER_NOT_CONVERGED")
        except (ValueError, FloatingPointError) as error:
            diagnostic.update(valid=False, rejectionReason=str(error))
        diagnostics.append(diagnostic)
    winner = min(candidates, key=lambda c: c[:4]) if candidates else None
    selected = winner[4] if winner else baseline
    changes = []
    for old, new in zip(baseline["questionRules"], selected["questionRules"], strict=True):
        if old["weight"] != new["weight"]:
            changes.append(
                {
                    "questionId": old["questionId"],
                    "parameter": "weight",
                    "before": old["weight"],
                    "after": new["weight"],
                }
            )
        for a, b in zip(old["optionRules"], new["optionRules"], strict=True):
            if a["weight"] != b["weight"]:
                changes.append(
                    {
                        "questionId": old["questionId"],
                        "questionOptionId": a["questionOptionId"],
                        "parameter": "weight",
                        "before": a["weight"],
                        "after": b["weight"],
                    }
                )
    for a, b in zip(baseline["decisionRules"], selected["decisionRules"], strict=True):
        if a["minScore"] != b["minScore"]:
            changes.append(
                {
                    "decisionOptionId": a["decisionOptionId"],
                    "parameter": "minScore",
                    "before": a["minScore"],
                    "after": b["minScore"],
                }
            )
    return {
        "proposedFormula": selected,
        "report": {
            "baseModelVersionId": model["modelVersionId"],
            "questionnaireVersionId": payload["questionnaireVersionId"],
            "selection": "CANDIDATE_SELECTED" if winner else "BASELINE_RETAINED",
            "reason": (
                "Strict validation ordinal error improvement"
                if winner
                else "No valid converged candidate strictly improves validation ordinal error"
            ),
            "selectedPenalty": winner[3] if winner else None,
            "referenceLabels": "Clinician feedback reference labels; not clinical ground truth",
            "ordinalDecisionOptionIds": order,
            "confusionMatrixAxes": {"rows": "reference", "columns": "prediction", "order": order},
            "sampleCounts": {
                s: {
                    "total": len(rows),
                    "byDecision": {
                        identity: sum(label == i for _, label in rows)
                        for i, identity in enumerate(order)
                    },
                }
                for s, rows in splits.items()
            },
            "baseline": {s: metrics(model, baseline, rows, order) for s, rows in splits.items()},
            "selected": {s: metrics(model, selected, rows, order) for s, rows in splits.items()},
            "parameterChanges": changes,
            "normalizedMovement": parameters.movement(parameters.vector_at(selected)),
            "singleOptionMaxTies": {
                "baseline": single_option_ties(baseline),
                "selected": single_option_ties(selected),
            },
            "solver": {
                "method": "SLSQP",
                "maxIterations": MAX_ITERATIONS,
                "temperatureScorePoints": 5,
                "candidates": diagnostics,
                "globalOptimalityClaimed": False,
            },
        },
    }


def train(payload):
    """Return JSON-compatible proposedFormula/report for a prepared frozen dataset.

    Raises TrainingInputError for invalid input; never reads settings or external data.
    """
    try:
        return _train(payload)
    except (KeyError, TypeError, AttributeError) as error:
        raise TrainingInputError(f"Malformed training input: {error}") from error
