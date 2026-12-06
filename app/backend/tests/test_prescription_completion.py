import pytest
from sqlalchemy import select

from app.models import Exercise, WorkoutPrescription
from app.models.program_instance import ProgramInstance
from app.services.program_targets import CATALOG_EXERCISE_IDS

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
def enrolled(client, make_user, exercises):
    user = make_user()

    response = client.post(
        "/api/program-baselines",
        json={"program_slug": "bw", "results": BW_RESULTS},
        headers=user["headers"],
    )
    assert response.status_code == 201, response.text

    return user


def schedule(client, user):
    response = client.get(
        "/api/adaptations/planned-schedule?program=bw",
        headers=user["headers"],
    )
    assert response.status_code == 200, response.text
    return response.json()


def log_sets(client, user, day, sets, status="completed"):
    entries = []

    for item in sets:
        entry = {
            "exercise_id": item["exercise_id"],
            "set_number": item["set_number"],
            "status": status,
            "load_basis": item["load_basis"],
            "prescription_set_id": item["id"],
        }

        if status == "completed":
            if item["target_duration_seconds"] is not None:
                entry["duration_seconds"] = item["target_duration_seconds"]
            else:
                entry["reps"] = item["target_reps"]

        entries.append(entry)

    response = client.post(
        "/api/workout-records",
        json={
            "program_slug": "bw",
            "program_week": day["program_week"],
            "program_day": day["program_day"],
            "entries": entries,
        },
        headers=user["headers"],
    )
    assert response.status_code == 201, response.text


def planned_ids(client, user):
    response = client.get(
        "/api/adaptations/planned-prescriptions?program=bw",
        headers=user["headers"],
    )
    assert response.status_code == 200, response.text
    return {item["id"] for item in response.json()}


def required(day):
    return [item for item in day["sets"] if not item["is_optional"]]


def test_logging_every_set_completes_the_day(client, enrolled, db_session):
    day = schedule(client, enrolled)[0]

    log_sets(client, enrolled, day, required(day))

    prescription = db_session.get(WorkoutPrescription, day["id"])
    assert prescription.status == "completed"
    assert day["id"] not in planned_ids(client, enrolled)


def test_a_partly_logged_day_stays_planned(client, enrolled, db_session):
    day = schedule(client, enrolled)[0]

    log_sets(client, enrolled, day, required(day)[:1])

    prescription = db_session.get(WorkoutPrescription, day["id"])
    assert prescription.status == "planned"
    assert day["id"] in planned_ids(client, enrolled)


def test_a_day_is_completed_across_separate_records(client, enrolled, db_session):
    day = schedule(client, enrolled)[0]
    sets = required(day)

    # One record per exercise, like the exercise pages do.
    for exercise_id in {item["exercise_id"] for item in sets}:
        log_sets(
            client,
            enrolled,
            day,
            [item for item in sets if item["exercise_id"] == exercise_id],
        )

    assert db_session.get(WorkoutPrescription, day["id"]).status == "completed"


def test_a_fully_skipped_day_is_marked_skipped(client, enrolled, db_session):
    day = schedule(client, enrolled)[0]

    log_sets(client, enrolled, day, required(day), status="skipped")

    assert db_session.get(WorkoutPrescription, day["id"]).status == "skipped"


def test_finishing_the_last_day_completes_the_program(client, enrolled, db_session):
    days = schedule(client, enrolled)

    for day in days:
        log_sets(client, enrolled, day, required(day))

    instance = db_session.scalars(select(ProgramInstance)).one()
    assert instance.status == "completed"
    assert instance.completed_at is not None

    # The finished plan can still be opened.
    assert len(schedule(client, enrolled)) == 20


def test_unfinished_program_stays_active(client, enrolled, db_session):
    days = schedule(client, enrolled)

    for day in days[:19]:
        log_sets(client, enrolled, day, required(day))

    instance = db_session.scalars(select(ProgramInstance)).one()
    assert instance.status == "active"
    assert instance.completed_at is None
