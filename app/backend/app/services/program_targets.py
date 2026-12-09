import math

from dataclasses import dataclass
from decimal import Decimal
from typing import Iterable, Mapping

from app.services.program_definitions import (
    ProgramDefinition,
    get_independent_exercise_scheme,
)

# Program exercise slug -> database exercise id.
CATALOG_EXERCISE_IDS: dict[str, int] = {
    # bodyweight (bw)
    "push-up": 930,
    "bodyweight-squat": 431,
    "reverse-lunge": 286,
    "glute-bridge": 85,
    "plank": 928,
    "pike-push-up": 141,
    "mountain-climbers": 283,
    "bird-dog": 571,
    "bench-dip": 434,
    "burpee": 38,
    # loaded (ldw)
    "barbell-bench-press": 927,
    "barbell-back-squat": 704,
    "romanian-deadlift": 157,
    "lat-pulldown": 229,
    "dumbbell-shoulder-press": 175,
    "dumbbell-row": 934,
    "dumbbell-lunge": 68,
    "dumbbell-curl": 906,
    "triceps-pushdown": 929,
    "cable-fly": 636,
    # Ascenda recorded exercises
    "pull-up": 100001,
    "incline-push-up": 100002,
    "banded-scapular-retraction": 100004,
    "dumbbell-bench-press": 100005,
    "bulgarian-split-squat": 100006,
    "dumbbell-lateral-raise": 100007,
    "box-squat": 100009,
}

# Bodyweight movements retain their existing related-exercise
# adjustments. Loaded exercises use either their own assessment
# results or independent exercise-specific prescription schemes.

MOVEMENT_GROUPS: dict[str, dict[str, tuple[str, ...]]] = {
    "bw": {
        "incline-push-up": (
            "incline-push-up",
            "pike-push-up",
            "bench-dip",
        ),
        "bodyweight-squat": (
            "bodyweight-squat",
            "bulgarian-split-squat",
            "glute-bridge",
            "burpee",
        ),
        "plank": ("plank",),
    },
    "ldw": {
        "dumbbell-bench-press": (
            "dumbbell-bench-press",
        ),
        "box-squat": (
            "box-squat",
        ),
        "romanian-deadlift": (
            "romanian-deadlift",
        ),
    },
}

TIMED_EXERCISES = frozenset({"plank", "wall-sit"})
# Exercises that use bodyweight regardless of program.
BODYWEIGHT_EXERCISES = frozenset({
    "pull-up",
    "incline-push-up",
    "bodyweight-squat",
    "plank",
})

# Exercises that use measurable external resistance in LDW.
# A missing target_weight_kg means the user selects their own
# starting resistance, not that the exercise is unweighted.
#
# Update this configuration when changing the LDW exercise list.
EXTERNAL_LOAD_EXERCISES = frozenset({
    "dumbbell-bench-press",
    "box-squat",
    "romanian-deadlift",
    "dumbbell-lateral-raise",
    "cable-fly",
    "triceps-pushdown",
    "dumbbell-curl",
    "bulgarian-split-squat",
})

# A stored target must be positive. When the baseline value is 0 the
# frontend shows "regression needed"; the database keeps this minimum.
MIN_STORED_REPS = 1
MIN_STORED_SECONDS = 5

# loaded-lift prescription (assessed bench, squat, Romanian deadlift)
# 1RM estimator: Epley, 1RM = load * (1 + reps / 30)
ONE_RM_MIN_REPS = 1
ONE_RM_MAX_REPS = 12
LOADED_REP_BOUND = 2
LB_PER_KG = 2.2046226218
LOAD_STEP_LB = 5

def estimate_one_rep_max_kg(load_kg: float, reps: int) -> float:
    # Epley 1RM estimate from a tested load (kg) and its rep count
    if not ONE_RM_MIN_REPS <= reps <= ONE_RM_MAX_REPS:
        raise ValueError(
            f"1RM tests need {ONE_RM_MIN_REPS}-{ONE_RM_MAX_REPS} reps, got {reps}"
        )
    return load_kg * (1 + reps / 30)

def intensity_for_reps(reps: int) -> float:
    # fraction of 1RM that can be lifted for reps (inverse Epley)
    return 1 / (1 + reps / 30)

def round_up_to_step_kg(load_kg: float) -> Decimal:
    # round a load up to the next 5 lb step
    pounds = load_kg * LB_PER_KG
    # round() absorbs float so exactly 25lb stays 25lb
    steps = math.ceil(round(pounds / LOAD_STEP_LB, 6))
    return Decimal(str(round(steps * LOAD_STEP_LB / LB_PER_KG, 2))).quantize(
        Decimal("0.01")
    )

@dataclass(frozen=True)
class TargetSpec:
    load_basis: str  # bodyweight | external | none
    set_count: int
    target_reps: int | None = None
    target_duration_seconds: int | None = None

    # External resistance may initially have no prescribed weight.
    # The user selects and logs their actual training resistance.
    target_weight_kg: Decimal | None = None

    # True when the baseline value was 0 (the UI asks for a regression).
    regression_needed: bool = False

TargetKey = tuple[int, int, str]  # (week, day, exercise slug)

def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))

def _js_round(value: float) -> int:
    # Math.round in JavaScript: halves round up
    return math.floor(value + 0.5)

def _find_anchor(program_slug: str, slug: str) -> str | None:
    for anchor, members in MOVEMENT_GROUPS.get(program_slug, {}).items():
        if slug in members:
            return anchor
    return None

def compute_targets(
    program: ProgramDefinition,
    results: Iterable[Mapping],
) -> dict[TargetKey, TargetSpec]:

    # Return one target per (week, day, exercise).
    measurements = {
        row["exercise_id"]: row for row in results
    }

    first_reps = program.weeks[0].reps
    max_reps = 20 if program.slug == "bw" else 15
    loaded_program = program.slug == "ldw"

    targets: dict[TargetKey, TargetSpec] = {}

    for week, scheme in enumerate(program.weeks, start=1):
        for day, template in enumerate(program.days, start=1):
            for item in template.exercises:
                slug = item.slug

                independent_scheme = (
                    get_independent_exercise_scheme(
                        program.slug,
                        slug,
                    )
                )

                if independent_scheme is not None:
                    # Unassessed exercises use their own initial
                    # prescription, independently of assessed lifts.
                    anchor = None
                    test = None
                    scheme_sets = independent_scheme.sets
                    scheme_reps = independent_scheme.reps

                else:
                    # Assessed lifts and existing bodyweight
                    # movement groups retain their original behavior.
                    anchor = _find_anchor(program.slug, slug)
                    test = measurements.get(anchor) if anchor else None
                    scheme_sets = scheme.sets
                    scheme_reps = scheme.reps

                targets[(week, day, slug)] = _target_for(
                    slug=slug,
                    anchor=anchor,
                    test=test,
                    scheme_sets=scheme_sets,
                    scheme_reps=scheme_reps,
                    first_reps=first_reps,
                    max_reps=max_reps,
                    loaded_program=loaded_program,
                )

    return targets

def _target_for(
    *,
    slug: str,
    anchor: str | None,
    test: Mapping | None,
    scheme_sets: int,
    scheme_reps: int,
    first_reps: int,
    max_reps: int,
    loaded_program: bool,
) -> TargetSpec:
    timed = slug in TIMED_EXERCISES
    sets = scheme_sets
    reps = scheme_reps
    regression = False

    if test is not None:
        value = test["value"]

        if slug == "plank":
            sets = 2
            if value == 0:
                reps, regression = 0, True
            else:
                reps = int(_clamp(math.floor(value * 0.5), 5, 120))
        else:
            starting = (
                0 if value == 0 else int(_clamp(math.floor(value * 0.5), 1, max_reps))
            )

            #bodyweight only: few tested reps mean lower starting volume
            # in the loaded program a low rep count means heavy test load
            if value < 6 and not loaded_program: 
                sets = 2

            if slug == anchor:
                week_ratio = scheme_reps / first_reps
                if starting == 0:
                    reps, regression = 0, True
                else:
                    reps = int(_clamp(_js_round(starting * week_ratio), 1, max_reps))
            else:
                ratio = (
                    0.75 if starting == 0 else _clamp(starting / first_reps, 0.75, 1.25)
                )
                reps = int(_clamp(_js_round(scheme_reps * ratio), 1, max_reps))

    if timed:
        return TargetSpec(
            load_basis="bodyweight",
            set_count=sets,
            target_duration_seconds=max(reps, MIN_STORED_SECONDS),
            regression_needed=regression,
        )

    reps = max(reps, MIN_STORED_REPS)

    if not loaded_program or slug in BODYWEIGHT_EXERCISES:
        return TargetSpec(
            load_basis="bodyweight",
            set_count=sets,
            target_reps=reps,
            regression_needed=regression,
        )

    # Loaded program: only the tested lifts have a known starting weight.
    weight = None
    if slug == anchor and test is not None:
        load = test.get("load_kg")
        if load is not None and load > 0 and test["value"] >= ONE_RM_MIN_REPS:
            one_rm = estimate_one_rep_max_kg(float(load), int(test["value"]))
            weight = round_up_to_step_kg(one_rm * intensity_for_reps(scheme_reps))
            # reps follow the rounded load, within the bound of the week's reps
            can_do = 30 * (one_rm / float(weight) - 1)
            reps = int(
                _clamp(
                _js_round(can_do),
                max(scheme_reps - LOADED_REP_BOUND, MIN_STORED_REPS),
                min(scheme_reps + LOADED_REP_BOUND, max_reps),
                )
            )
        else:
            # 0 tested reps: no estimate is possible, keeping the tested load
            weight = _tested_weight(test)

    # Resistance classification is independent of whether a
    # prescribed weight has been established.
    if weight is not None or slug in EXTERNAL_LOAD_EXERCISES:
        return TargetSpec(
            load_basis="external",
            set_count=sets,
            target_reps=reps,
            target_weight_kg=weight,
            regression_needed=regression,
        )

    # Exercises without measurable external resistance,
    # such as resistance-band movements, retain unspecified loading.
    return TargetSpec(
        load_basis="none",
        set_count=sets,
        target_reps=reps,
        regression_needed=regression,
    )

def _tested_weight(test: Mapping | None) -> Decimal | None:
    if test is None:
        return None

    load = test.get("load_kg")

    if load is None or load <= 0:
        return None

    return Decimal(str(round(float(load), 2))).quantize(Decimal("0.01"))
