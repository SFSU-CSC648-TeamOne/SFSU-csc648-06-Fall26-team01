import pytest
# from decimal import Decimal

from app.services.program_definitions import (
    get_program_definition,
    required_exercise_slugs,
)
from app.services.program_targets import (
    CATALOG_EXERCISE_IDS,
    compute_targets,
    round_up_to_step_kg,
)

BW = get_program_definition("bw")
LDW = get_program_definition("ldw")

def bw_results(push=12, squat=12, plank=40):
    return [
        {"exercise_id": "incline-push-up", "value": push, "load_kg": None},
        {"exercise_id": "bodyweight-squat", "value": squat, "load_kg": None},
        {"exercise_id": "plank", "value": plank, "load_kg": None},
    ]

def ldw_results(bench=8, squat=8, rdl=8, load=40.0):
    return [
        {"exercise_id": "dumbbell-bench-press", "value": bench, "load_kg": load},
        {"exercise_id": "box-squat", "value": squat, "load_kg": load},
        {"exercise_id": "romanian-deadlift", "value": rdl, "load_kg": load},
    ]

def test_every_program_exercise_has_a_database_id():
    for program in (BW, LDW):
        assert required_exercise_slugs(program) <= set(CATALOG_EXERCISE_IDS)

def test_database_ids_are_unique():
    ids = list(CATALOG_EXERCISE_IDS.values())
    assert len(ids) == len(set(ids))

def test_every_week_day_and_exercise_gets_a_target():
    for program, results in ((BW, bw_results()), (LDW, ldw_results())):
        targets = compute_targets(program, results)
        expected = {
            (week, day, item.slug)
            for week in range(1, program.week_count + 1)
            for day, template in enumerate(program.days, start=1)
            for item in template.exercises
        }
        assert set(targets) == expected

def test_anchor_reps_follow_half_of_the_tested_reps():
    # 12 tested reps -> 6 starting reps, scaled by the week scheme (10,12,10,12 reps)
    targets = compute_targets(BW, bw_results(push=12))
    assert targets[(1, 1, "incline-push-up")].target_reps == 6
    assert targets[(2, 1, "incline-push-up")].target_reps == 7  # round(6 * 1.2) = 7
    assert targets[(1, 1, "incline-push-up")].set_count == 3

def test_low_baseline_uses_two_sets():
    targets = compute_targets(BW, bw_results(push=5))
    assert targets[(1, 1, "incline-push-up")].set_count == 2

def test_plank_is_timed_half_of_the_tested_seconds():
    spec = compute_targets(BW, bw_results(plank=40))[(1, 1, "plank")]
    assert spec.target_duration_seconds == 20
    assert spec.target_reps is None
    assert spec.set_count == 2
    assert spec.load_basis == "bodyweight"

def test_plank_target_is_clamped():
    assert (
        compute_targets(BW, bw_results(plank=8))[(1, 1, "plank")].target_duration_seconds
        == 5
    )
    assert (
        compute_targets(BW, bw_results(plank=600))[(1, 1, "plank")].target_duration_seconds
        == 120
    )

def test_zero_baseline_is_flagged_and_stored_with_a_minimum():
    spec = compute_targets(BW, bw_results(push=0))[(1, 1, "incline-push-up")]
    assert spec.regression_needed is True
    assert spec.target_reps == 1

    plank = compute_targets(BW, bw_results(plank=0))[(1, 1, "plank")]
    assert plank.regression_needed is True
    assert plank.target_duration_seconds == 5

def test_related_exercise_uses_a_limited_ratio():
    # 12 tested reps -> 6 starting; ratio = clamp(6/10, 0.75, 1.25) = 0.75
    targets = compute_targets(BW, bw_results(push=12))
    assert targets[(1, 1, "pike-push-up")].target_reps == 8  # round(10 * 0.75)

def test_exercise_outside_every_group_keeps_the_template_values():
    spec = compute_targets(BW, bw_results())[(1, 1, "mountain-climbers")]
    assert (spec.set_count, spec.target_reps) == (3, 10)

def test_bodyweight_program_never_has_a_weight():
    for spec in compute_targets(BW, bw_results()).values():
        assert spec.load_basis == "bodyweight"
        assert spec.target_weight_kg is None

def lb(kg):
    return round(float(kg) * 2.2046226218, 1)

def test_loaded_program_prescribes_weight_only_for_tested_lifts():
    targets = compute_targets(LDW, ldw_results(load=42.5))

    bench = targets[(1, 1, "dumbbell-bench-press")]
    assert bench.load_basis == "external"
    assert bench.target_weight_kg is not None

    # Unassessed loaded exercises retain their resistance
    # classification while their weight target is pending.
    fly = targets[(1, 1, "cable-fly")]
    assert fly.load_basis == "external"
    assert fly.target_weight_kg is None

def test_loaded_lift_is_prescribed_from_estimated_1rm_315_lb_for_12_reps():
    # 315 lb for 12 reps -> Epley 1RM 441 lb.
    kg = 315 / 2.2046226218
    results = ldw_results(bench=12, squat=12, rdl=12, load=kg)
    targets = compute_targets(LDW, results)

    # (week, expected load in lb, expected sets, expected reps)
    expected = [(1, 335, 3, 9), (2, 350, 3, 8), (3, 350, 4, 8), (4, 370, 4, 6)]
    for week, pounds, sets, reps in expected:
        spec = targets[(week, 1, "dumbbell-bench-press")]
        assert lb(spec.target_weight_kg) == pounds
        assert (spec.set_count, spec.target_reps) == (sets, reps)

def test_each_assessed_lift_uses_its_own_1rm():
    kgs = {
        "bench": 100 / 2.2046226218,
        "squat": 200 / 2.2046226218,
        "rdl": 150 / 2.2046226218,
    }
    results = [
        {"exercise_id": "dumbbell-bench-press", "value": 10, "load_kg": kgs["bench"]},
        {"exercise_id": "box-squat", "value": 10, "load_kg": kgs["squat"]},
        {"exercise_id": "romanian-deadlift", "value": 10, "load_kg": kgs["rdl"]},
    ]
    targets = compute_targets(LDW, results)
    bench = targets[(1, 1, "dumbbell-bench-press")].target_weight_kg
    squat = targets[(1, 3, "box-squat")].target_weight_kg
    rdl = targets[(1, 3, "romanian-deadlift")].target_weight_kg
    assert bench < rdl < squat

def test_loaded_targets_round_up_to_5_lb_steps():
    for load in (40.0, 61.3, 87.7, 142.9):
        targets = compute_targets(LDW, ldw_results(load=load))
        for spec in targets.values():
            if spec.target_weight_kg is not None:
                assert round(lb(spec.target_weight_kg)) % 5 == 0

def test_round_up_to_step_examples():
    assert lb(round_up_to_step_kg(21 / 2.2046226218)) == 25
    assert lb(round_up_to_step_kg(23 / 2.2046226218)) == 25
    assert lb(round_up_to_step_kg(25 / 2.2046226218)) == 25


def test_assessed_loaded_lifts_keep_weekly_scheme_sets():
    assessed_lifts = {
        "dumbbell-bench-press",
        "box-squat",
        "romanian-deadlift",
    }

    kg = 135 / 2.2046226218

    for reps in (1, 3, 5, 8, 12):
        targets = compute_targets(
            LDW,
            ldw_results(
                bench=reps,
                squat=reps,
                rdl=reps,
                load=kg,
            ),
        )

        for (week, _day, slug), spec in targets.items():
            if slug in assessed_lifts:
                assert spec.set_count == LDW.weeks[week - 1].sets
                assert spec.target_weight_kg is not None
                assert spec.load_basis == "external"


def test_bodyweight_low_baseline_still_uses_two_sets():
    assert compute_targets(BW, bw_results(push=5))[(1, 1, "incline-push-up")].set_count == 2

def test_tested_reps_outside_1_to_12_are_rejected():
    for reps in (13, 20):
        with pytest.raises(ValueError):
            compute_targets(LDW, ldw_results(bench=reps, squat=8, rdl=8))

def test_loaded_lift_without_a_recorded_load_has_no_weight_target():
    targets = compute_targets(LDW, ldw_results(load=0))
    spec = targets[(1, 1, "dumbbell-bench-press")]

    assert spec.load_basis == "external"
    assert spec.target_weight_kg is None

def test_loaded_program_pull_up_uses_bodyweight():
    targets = compute_targets(LDW, ldw_results())
    spec = targets[(1, 2, "pull-up")]

    assert spec.load_basis == "bodyweight"
    assert spec.target_weight_kg is None

def test_bulgarian_split_squat_respects_program_loading():
    bw_targets = compute_targets(BW, bw_results())
    ldw_targets = compute_targets(LDW, ldw_results())

    bw_spec = bw_targets[(1, 2, "bulgarian-split-squat")]
    ldw_spec = ldw_targets[(1, 3, "bulgarian-split-squat")]

    assert bw_spec.load_basis == "bodyweight"
    assert bw_spec.target_weight_kg is None

    assert ldw_spec.load_basis == "external"
    assert ldw_spec.target_weight_kg is None

@pytest.mark.parametrize(
    "exercise_slug",
    [
        "dumbbell-lateral-raise",
        "cable-fly",
        "triceps-pushdown",
        "dumbbell-curl",
        "bulgarian-split-squat",
    ],
)
def test_unassessed_loaded_exercises_have_pending_weight_targets(
    exercise_slug,
):
    targets = compute_targets(LDW, ldw_results())

    matching = [
        spec
        for (_, _, slug), spec in targets.items()
        if slug == exercise_slug
    ]

    # Ensure the exercise actually exists in the schedule.
    assert matching

    for spec in matching:
        assert spec.load_basis == "external"
        assert spec.target_weight_kg is None
        assert spec.target_reps > 0
        assert spec.set_count > 0


def test_banded_scapular_retraction_has_unspecified_resistance():
    targets = compute_targets(LDW, ldw_results())

    matching = [
        spec
        for (_, _, slug), spec in targets.items()
        if slug == "banded-scapular-retraction"
    ]

    assert matching

    for spec in matching:
        assert spec.load_basis == "none"
        assert spec.target_weight_kg is None

@pytest.mark.parametrize(
    "exercise_slug, expected_sets, expected_reps, expected_basis",
    [
        ("dumbbell-lateral-raise", 3, 12, "external"),
        ("cable-fly", 3, 12, "external"),
        ("triceps-pushdown", 3, 12, "external"),
        ("dumbbell-curl", 3, 12, "external"),
        ("bulgarian-split-squat", 3, 10, "external"),
        ("pull-up", 3, 5, "bodyweight"),
        ("banded-scapular-retraction", 3, 15, "none"),
    ],
)
def test_independent_exercise_prescription_schemes(
    exercise_slug,
    expected_sets,
    expected_reps,
    expected_basis,
):
    targets = compute_targets(LDW, ldw_results())

    matching = [
        (week, spec)
        for (week, _day, slug), spec in targets.items()
        if slug == exercise_slug
    ]

    assert matching

    assert {week for week, _ in matching} == {
        1, 2, 3, 4
    }

    for _, spec in matching:
        assert spec.set_count == expected_sets
        assert spec.target_reps == expected_reps
        assert spec.load_basis == expected_basis
        assert spec.target_weight_kg is None
        assert spec.target_duration_seconds is None
        assert spec.regression_needed is False

@pytest.mark.parametrize(
    "exercise_slug",
    [
        "dumbbell-lateral-raise",
        "cable-fly",
        "triceps-pushdown",
        "dumbbell-curl",
        "bulgarian-split-squat",
        "pull-up",
        "banded-scapular-retraction",
    ],
)
def test_unassessed_exercises_are_independent_of_baseline(
    exercise_slug,
):
    low_targets = compute_targets(
        LDW,
        ldw_results(
            bench=1,
            squat=2,
            rdl=3,
            load=20.0,
        ),
    )

    high_targets = compute_targets(
        LDW,
        ldw_results(
            bench=12,
            squat=11,
            rdl=10,
            load=100.0,
        ),
    )

    matching_keys = [
        key
        for key in low_targets
        if key[2] == exercise_slug
    ]

    assert matching_keys

    for key in matching_keys:
        assert low_targets[key] == high_targets[key]

@pytest.mark.parametrize(
    "exercise_slug",
    [
        "dumbbell-bench-press",
        "box-squat",
        "romanian-deadlift",
    ],
)
def test_assessed_lifts_remain_responsive_to_baseline(
    exercise_slug,
):
    low_targets = compute_targets(
        LDW,
        ldw_results(load=20.0),
    )

    high_targets = compute_targets(
        LDW,
        ldw_results(load=100.0),
    )

    matching_keys = [
        key
        for key in low_targets
        if key[2] == exercise_slug
    ]

    assert matching_keys

    for key in matching_keys:
        low = low_targets[key]
        high = high_targets[key]

        assert low.target_weight_kg is not None
        assert high.target_weight_kg is not None

        assert high.target_weight_kg > low.target_weight_kg
        assert high.set_count == low.set_count
        assert low.load_basis == "external"
        assert high.load_basis == "external"
