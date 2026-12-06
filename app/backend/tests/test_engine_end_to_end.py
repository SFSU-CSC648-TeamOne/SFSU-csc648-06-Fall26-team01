"""The adaptive engine, from baseline to approved change.

Run from app/backend:
    python -m pytest tests/test_engine_end_to_end.py -v

A user takes the baseline, logs push-up sets in earlier workouts, and
the engine decides what the next push-up workout should ask for.
Uses the in-memory SQLite fixtures from conftest.py.
"""

import pytest

from app.models import Exercise
from app.services.program_targets import CATALOG_EXERCISE_IDS

PUSH_UP = CATALOG_EXERCISE_IDS["incline-push-up"]

BW_RESULTS = [
    {"exercise_id": "incline-push-up", "value": 12, "load_kg": None},
    {"exercise_id": "bodyweight-squat", "value": 12, "load_kg": None},
    {"exercise_id": "plank", "value": 40, "load_kg": None},
]


@pytest.fixture
def exercises(db_session):
    for slug, exercise_id in CATALOG_EXERCISE_IDS.items():
        db_session.add(Exercise(id=exercise_id, name=f"Test {slug}"))
    db_session.commit()


@pytest.fixture
def user(client, make_user, exercises):
    user = make_user()

    response = client.post(
        "/api/program-baselines",
        json={"program_slug": "bw", "results": BW_RESULTS},
        headers=user["headers"],
    )
    assert response.status_code == 201, response.text

    return user


def push_up_days(client, user):
    """Scheduled workouts that contain push-up set 1, in plan order."""

    response = client.get(
        "/api/adaptations/planned-schedule?program=bw",
        headers=user["headers"],
    )
    assert response.status_code == 200, response.text

    days = []

    for day in response.json():
        first_set = [
            item
            for item in day["sets"]
            if item["exercise_id"] == PUSH_UP and item["set_number"] == 1
        ]

        if first_set:
            days.append((day, first_set[0]))

    return days


def log_push_up(client, user, day, planned, reps, number):
    """Log push-up set 1 of one workout (a later date for each number)."""

    response = client.post(
        "/api/workout-records",
        json={
            "program_slug": "bw",
            "program_week": day["program_week"],
            "program_day": day["program_day"],
            "performed_at": f"2026-11-{number:02d}T10:00:00Z",
            "entries": [
                {
                    "exercise_id": PUSH_UP,
                    "set_number": 1,
                    "reps": reps,
                    "status": "completed",
                    "load_basis": planned["load_basis"],
                    "prescription_set_id": planned["id"],
                }
            ],
        },
        headers=user["headers"],
    )
    assert response.status_code == 201, response.text


def log_history(client, user, count, *, beat_target_by=1):
    """Log `count` earlier push-up workouts with rising reps.

    Each workout gets one more rep than the one before, starting
    `beat_target_by` above (or below, if negative) the planned target.

    Returns (day, push_up_set) for the next push-up workout, which is
    still planned: the one the engine is asked about.
    """

    days = push_up_days(client, user)
    assert len(days) > count, "the plan needs a later push-up workout"

    for index in range(count):
        day, planned = days[index]
        reps = planned["target_reps"] + beat_target_by + index
        log_push_up(client, user, day, planned, reps, index + 1)

    return days[count]


def recommendation(client, user, day):
    response = client.get(
        f"/api/adaptations/prescriptions/{day['id']}",
        headers=user["headers"],
    )
    assert response.status_code == 200, response.text

    sets = {
        (item["exercise_id"], item["set_number"]): item
        for item in response.json()["sets"]
    }

    return sets[(PUSH_UP, 1)]


def test_five_rising_observations_propose_progress(client, user):
    next_day, planned = log_history(client, user, 5)

    result = recommendation(client, user, next_day)

    assert result["decision"]["action"] == "progress"
    assert result["decision"]["confidence"] == "robust"
    assert result["decision"]["observation_count"] == 5
    assert result["decision"]["change_pct"] >= 5

    proposal = result["proposal"]
    assert proposal["adjustment_type"] == "reps"
    assert proposal["previous_value"] == planned["target_reps"]
    assert proposal["proposed_value"] == planned["target_reps"] + 1
    assert proposal["requires_approval"] is True


def test_four_observations_are_only_preliminary(client, user):
    next_day, _ = log_history(client, user, 4)

    result = recommendation(client, user, next_day)

    assert result["decision"]["action"] == "maintain"
    assert result["decision"]["confidence"] == "preliminary"
    assert result["decision"]["observation_count"] == 4
    assert result["proposal"]["adjustment_type"] == "none"


def test_two_observations_are_not_enough(client, user):
    next_day, _ = log_history(client, user, 2)

    result = recommendation(client, user, next_day)

    assert result["decision"]["action"] == "insufficient_data"
    assert result["proposal"]["adjustment_type"] == "none"


def test_missed_targets_block_progress(client, user):
    # Reps keep rising, but they stay below what the plan asked for.
    next_day, _ = log_history(client, user, 5, beat_target_by=-5)

    result = recommendation(client, user, next_day)

    assert result["decision"]["action"] == "maintain"
    assert result["proposal"]["adjustment_type"] == "none"


def test_approving_the_proposal_raises_the_planned_target(client, user):
    next_day, planned = log_history(client, user, 5)

    result = recommendation(client, user, next_day)
    proposal = result["proposal"]

    response = client.post(
        f"/api/adaptations/prescriptions/{next_day['id']}/approve",
        json={
            "approvals": [
                {
                    "prescription_set_id": result["prescription_set_id"],
                    "adjustment_type": "reps",
                    "expected_previous_value": proposal["previous_value"],
                    "expected_proposed_value": proposal["proposed_value"],
                }
            ]
        },
        headers=user["headers"],
    )
    assert response.status_code == 200, response.text

    # The plan the workout page reads now asks for one more rep.
    updated = {
        item["id"]: item
        for day in client.get(
            "/api/adaptations/planned-schedule?program=bw",
            headers=user["headers"],
        ).json()
        for item in day["sets"]
    }

    assert (
        updated[result["prescription_set_id"]]["target_reps"]
        == planned["target_reps"] + 1
    )