import json
import random

# Time constants (in minutes)
WARMUP = 7
COOLDOWN = 5
SECONDS_PER_REP = 5
REST_BETWEEN_SETS = 2.0
REST_BETWEEN_EXERCISES = 2.5
CARDIO_BASE = 15
SECONDS_PER_INTERVAL = 60

MIN_DURATION = 60
MAX_DURATION = 120


def estimate_duration(exercises: list) -> float:
    total = WARMUP + COOLDOWN

    for ex in exercises:
        if ex.get("type") == "strength":
            sets = ex.get("sets", [])
            total_reps = sum(s.get("reps", 0) for s in sets)
            n_sets = len(sets)
            exercise_time = (total_reps * SECONDS_PER_REP) / 60
            rest_time = max(0, n_sets - 1) * REST_BETWEEN_SETS
            total += exercise_time + rest_time
        elif ex.get("type") == "cardio":
            duration_s = ex.get("duration_s") or 0
            intervals = ex.get("intervals") or 1
            if duration_s > 0:
                total += duration_s / 60
            else:
                total += intervals * (CARDIO_BASE / max(1, intervals))
        total += REST_BETWEEN_EXERCISES

    return total


def pick_duration(exercises: list) -> int:
    estimated = estimate_duration(exercises)
    # small jitter (±5%) to avoid identical durations for similar workouts
    jitter = estimated * random.uniform(-0.05, 0.05)
    result = estimated + jitter
    return round(max(MIN_DURATION, min(MAX_DURATION, result)))


def main():
    path = "workouts.json"
    with open(path) as f:
        data = json.load(f)

    changed = 0
    for user_entry in data:
        for workout in user_entry.get("workouts", []):
            if workout.get("duration_minutes") == 0:
                workout["duration_minutes"] = pick_duration(
                    workout.get("exercises", [])
                )
                changed += 1

    with open(path, "w") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)

    print(f"Updated {changed} workouts.")


if __name__ == "__main__":
    main()
