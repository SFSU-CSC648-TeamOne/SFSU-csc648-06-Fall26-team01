"""Baseline -> planned prescriptions -> linked workout logging.

Run from app/backend:
    python -m pytest tests/test_baseline_enrollment_api.py -v

Uses the in-memory SQLite fixtures from conftest.py.
"""

import pytest
from sqlalchemy import select

from app.models import Exercise
from app.models.program_instance import ProgramInstance, ProgramInstanceStatus
from app.services.program_targets import CATALOG_EXERCISE_IDS

BW_RESULTS = [
    {"exercise_id": "incline-push-up", "value": 12, "load_kg": None},
    {"exercise_id": "bodyweight-squat", "value": 12, "load_kg": None},
    {"exercise_id": "plank", "value": 40, "load_kg": None},
]

LDW_RESULTS = [
    {"exercise_id": "dumbbell-bench-press", "value": 8, "load_kg": 40},
    {"exercise_id": "box-squat", "value": 8, "load_kg": 60},
    {"exercise_id": "romanian-deadlift", "value": 8, "load_kg": 50},
]


@pytest.fixture
def exercises(db_session):
    for slug, exercise_id in CATALOG_EXERCISE_IDS.items():
        db_session.add(Exercise(id=exercise_id, name=f"Test {slug}"))
    db_session.commit()


def post_baseline(client, user, program, results):
    return client.post(
        "/api/program-baselines",
        json={"program_slug": program, "results": results},
        headers=user["headers"],
    )


def get_schedule(client, user, program):
    response = client.get(
        f"/api/adaptations/planned-schedule?program={program}",
        headers=user["headers"],
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_baseline_creates_the_planned_schedule(client, make_user, exercises):
    user = make_user()

    assert post_baseline(client, user, "bw", BW_RESULTS).status_code == 201

    schedule = get_schedule(client, user, "bw")

    # 4 weeks x 5 workout days
    assert len(schedule) == 20

    day_one = schedule[0]
    assert (day_one["program_week"], day_one["program_day"]) == (1, 1)

    push_up = [
        s for s in day_one["sets"] if s["exercise_id"] == CATALOG_EXERCISE_IDS["incline-push-up"]
    ]
    # 12 tested reps -> 6 starting reps, 3 sets, bodyweight
    assert [s["set_number"] for s in push_up] == [1, 2, 3]
    assert {s["target_reps"] for s in push_up} == {6}
    assert {s["load_basis"] for s in push_up} == {"bodyweight"}
    assert {s["target_weight_kg"] for s in push_up} == {None}


def test_plank_is_prescribed_in_seconds(client, make_user, exercises):
    user = make_user()
    post_baseline(client, user, "bw", BW_RESULTS)

    day_one = get_schedule(client, user, "bw")[0]
    plank = [
        s for s in day_one["sets"] if s["exercise_id"] == CATALOG_EXERCISE_IDS["plank"]
    ]

    assert len(plank) == 2
    assert {s["target_duration_seconds"] for s in plank} == {20}
    assert {s["target_reps"] for s in plank} == {None}

def test_loaded_program_prescribes_from_estimated_1rm(
    client, make_user, exercises
):
    user = make_user()

    response = post_baseline(client, user, "ldw", LDW_RESULTS)
    assert response.status_code == 201, response.text

    day_one = get_schedule(client, user, "ldw")[0]

    bench = [
        s
        for s in day_one["sets"]
        if s["exercise_id"]
        == CATALOG_EXERCISE_IDS["dumbbell-bench-press"]
    ]

    assert bench
    assert {s["load_basis"] for s in bench} == {"external"}
    assert {s["target_weight_kg"] for s in bench} == {38.56}

    fly = [
        s
        for s in day_one["sets"]
        if s["exercise_id"]
        == CATALOG_EXERCISE_IDS["cable-fly"]
    ]

    assert fly
    assert {s["load_basis"] for s in fly} == {"external"}
    assert {s["target_weight_kg"] for s in fly} == {None}

@pytest.mark.parametrize("invalid_reps", [0, 13])
def test_loaded_assessment_rejects_reps_outside_the_1rm_range(
    client, make_user, exercises, invalid_reps
):
    user = make_user()
    results = [{**r} for r in LDW_RESULTS]
    results[0]["value"] = invalid_reps

    response = post_baseline(client, user, "ldw", results)

    assert response.status_code == 422, response.text
    assert get_schedule(client, user, "ldw") == []


@pytest.mark.parametrize("valid_reps", [1, 8, 12])
def test_loaded_assessment_accepts_reps_within_the_1rm_range(
    client, make_user, exercises, valid_reps
):
    user = make_user()
    results = [{**r, "value": valid_reps} for r in LDW_RESULTS]

    response = post_baseline(client, user, "ldw", results)

    assert response.status_code == 201, response.text
    assert len(get_schedule(client, user, "ldw")) == 20

def test_loaded_assessment_rejects_reps_outside_the_1rm_range(
    client, make_user, exercises
):
    user = make_user()
    too_many = [{**r} for r in LDW_RESULTS]
    too_many[0]["value"] = 13

    response = post_baseline(client, user, "ldw", too_many)

    assert response.status_code == 422, response.text
    assert get_schedule(client, user, "ldw") == []

    at_limit = [{**r, "value": 12} for r in LDW_RESULTS]
    assert post_baseline(client, user, "ldw", at_limit).status_code == 201

@pytest.mark.parametrize("final_reps", [0, 12, 14])
def test_final_assessment_is_not_restricted_by_1rm_range(
    client, make_user, db_session, exercises, final_reps
):
    user = make_user()
    assert post_baseline(
        client, user, "ldw", LDW_RESULTS
    ).status_code == 201

    instance_id = get_schedule(
        client, user, "ldw"
    )[0]["program_instance_id"]

    instance = db_session.get(ProgramInstance, instance_id)
    instance.status = ProgramInstanceStatus.completed.value
    db_session.commit()

    url = (
        f"/api/program-baselines/enrollments/"
        f"{instance_id}/final-assessment"
    )

    results = [{**r, "value": final_reps} for r in LDW_RESULTS]

    response = client.post(
        url,
        json={"results": results},
        headers=user["headers"],
    )

    assert response.status_code == 201, response.text

def test_starting_assessment_cannot_replace_an_active_plan(
    client, make_user, exercises
):
    user = make_user()
    first = post_baseline(client, user, "bw", BW_RESULTS)
    assert first.status_code == 201, first.text
    original_schedule = get_schedule(client, user, "bw")

    second = post_baseline(client, user, "bw", BW_RESULTS)

    assert second.status_code == 409, second.text
    assert get_schedule(client, user, "bw") == original_schedule


def test_failed_schedule_rolls_back_the_starting_assessment(client, make_user):
    # The exercise catalog is empty for this test.
    user = make_user()

    response = post_baseline(client, user, "bw", BW_RESULTS)

    assert response.status_code == 422, response.text
    assert get_schedule(client, user, "bw") == []

    latest = client.get(
        "/api/program-baselines/latest",
        params={"program": "bw"},
        headers=user["headers"],
    )
    assert latest.status_code == 200, latest.text
    assert latest.json() is None

def test_final_assessment_belongs_to_the_completed_enrollment(
    client, make_user, db_session, exercises
):
    user = make_user()
    other = make_user(email="other-assessment@example.com")
    initial = post_baseline(client, user, "bw", BW_RESULTS)
    assert initial.status_code == 201, initial.text
    baseline = initial.json()

    instance_id = get_schedule(client, user, "bw")[0]["program_instance_id"]
    url = f"/api/program-baselines/enrollments/{instance_id}/final-assessment"
    results = [{**result, "value": result["value"] + 2} for result in BW_RESULTS]

    early = client.post(url, json={"results": results}, headers=user["headers"])
    assert early.status_code == 409, early.text

    # Set up the completed state directly to test the assessment endpoint.
    instance = db_session.get(ProgramInstance, instance_id)
    instance.status = ProgramInstanceStatus.completed.value
    db_session.commit()

    wrong_owner = client.get(url, headers=other["headers"])
    assert wrong_owner.status_code == 404, wrong_owner.text

    before = client.get(url, headers=user["headers"])
    assert before.status_code == 200, before.text
    assert before.json() == {"baseline": baseline, "final": None}

    saved = client.post(url, json={"results": results}, headers=user["headers"])
    assert saved.status_code == 201, saved.text
    comparison = saved.json()
    assert comparison["baseline"] == baseline
    assert comparison["final"]["id"] != baseline["id"]
    assert comparison["final"]["results"] == results

    after = client.get(url, headers=user["headers"])
    assert after.status_code == 200, after.text
    assert after.json() == comparison

    duplicate = client.post(url, json={"results": results}, headers=user["headers"])
    assert duplicate.status_code == 409, duplicate.text
    assert db_session.scalars(select(ProgramInstance.id)).all() == [instance_id]

    latest = client.get(
        "/api/program-baselines/latest",
        params={"program": "bw"},
        headers=user["headers"],
    )
    assert latest.status_code == 200, latest.text
    assert latest.json() == baseline

def test_schedule_is_private_to_each_user(client, make_user, exercises):
    owner = make_user(email="owner@example.com")
    other = make_user(email="other@example.com")

    post_baseline(client, owner, "bw", BW_RESULTS)

    assert get_schedule(client, other, "bw") == []


def test_logged_sets_link_to_their_prescription(client, make_user, exercises):
    user = make_user()
    post_baseline(client, user, "bw", BW_RESULTS)

    day_one = get_schedule(client, user, "bw")[0]
    first = day_one["sets"][0]

    response = client.post(
        "/api/workout-records",
        json={
            "program_slug": "bw",
            "program_week": day_one["program_week"],
            "program_day": day_one["program_day"],
            "entries": [
                {
                    "exercise_id": first["exercise_id"],
                    "set_number": first["set_number"],
                    "reps": first["target_reps"],
                    "status": "completed",
                    "load_basis": first["load_basis"],
                    "prescription_set_id": first["id"],
                }
            ],
        },
        headers=user["headers"],
    )

    assert response.status_code == 201, response.text
    entry = response.json()["entries"][0]
    assert entry["prescription_set_id"] == first["id"]
    assert entry["load_basis"] == first["load_basis"]


def test_planned_prescriptions_include_the_program_instance(
    client, make_user, exercises
):
    user = make_user()
    post_baseline(client, user, "bw", BW_RESULTS)

    response = client.get(
        "/api/adaptations/planned-prescriptions?program=bw",
        headers=user["headers"],
    )

    assert response.status_code == 200, response.text
    items = response.json()
    assert len(items) == 20

    # Every prescription of the plan belongs to the same enrollment,
    # which the program-wide adaptation endpoints need.
    instance_ids = {item["program_instance_id"] for item in items}
    assert len(instance_ids) == 1
    assert None not in instance_ids
    
def test_loaded_program_pull_up_prescription(
    client, make_user, exercises
):
    user = make_user()

    response = post_baseline(client, user, "ldw", LDW_RESULTS)
    assert response.status_code == 201, response.text

    schedule = get_schedule(client, user, "ldw")

    pull_ups = [
        s
        for day in schedule
        for s in day["sets"]
        if s["exercise_id"] == CATALOG_EXERCISE_IDS["pull-up"]
    ]

    assert pull_ups
    assert {s["load_basis"] for s in pull_ups} == {"bodyweight"}
    assert {s["target_weight_kg"] for s in pull_ups} == {None}



def _exercise_set_and_body(
    client,
    user,
    exercise_slug="dumbbell-bench-press",
):
    day_one = get_schedule(client, user, "ldw")[0]

    prescribed_set = next(
        s
        for s in day_one["sets"]
        if s["exercise_id"] == CATALOG_EXERCISE_IDS[exercise_slug]
    )

    entry = {
        "exercise_id": prescribed_set["exercise_id"],
        "set_number": prescribed_set["set_number"],
        "reps": prescribed_set["target_reps"],
        "status": "completed",
        "prescription_set_id": prescribed_set["id"],
    }

    body = {
        "program_slug": "ldw",
        "program_week": day_one["program_week"],
        "program_day": day_one["program_day"],
        "entries": [entry],
    }

    return prescribed_set, entry, body


def test_completed_loaded_set_without_weight_is_rejected(
    client, make_user, exercises
):
    user = make_user()
    assert post_baseline(client, user, "ldw", LDW_RESULTS).status_code == 201
    _bench, _entry, body = _exercise_set_and_body(client, user)

    response = client.post("/api/workout-records", json=body, headers=user["headers"])

    assert response.status_code == 422, response.text


def test_loaded_set_takes_its_load_basis_from_the_prescription(
    client, make_user, exercises
):
    user = make_user()
    assert post_baseline(client, user, "ldw", LDW_RESULTS).status_code == 201
    bench, entry, body = _exercise_set_and_body(client, user)
    entry["weight_kg"] = bench["target_weight_kg"]

    response = client.post("/api/workout-records", json=body, headers=user["headers"])

    assert response.status_code == 201, response.text
    saved = response.json()["entries"][0]
    assert saved["load_basis"] == "external"
    assert saved["weight_kg"] == bench["target_weight_kg"]


def test_completed_loaded_set_accepts_zero_weight(client, make_user, exercises):
    user = make_user()
    assert post_baseline(client, user, "ldw", LDW_RESULTS).status_code == 201
    _bench, entry, body = _exercise_set_and_body(client, user)
    entry["weight_kg"] = 0

    response = client.post("/api/workout-records", json=body, headers=user["headers"])

    assert response.status_code == 201, response.text
    saved = response.json()["entries"][0]
    assert saved["weight_kg"] == 0
    assert saved["load_basis"] == "external"

def test_skipped_loaded_set_does_not_need_a_weight(client, make_user, exercises):
    user = make_user()
    assert post_baseline(client, user, "ldw", LDW_RESULTS).status_code == 201
    _bench, entry, body = _exercise_set_and_body(client, user)
    entry["status"] = "skipped"
    entry["reps"] = None

    response = client.post("/api/workout-records", json=body, headers=user["headers"])

    assert response.status_code == 201, response.text

@pytest.mark.parametrize(
    "exercise_slug",
    [
        "dumbbell-lateral-raise",
        "cable-fly",
        "triceps-pushdown",
    ],
)
def test_pending_loaded_accessory_accepts_actual_weight(
    client, make_user, exercises, exercise_slug
):
    user = make_user()

    response = post_baseline(
        client, user, "ldw", LDW_RESULTS
    )
    assert response.status_code == 201, response.text

    prescribed_set, entry, body = _exercise_set_and_body(
        client, user, exercise_slug
    )

    assert prescribed_set["load_basis"] == "external"
    assert prescribed_set["target_weight_kg"] is None

    entry["weight_kg"] = 10.0
    entry["load_basis"] = "external"

    response = client.post(
        "/api/workout-records",
        json=body,
        headers=user["headers"],
    )

    assert response.status_code == 201, response.text

    saved = response.json()["entries"][0]

    assert saved["prescription_set_id"] == prescribed_set["id"]
    assert saved["weight_kg"] == 10.0
    assert saved["load_basis"] == "external"
    assert saved["status"] == "completed"
    assert saved["observation_type"] == "training"

def test_pending_loaded_accessory_requires_actual_weight(
    client, make_user, exercises
):
    user = make_user()

    assert post_baseline(
        client, user, "ldw", LDW_RESULTS
    ).status_code == 201

    prescribed_set, entry, body = _exercise_set_and_body(
        client, user, "cable-fly"
    )

    assert prescribed_set["load_basis"] == "external"
    assert prescribed_set["target_weight_kg"] is None

    entry["load_basis"] = "external"

    response = client.post(
        "/api/workout-records",
        json=body,
        headers=user["headers"],
    )

    assert response.status_code == 422, response.text

def test_logging_accessory_does_not_automatically_set_target(
    client, make_user, exercises
):
    user = make_user()

    assert post_baseline(
        client, user, "ldw", LDW_RESULTS
    ).status_code == 201

    prescribed_set, entry, body = _exercise_set_and_body(
        client, user, "cable-fly"
    )

    entry["weight_kg"] = 10.0
    entry["load_basis"] = "external"

    response = client.post(
        "/api/workout-records",
        json=body,
        headers=user["headers"],
    )

    assert response.status_code == 201, response.text

    schedule = get_schedule(client, user, "ldw")

    accessory_sets = [
        s
        for day in schedule
        for s in day["sets"]
        if s["exercise_id"] == CATALOG_EXERCISE_IDS["cable-fly"]
    ]

    assert accessory_sets
    assert all(
        s["target_weight_kg"] is None
        for s in accessory_sets
    )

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
def test_enrollment_persists_independent_exercise_schemes(
    client,
    make_user,
    exercises,
    exercise_slug,
    expected_sets,
    expected_reps,
    expected_basis,
):
    user = make_user()

    response = post_baseline(
        client, user, "ldw", LDW_RESULTS
    )
    assert response.status_code == 201, response.text

    schedule = get_schedule(client, user, "ldw")

    assert len(schedule) == 20

    exercise_id = CATALOG_EXERCISE_IDS[exercise_slug]
    matching_weeks = set()

    for day in schedule:
        matching_sets = [
            s
            for s in day["sets"]
            if s["exercise_id"] == exercise_id
        ]

        if not matching_sets:
            continue

        matching_weeks.add(day["program_week"])

        assert len(matching_sets) == expected_sets

        assert sorted(
            s["set_number"] for s in matching_sets
        ) == list(range(1, expected_sets + 1))

        for prescribed_set in matching_sets:
            assert prescribed_set["target_reps"] == expected_reps
            assert prescribed_set["load_basis"] == expected_basis
            assert prescribed_set["target_weight_kg"] is None
            assert prescribed_set["target_duration_seconds"] is None

    assert matching_weeks == {1, 2, 3, 4}

def test_independent_prescriptions_do_not_depend_on_assessment(
    client, make_user, exercises
):
    first_user = make_user(
        email="lower-baseline@example.com"
    )

    second_user = make_user(
        email="higher-baseline@example.com"
    )

    low_results = [
        {**result, "value": 3, "load_kg": 20}
        for result in LDW_RESULTS
    ]

    high_results = [
        {**result, "value": 12, "load_kg": 100}
        for result in LDW_RESULTS
    ]

    first_response = post_baseline(
        client, first_user, "ldw", low_results
    )

    second_response = post_baseline(
        client, second_user, "ldw", high_results
    )

    assert first_response.status_code == 201, first_response.text
    assert second_response.status_code == 201, second_response.text

    first_schedule = get_schedule(
        client, first_user, "ldw"
    )

    second_schedule = get_schedule(
        client, second_user, "ldw"
    )

    independent_ids = {
        CATALOG_EXERCISE_IDS[slug]
        for slug in (
            "dumbbell-lateral-raise",
            "cable-fly",
            "triceps-pushdown",
            "dumbbell-curl",
            "bulgarian-split-squat",
            "pull-up",
            "banded-scapular-retraction",
        )
    }

    def independent_targets(schedule):
        return {
            (
                day["program_week"],
                day["program_day"],
                s["exercise_id"],
                s["set_number"],
            ): (
                s["target_reps"],
                s["target_duration_seconds"],
                s["target_weight_kg"],
                s["load_basis"],
            )
            for day in schedule
            for s in day["sets"]
            if s["exercise_id"] in independent_ids
        }

    first_targets = independent_targets(first_schedule)
    second_targets = independent_targets(second_schedule)

    assert first_targets
    assert first_targets == second_targets

    # Assessed lifts must still differ between users.
    bench_id = CATALOG_EXERCISE_IDS["dumbbell-bench-press"]

    first_bench = next(
        s
        for s in first_schedule[0]["sets"]
        if s["exercise_id"] == bench_id
    )

    second_bench = next(
        s
        for s in second_schedule[0]["sets"]
        if s["exercise_id"] == bench_id
    )

    assert first_bench["target_weight_kg"] is not None
    assert second_bench["target_weight_kg"] is not None

    assert (
        second_bench["target_weight_kg"]
        > first_bench["target_weight_kg"]
    )
