"""Link hosted 3D demonstrations and their two static scans to recorded exercises."""

import argparse
from pathlib import Path
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, HttpUrl, TypeAdapter
from sqlalchemy import select
from sqlalchemy.orm import Session

import app.models
from app.models import Exercise
from app.models.media import ExerciseModel
from app.models.scans import ExerciseScan
from app.services.program_definitions import (
    RECORDED_BODYWEIGHT,
    RECORDED_LOADED,
    required_exercise_slugs,
)
from app.services.program_targets import CATALOG_EXERCISE_IDS


def validate_url(url: HttpUrl) -> HttpUrl:
    if url.scheme != "https" or url.username or url.password or len(str(url)) > 500:
        raise ValueError("Use an HTTPS asset URL of at most 500 characters without credentials.")
    if "/storage/v1/object/sign/" in url.path:
        raise ValueError("Supabase signed URLs expire. Supply a durable viewer URL.")
    return url


AssetUrl = Annotated[HttpUrl, AfterValidator(validate_url)]


class ScanLink(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    url: AssetUrl
    label: str = Field(min_length=1, max_length=120)


class DemoLinks(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    room_url: AssetUrl
    animation_url: AssetUrl
    animation_name: str | None = Field(default=None, min_length=1, max_length=100)
    scans: tuple[ScanLink, ScanLink]


def load_manifest(path: Path) -> dict[str, DemoLinks]:
    data = TypeAdapter(dict[str, DemoLinks]).validate_json(path.read_text(encoding="utf-8"))
    recorded_slugs = required_exercise_slugs(RECORDED_BODYWEIGHT) | required_exercise_slugs(
        RECORDED_LOADED
    )
    if not data:
        raise ValueError("Add at least one exercise to the manifest.")
    unknown = data.keys() - recorded_slugs
    if unknown:
        raise ValueError("Unknown recorded exercise slugs: " + ", ".join(sorted(unknown)))
    return data


def attach_demos(db: Session, manifest: dict[str, DemoLinks]) -> None:
    exercise_ids = {slug: CATALOG_EXERCISE_IDS[slug] for slug in manifest}
    found = set(db.scalars(select(Exercise.id).where(Exercise.id.in_(exercise_ids.values()))))
    missing = [slug for slug, exercise_id in exercise_ids.items() if exercise_id not in found]
    if missing:
        raise ValueError("Missing recorded exercises. Apply migration 07 first: " + ", ".join(missing))

    for slug, demo in manifest.items():
        exercise_id = exercise_ids[slug]
        model = db.scalar(select(ExerciseModel).where(ExerciseModel.exercise_id == exercise_id))
        if model is None:
            model = ExerciseModel(exercise_id=exercise_id)
            db.add(model)
        model.model_url = str(demo.room_url)
        model.animation_url = str(demo.animation_url)
        model.animation_name = demo.animation_name

        scans = {
            scan.position: scan
            for scan in db.scalars(
                select(ExerciseScan).where(
                    ExerciseScan.exercise_id == exercise_id, ExerciseScan.position.in_((1, 2))
                )
            )
        }
        for position, link in enumerate(demo.scans, start=1):
            scan = scans.get(position)
            if scan is None:
                scan = ExerciseScan(exercise_id=exercise_id, position=position)
                db.add(scan)
            scan.model_url = str(link.url)
            scan.label = link.label


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path, help="JSON file mapping recorded exercise slugs to assets")
    parser.add_argument("--check", action="store_true", help="Validate the manifest without writing")
    args = parser.parse_args()

    try:
        manifest = load_manifest(args.manifest)
        if args.check:
            print(f"Validated links for {len(manifest)} recorded exercises.")
            return
        from app.db.session import SessionLocal

        with SessionLocal.begin() as db:
            attach_demos(db, manifest)
    except (OSError, ValueError) as exc:
        parser.exit(2, f"{exc}\n")

    print(f"Linked {len(manifest)} recorded exercises.")


if __name__ == "__main__":
    main()
