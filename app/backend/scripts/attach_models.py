
# Registers Supabase-hosted exercise demonstration assets.
from sqlalchemy import select

import app.models
from app.db.session import SessionLocal
from app.models import Exercise
from app.models.media import ExerciseModel
from app.models.scans import ExerciseScan


BASE_URL = (
    "https://fapktwxbhoohkvbzmjgl.supabase.co"
    "/storage/v1/object/public/models/"
)

ENVIRONMENT_URL = (
    BASE_URL + "Scaniverse%202026-10-15%20121405.glb"
)

CREDIT = "Scan and demonstration by Ascenda Fitness team"


# Format:
# exercise_id: (name, animation, video, top_scan, bottom_scan)
MODELS = {
    431: (
        "Bodyweight Squat HD",
        "BoxSquat.glb",
        None,
        None,
        None,
    ),
    928: (
        "Plank",
        "Plank.glb",
        "Plank.mov",
        "Plank.spz",
        None,
    ),
    100001: (
        "Pull-Up",
        "Pullup.glb",
        "Pullup.MOV",
        None,
        None,
    ),
    100002: (
        "Incline Push-Up",
        "Incline_pushup.glb",
        "Inclined%20Pushup.MOV",
        "Inclined%20push%20up-1.spz",
        "Inclined%20push%20up-2.spz",
    ),
    100004: (
        "Banded Scapular Retraction",
        "Scapular_retraction.glb",
        None,
        None,
        "Scapular_retraction-2.spz",
    ),
    100005: (
        "Dumbbell Bench Press",
        "DBBenchpress.glb",
        "DBbenchpress.MOV",
        "DBBenchpress-1.spz",
        "DBbenchpress-2.spz",
    ),
    100006: (
        "Bulgarian Split Squat",
        "BulgarianSplitSquat.glb",
        "BulgarianSplitSquat.mp4",
        None,
        None,
    ),
    100007: (
        "Dumbbell Lateral Raise",
        "DBLateralRaise.glb",
        "DBLateralRaise.MOV",
        "DBLateralRaise-1.spz",
        "DBLateralRaise-2.spz",
    ),
    100009: (
        "Box Squat",
        "BoxSquat.glb",
        "BoxSquat.mp4",
        "BoxSquat-1.spz",
        "BoxSquat-2.spz",
    ),
}


def asset_url(filename: str | None) -> str | None:
    return BASE_URL + filename if filename else None


def main() -> None:
    with SessionLocal() as db:
        try:
            for exercise_id, assets in MODELS.items():
                name, animation, video, top, bottom = assets

                exercise = db.get(Exercise, exercise_id)

                if exercise is None:
                    raise RuntimeError(
                        f"Missing exercise: {name} ({exercise_id})"
                    )

                if exercise.name != name:
                    raise RuntimeError(
                        f"Exercise identity mismatch: {exercise_id}"
                        f" expected {name}, found {exercise.name}"
                    )

                # Register environment, animation and video.
                fields = {
                    "model_url": ENVIRONMENT_URL,
                    "animation_url": asset_url(animation),
                    "video_url": asset_url(video),
                    "animation_name": None,
                    "credit": CREDIT,
                }

                model = db.scalar(
                    select(ExerciseModel).where(
                        ExerciseModel.exercise_id == exercise_id
                    )
                )

                if model is None:
                    db.add(
                        ExerciseModel(
                            exercise_id=exercise_id,
                            **fields,
                        )
                    )
                else:
                    for key, value in fields.items():
                        setattr(model, key, value)

                # Register available posture scans.
                positions = (
                    (1, "Top position", top),
                    (2, "Bottom position", bottom),
                )

                for position, label, filename in positions:
                    scan = db.scalar(
                        select(ExerciseScan).where(
                            ExerciseScan.exercise_id == exercise_id,
                            ExerciseScan.position == position,
                        )
                    )
                    if exercise_id == 928:
                        label = "Static position"
                    else:
                        label = (
                            "Top position"
                            if position == 1
                            else "Bottom position"
                        )

                    if filename is None:
                        # Remove obsolete scan mappings.
                        if scan is not None:
                            db.delete(scan)
                        continue

                    scan_fields = {
                        "label": label,
                        "model_url": asset_url(filename),
                        "credit": CREDIT,
                    }

                    if scan is None:
                        db.add(
                            ExerciseScan(
                                exercise_id=exercise_id,
                                position=position,
                                **scan_fields,
                            )
                        )
                    else:
                        for key, value in scan_fields.items():
                            setattr(scan, key, value)

                print(f"Registered: {name} ({exercise_id})")

            db.commit()
            print("Exercise media registration complete.")

        except Exception:
            db.rollback()
            raise


if __name__ == "__main__":
    main()
