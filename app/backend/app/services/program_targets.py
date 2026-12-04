import math
from dataclasses import dataclass
from decimal import Decimal
from typing import Iterable, Mapping

from app.services.program_definitions import ProgramDefinition

# Program exercise slug -> database exercise id.
CATALOG_EXERCISE_IDS: dict[str, int] = {
    # Recorded demo variants seeded in migration 07.
    "pull-up": 100001,
    "incline-push-up": 100002,
    "demo-bodyweight-squat": 100003,
    "banded-scapular-retraction": 100004,
    "dumbbell-bench-press": 100005,
    "bulgarian-split-squat": 100006,
    "dumbbell-lateral-raise": 100007,
    "banded-face-pull": 100008,
    "box-squat": 100009,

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
}

# Related movements share a small adjustment (same table as the frontend).
MOVEMENT_GROUPS: dict[str, dict[str, tuple[str, ...]]] = {
    "bw": {
        "pull-up": ("pull-up",),
        "incline-push-up": ("incline-push-up",),
        "demo-bodyweight-squat": ("demo-bodyweight-squat",),
        "push-up": ("push-up", "pike-push-up", "bench-dip"),
        "bodyweight-squat": (
            "bodyweight-squat",
            "reverse-lunge",
            "glute-bridge",
            "burpee",
        ),
        "plank": ("plank",),
    },
    "ldw": {
        "dumbbell-bench-press": ("dumbbell-bench-press", "dumbbell-lateral-raise"),
        "bulgarian-split-squat": ("bulgarian-split-squat",),
        "box-squat": ("box-squat",),
        "barbell-bench-press": (
            "barbell-bench-press",
            "dumbbell-shoulder-press",
            "cable-fly",
            "triceps-pushdown",
        ),
        "barbell-back-squat": ("barbell-back-squat", "dumbbell-lunge"),
        "romanian-deadlift": (
            "romanian-deadlift",
            "lat-pulldown",
            "dumbbell-row",
            "dumbbell-curl",
        ),
    },
}

TIMED_EXERCISES = frozenset({"plank", "wall-sit"})

# A stored target must be positive. When the baseline value is 0 the
# frontend shows "regression needed"; the database keeps this minimum.
MIN_STORED_REPS = 1
MIN_STORED_SECONDS = 5

@dataclass(frozen=True)
class TargetSpec:
    load_basis: str  # bodyweight | external | none
    set_count: int
    target_reps: int | None = None
    target_duration_seconds: int | None = None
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
    
    # return one target per (week, day, exercise) of the program.
    measurements = {row["exercise_id"]: row for row in results}

    first_reps = program.weeks[0].reps
    max_reps = 20 if program.slug == "bw" else 15
    loaded_program = program.slug == "ldw"

    targets: dict[TargetKey, TargetSpec] = {}

    for week, scheme in enumerate(program.weeks, start=1):
        for day, template in enumerate(program.days, start=1):
            for item in template.exercises:
                slug = item.slug
                anchor = _find_anchor(program.slug, slug)
                test = measurements.get(anchor) if anchor else None

                targets[(week, day, slug)] = _target_for(
                    slug=slug,
                    anchor=anchor,
                    test=test,
                    scheme_sets=scheme.sets,
                    scheme_reps=scheme.reps,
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

            if value < 6:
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

    if not loaded_program:
        return TargetSpec(
            load_basis="bodyweight",
            set_count=sets,
            target_reps=reps,
            regression_needed=regression,
        )

    # Loaded program: only the tested lifts have a known starting weight.
    weight = _tested_weight(test) if slug == anchor else None

    if weight is not None:
        return TargetSpec(
            load_basis="external",
            set_count=sets,
            target_reps=reps,
            target_weight_kg=weight,
            regression_needed=regression,
        )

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