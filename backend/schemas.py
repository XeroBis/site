from __future__ import annotations

import re
from datetime import date as date_type
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, field_validator, model_validator


class UserOut(BaseModel):
    id: int
    pseudo: str | None
    language: str | None
    is_admin: bool
    model_config = {"from_attributes": True}


class MuscleWithIntensity(BaseModel):
    name: str = Field(max_length=100)
    intensity: int = Field(ge=1, le=3)


class MuscleOut(BaseModel):
    id: int
    name: str
    intensity: int
    model_config = {"from_attributes": True}


class EquipmentOut(BaseModel):
    id: int
    name: str
    model_config = {"from_attributes": True}


class EquipmentCreate(BaseModel):
    name: str = Field(max_length=100)


class ExerciseCreate(BaseModel):
    name: str = Field(max_length=100)
    type: Literal["strength", "cardio"]
    muscles: list[MuscleWithIntensity] = Field(max_length=30)
    equipments: list[Annotated[str, Field(max_length=100)]] = Field(
        default=[], max_length=20
    )


class ExerciseOut(BaseModel):
    id: int
    name: str
    type: Literal["strength", "cardio"]
    muscles: list[MuscleOut]
    equipments: list[EquipmentOut]
    model_config = {"from_attributes": True}


class ExerciseImportResult(BaseModel):
    created: int
    updated: int
    ignored: list[str] = []


class EquipmentImportResult(BaseModel):
    created: int
    skipped: int
    ignored: list[str] = []


# --- Sets (unified: reps and/or duration and/or distance, weight/speed/difficulty as modifiers) ---


class SetCreate(BaseModel):
    reps: int | None = Field(default=None, ge=1, le=10000)
    weight_kg: float | None = Field(default=None, ge=-1500, le=1500)
    duration_s: int | None = Field(default=None, ge=1, le=86400)
    distance_m: float | None = Field(default=None, ge=0, le=100000)
    speed_kmh: float | None = Field(default=None, ge=0, le=500)
    difficulty: float | None = Field(default=None, ge=0, le=100)


class SetOut(BaseModel):
    id: int
    reps: int | None = None
    weight_kg: float | None = None
    duration_s: int | None = None
    distance_m: float | None = None
    speed_kmh: float | None = None
    difficulty: float | None = None
    model_config = {"from_attributes": True}


# --- Workout export/import ---


class WorkoutExportExercise(BaseModel):
    type: Literal["exercise"] = "exercise"
    exercise_name: str
    sets: list[SetCreate]


class WorkoutExportCircuit(BaseModel):
    type: Literal["circuit"]
    name: str | None = Field(default=None, max_length=100)
    duration_minutes: int | None = Field(default=None, ge=1, le=1440)
    rounds: int | None = Field(default=None, ge=1, le=1000)
    exercises: list[WorkoutExportExercise]


class _LegacyStrengthExport(BaseModel):
    """Pre-unified-model export format, kept so old export files still import."""

    type: Literal["strength"]
    exercise_name: str
    sets: list[SetCreate]


class _LegacyCardioExport(BaseModel):
    """Pre-unified-model export format, kept so old export files still import."""

    type: Literal["cardio"]
    exercise_name: str
    sets: list[SetCreate] = Field(default_factory=list)
    # even older-format fields
    intervals: int | None = Field(default=None, exclude=True)
    duration_s: int | None = Field(default=None, exclude=True)
    distance_m: float | None = Field(default=None, exclude=True)

    @model_validator(mode="after")
    def _normalise_old_format(self) -> _LegacyCardioExport:
        if not self.sets:
            count = max(self.intervals or 1, 1)
            self.sets = [
                SetCreate(duration_s=self.duration_s, distance_m=self.distance_m)
                for _ in range(count)
            ]
        return self


WorkoutExportEntry = Annotated[
    WorkoutExportExercise
    | WorkoutExportCircuit
    | _LegacyStrengthExport
    | _LegacyCardioExport,
    Field(discriminator="type"),
]


class WorkoutExport(BaseModel):
    date: date_type
    duration_minutes: int
    exercises: list[WorkoutExportEntry]


class WorkoutImportResult(BaseModel):
    created: int
    skipped: int
    ignored: list[str] = []


# --- Multi-user workout export ---


class WorkoutUserExport(BaseModel):
    user_email: str
    workouts: list[WorkoutExport]


# --- Template export/import ---


class TemplateExport(BaseModel):
    name: str
    exercises: list[WorkoutExportEntry]


class TemplateImportResult(BaseModel):
    created: int
    skipped: int
    ignored: list[str] = []


class TemplateUserExport(BaseModel):
    user_email: str
    templates: list[TemplateExport]


# --- Workout exercise input ---


class WorkoutExerciseCreate(BaseModel):
    type: Literal["exercise"]
    exercise_id: int
    sets: list[SetCreate] = Field(min_length=1, max_length=100)


class CircuitCreate(BaseModel):
    type: Literal["circuit"]
    name: str | None = Field(default=None, max_length=100)
    duration_minutes: int | None = Field(default=None, ge=1, le=1440)
    rounds: int | None = Field(default=None, ge=1, le=1000)
    exercises: list[WorkoutExerciseCreate] = Field(min_length=1, max_length=50)


WorkoutEntryCreate = Annotated[
    WorkoutExerciseCreate | CircuitCreate,
    Field(discriminator="type"),
]


# --- Workout exercise output ---


class WorkoutExerciseOut(BaseModel):
    id: int
    type: Literal["exercise"] = "exercise"
    exercise_id: int
    exercise: ExerciseOut
    sets: list[SetOut]
    model_config = {"from_attributes": True}


class CircuitOut(BaseModel):
    id: int
    type: Literal["circuit"] = "circuit"
    name: str | None = None
    duration_minutes: int | None = None
    rounds: int | None = None
    exercises: list[WorkoutExerciseOut]
    model_config = {"from_attributes": True}


WorkoutEntryOut = Annotated[
    WorkoutExerciseOut | CircuitOut,
    Field(discriminator="type"),
]


# --- Workout ---


class WorkoutCreate(BaseModel):
    date: date_type
    duration_minutes: int = Field(ge=1)
    exercises: list[WorkoutEntryCreate] = Field(min_length=1, max_length=100)


class WorkoutOut(BaseModel):
    id: int
    user_id: int
    date: date_type | None = None
    duration_minutes: int | None = None
    started_at: datetime | None = None
    ended_at: datetime | None = None
    status: str | None = None
    exercises: list[WorkoutEntryOut]
    model_config = {"from_attributes": True}


# --- Live session ---


class SessionStartPayload(BaseModel):
    template_id: int | None = None


class SessionAddExercise(BaseModel):
    exercise_id: int
    circuit_id: int | None = None


class SessionAddCircuit(BaseModel):
    name: str | None = Field(default=None, max_length=100)
    duration_minutes: int | None = Field(default=None, ge=1, le=1440)
    rounds: int | None = Field(default=None, ge=1, le=1000)
    exercise_ids: list[int] = Field(default_factory=list, max_length=50)


class SessionFinishPayload(BaseModel):
    checked_set_ids: list[int] = []


# --- Workout Template ---


class WorkoutTemplateCreate(BaseModel):
    name: str = Field(max_length=100)
    exercises: list[WorkoutEntryCreate] = Field(min_length=1, max_length=100)


class WorkoutTemplateOut(BaseModel):
    id: int
    user_id: int
    name: str
    exercises: list[WorkoutEntryOut]
    model_config = {"from_attributes": True}


# --- Project ---


class TagOut(BaseModel):
    id: int
    name: str
    model_config = {"from_attributes": True}


class ProjectCreate(BaseModel):
    name: str = Field(max_length=100)
    description: str | None = Field(default=None, max_length=1000)
    github_link: str | None = None
    tags: list[Annotated[str, Field(max_length=100)]] = Field(default=[], max_length=20)

    @field_validator("github_link")
    @classmethod
    def validate_github_link(cls, v: str | None) -> str | None:
        if v is None or v == "":
            return None
        if not re.match(r"^https://github\.com/[^\s<>\"']+$", v):
            raise ValueError("github_link must be a valid https://github.com/ URL")
        return v


class ProjectOut(BaseModel):
    id: int
    name: str
    description: str | None = None
    github_link: str | None = None
    tags: list[TagOut]
    model_config = {"from_attributes": True}
