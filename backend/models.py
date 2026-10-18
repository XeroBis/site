from types import SimpleNamespace

from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Table,
    Text,
)
from sqlalchemy.orm import relationship

from database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, nullable=False, index=True)
    pseudo = Column(String, nullable=True)
    language = Column(String, nullable=True)
    is_admin = Column(Boolean, nullable=False, default=False)
    workouts = relationship(
        "Workout", back_populates="user", cascade="all, delete-orphan"
    )
    projects = relationship(
        "Project", back_populates="user", cascade="all, delete-orphan"
    )
    templates = relationship(
        "WorkoutTemplate", back_populates="user", cascade="all, delete-orphan"
    )
    saved_circuits = relationship(
        "SavedCircuit", back_populates="user", cascade="all, delete-orphan"
    )


class Muscle(Base):
    __tablename__ = "muscles"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, nullable=False)


class ExerciseMuscle(Base):
    __tablename__ = "exercise_muscles"

    exercise_id = Column(Integer, ForeignKey("exercises.id"), primary_key=True)
    muscle_id = Column(Integer, ForeignKey("muscles.id"), primary_key=True)
    intensity = Column(Integer, nullable=False, default=1)

    exercise = relationship("Exercise", back_populates="exercise_muscles")
    muscle = relationship("Muscle")


exercise_equipments = Table(
    "exercise_equipments",
    Base.metadata,
    Column("exercise_id", Integer, ForeignKey("exercises.id"), primary_key=True),
    Column("equipment_id", Integer, ForeignKey("equipments.id"), primary_key=True),
)


class Equipment(Base):
    __tablename__ = "equipments"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, nullable=False)
    exercises = relationship(
        "Exercise", secondary=exercise_equipments, back_populates="equipments"
    )


class Exercise(Base):
    __tablename__ = "exercises"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, nullable=False)
    type = Column(String, nullable=False)  # 'strength' or 'cardio'
    exercise_muscles = relationship(
        "ExerciseMuscle", back_populates="exercise", cascade="all, delete-orphan"
    )
    workout_exercises = relationship("WorkoutExercise", back_populates="exercise")
    equipments = relationship(
        "Equipment", secondary=exercise_equipments, back_populates="exercises"
    )

    @property
    def muscles(self):
        """Pydantic-compatible view of muscles with intensity."""
        return [
            SimpleNamespace(
                id=em.muscle.id, name=em.muscle.name, intensity=em.intensity
            )
            for em in self.exercise_muscles
        ]


class Workout(Base):
    __tablename__ = "workouts"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    date = Column(Date, nullable=True)
    duration_minutes = Column(Integer, nullable=True)
    status = Column(
        String, nullable=True
    )  # 'in_progress' | 'completed' | None (legacy)
    started_at = Column(DateTime, nullable=True)
    ended_at = Column(DateTime, nullable=True)
    user = relationship("User", back_populates="workouts")
    exercises = relationship(
        "WorkoutExercise",
        back_populates="workout",
        cascade="all, delete-orphan",
        order_by="WorkoutExercise.position",
    )
    circuits = relationship(
        "WorkoutCircuit",
        back_populates="workout",
        cascade="all, delete-orphan",
        order_by="WorkoutCircuit.position",
    )


class WorkoutCircuit(Base):
    __tablename__ = "workout_circuits"

    id = Column(Integer, primary_key=True, index=True)
    workout_id = Column(Integer, ForeignKey("workouts.id"), nullable=False)
    name = Column(String, nullable=True)
    duration_minutes = Column(Integer, nullable=True)
    rounds = Column(Integer, nullable=True)
    position = Column(Integer, nullable=False)

    workout = relationship("Workout", back_populates="circuits")
    exercises = relationship(
        "WorkoutExercise",
        back_populates="circuit",
        cascade="all, delete-orphan",
        order_by="WorkoutExercise.position",
    )


class WorkoutExercise(Base):
    __tablename__ = "workout_exercises"

    id = Column(Integer, primary_key=True, index=True)
    workout_id = Column(Integer, ForeignKey("workouts.id"), nullable=False)
    exercise_id = Column(Integer, ForeignKey("exercises.id"), nullable=False)
    circuit_id = Column(
        Integer, ForeignKey("workout_circuits.id", ondelete="CASCADE"), nullable=True
    )
    position = Column(Integer, nullable=False, default=0)

    workout = relationship("Workout", back_populates="exercises")
    circuit = relationship("WorkoutCircuit", back_populates="exercises")
    exercise = relationship("Exercise", back_populates="workout_exercises")
    sets = relationship(
        "WorkoutExerciseSet",
        back_populates="workout_exercise",
        cascade="all, delete-orphan",
        order_by="WorkoutExerciseSet.id",
    )


class WorkoutExerciseSet(Base):
    __tablename__ = "workout_exercise_sets"

    id = Column(Integer, primary_key=True, index=True)
    workout_exercise_id = Column(
        Integer, ForeignKey("workout_exercises.id"), nullable=False
    )
    reps = Column(Integer, nullable=True)
    weight_kg = Column(Float, nullable=True)
    duration_s = Column(Integer, nullable=True)
    distance_m = Column(Float, nullable=True)
    speed_kmh = Column(Float, nullable=True)
    difficulty = Column(Float, nullable=True)

    workout_exercise = relationship("WorkoutExercise", back_populates="sets")


class WorkoutTemplate(Base):
    __tablename__ = "workout_templates"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    name = Column(String, nullable=False)
    user = relationship("User", back_populates="templates")
    exercises = relationship(
        "WorkoutTemplateExercise",
        back_populates="template",
        cascade="all, delete-orphan",
        order_by="WorkoutTemplateExercise.position",
    )
    circuits = relationship(
        "WorkoutTemplateCircuit",
        back_populates="template",
        cascade="all, delete-orphan",
        order_by="WorkoutTemplateCircuit.position",
    )


class WorkoutTemplateCircuit(Base):
    __tablename__ = "workout_template_circuits"

    id = Column(Integer, primary_key=True, index=True)
    template_id = Column(Integer, ForeignKey("workout_templates.id"), nullable=False)
    name = Column(String, nullable=True)
    duration_minutes = Column(Integer, nullable=True)
    rounds = Column(Integer, nullable=True)
    position = Column(Integer, nullable=False)

    template = relationship("WorkoutTemplate", back_populates="circuits")
    exercises = relationship(
        "WorkoutTemplateExercise",
        back_populates="circuit",
        cascade="all, delete-orphan",
        order_by="WorkoutTemplateExercise.position",
    )


class WorkoutTemplateExercise(Base):
    __tablename__ = "workout_template_exercises"

    id = Column(Integer, primary_key=True, index=True)
    template_id = Column(Integer, ForeignKey("workout_templates.id"), nullable=False)
    exercise_id = Column(Integer, ForeignKey("exercises.id"), nullable=False)
    circuit_id = Column(
        Integer,
        ForeignKey("workout_template_circuits.id", ondelete="CASCADE"),
        nullable=True,
    )
    position = Column(Integer, nullable=False, default=0)

    template = relationship("WorkoutTemplate", back_populates="exercises")
    circuit = relationship("WorkoutTemplateCircuit", back_populates="exercises")
    exercise = relationship("Exercise")
    sets = relationship(
        "WorkoutTemplateExerciseSet",
        back_populates="template_exercise",
        cascade="all, delete-orphan",
        order_by="WorkoutTemplateExerciseSet.id",
    )


class WorkoutTemplateExerciseSet(Base):
    __tablename__ = "workout_template_exercise_sets"

    id = Column(Integer, primary_key=True, index=True)
    template_exercise_id = Column(
        Integer, ForeignKey("workout_template_exercises.id"), nullable=False
    )
    reps = Column(Integer, nullable=True)
    weight_kg = Column(Float, nullable=True)
    duration_s = Column(Integer, nullable=True)
    distance_m = Column(Float, nullable=True)
    speed_kmh = Column(Float, nullable=True)
    difficulty = Column(Float, nullable=True)

    template_exercise = relationship("WorkoutTemplateExercise", back_populates="sets")


class SavedCircuit(Base):
    __tablename__ = "saved_circuits"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    name = Column(String, nullable=False)
    duration_minutes = Column(Integer, nullable=True)
    rounds = Column(Integer, nullable=True)

    user = relationship("User", back_populates="saved_circuits")
    exercises = relationship(
        "SavedCircuitExercise",
        back_populates="circuit",
        cascade="all, delete-orphan",
        order_by="SavedCircuitExercise.position",
    )


class SavedCircuitExercise(Base):
    __tablename__ = "saved_circuit_exercises"

    id = Column(Integer, primary_key=True, index=True)
    circuit_id = Column(Integer, ForeignKey("saved_circuits.id"), nullable=False)
    exercise_id = Column(Integer, ForeignKey("exercises.id"), nullable=False)
    position = Column(Integer, nullable=False, default=0)

    circuit = relationship("SavedCircuit", back_populates="exercises")
    exercise = relationship("Exercise")
    sets = relationship(
        "SavedCircuitExerciseSet",
        back_populates="circuit_exercise",
        cascade="all, delete-orphan",
        order_by="SavedCircuitExerciseSet.id",
    )


class SavedCircuitExerciseSet(Base):
    __tablename__ = "saved_circuit_exercise_sets"

    id = Column(Integer, primary_key=True, index=True)
    circuit_exercise_id = Column(
        Integer, ForeignKey("saved_circuit_exercises.id"), nullable=False
    )
    reps = Column(Integer, nullable=True)
    weight_kg = Column(Float, nullable=True)
    duration_s = Column(Integer, nullable=True)
    distance_m = Column(Float, nullable=True)
    speed_kmh = Column(Float, nullable=True)
    difficulty = Column(Float, nullable=True)

    circuit_exercise = relationship("SavedCircuitExercise", back_populates="sets")


project_tags = Table(
    "project_tags",
    Base.metadata,
    Column("project_id", Integer, ForeignKey("projects.id"), primary_key=True),
    Column("tag_id", Integer, ForeignKey("tags.id"), primary_key=True),
)


class Tag(Base):
    __tablename__ = "tags"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, nullable=False)
    projects = relationship("Project", secondary=project_tags, back_populates="tags")


class Project(Base):
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    name = Column(String, nullable=False)
    description = Column(Text, nullable=True)
    github_link = Column(String, nullable=True)
    user = relationship("User", back_populates="projects")
    tags = relationship("Tag", secondary=project_tags, back_populates="projects")
