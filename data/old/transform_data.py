import json
from collections import defaultdict

with open("old_data.json") as f:
    data = json.load(f)

# --- equipments.json ---
equipments = [e["name"] for e in data["equipment"]]

# --- exercises.json ---
equip_id_to_name = {e["id"]: e["name"] for e in data["equipment"]}

exercises = []
for ex in data["exercises"]:
    exercises.append(
        {
            "name": ex["name"],
            "type": ex["exercise_type"],
            "muscles": [],
            "equipments": [
                equip_id_to_name[eid]
                for eid in ex["equipment"]
                if eid in equip_id_to_name
            ],
        }
    )

# --- workouts.json ---
exercise_id_to_info = {ex["id"]: ex for ex in data["exercises"]}

# Group one_exercices by workout_id, preserving position order
workout_exercise_links = defaultdict(list)
for link in data["one_exercices"]:
    workout_exercise_links[link["workout_id"]].append(link)
for links in workout_exercise_links.values():
    links.sort(key=lambda x: x["position"])

# Group strength logs by (workout_id, exercise_id), ordered by series_number
strength_logs = defaultdict(list)
for log in data["strength_series_logs"]:
    strength_logs[(log["workout_id"], log["exercise_id"])].append(log)
for v in strength_logs.values():
    v.sort(key=lambda x: x["series_number"])

# Group cardio logs by (workout_id, exercise_id), ordered by series_number
cardio_logs = defaultdict(list)
for log in data["cardio_series_logs"]:
    cardio_logs[(log["workout_id"], log["exercise_id"])].append(log)
for v in cardio_logs.values():
    v.sort(key=lambda x: x["series_number"])

workouts = []
for workout in data["workouts"]:
    wid = workout["id"]

    # Collect exercise IDs from one_exercices (with position), then supplement
    # from logs for any exercises missing from the one_exercices table.
    seen_eids = set()
    ordered_eids = []
    for link in workout_exercise_links.get(wid, []):
        eid = link["exercise_id"]
        seen_eids.add(eid)
        ordered_eids.append(eid)

    # Add exercises that appear only in logs (one_exercices table is incomplete)
    log_eids = [
        eid
        for (wid2, eid) in sorted(strength_logs)
        if wid2 == wid and eid not in seen_eids
    ]
    log_eids += [
        eid
        for (wid2, eid) in sorted(cardio_logs)
        if wid2 == wid and eid not in seen_eids
    ]
    for eid in log_eids:
        if eid not in seen_eids:
            seen_eids.add(eid)
            ordered_eids.append(eid)

    exercises_out = []
    for eid in ordered_eids:
        ex_info = exercise_id_to_info.get(eid)
        if not ex_info:
            # Fall back to log's exercise_name if not in exercises table
            log_entry = (
                strength_logs.get((wid, eid)) or cardio_logs.get((wid, eid)) or [None]
            )[0]
            if not log_entry:
                continue
            ex_name = log_entry.get("exercise_name", f"unknown_{eid}")
            ex_type = "cardio" if (wid, eid) in cardio_logs else "strength"
        else:
            ex_type = ex_info["exercise_type"]
            ex_name = ex_info["name"]

        if ex_type == "strength":
            sets = [
                {"reps": log["reps"], "weight_kg": log["weight"]}
                for log in strength_logs.get((wid, eid), [])
            ]
            exercises_out.append(
                {
                    "type": "strength",
                    "exercise_name": ex_name,
                    "sets": sets,
                }
            )
        else:
            logs = cardio_logs.get((wid, eid), [])
            total_duration = sum(l["duration_seconds"] for l in logs)
            distance = next(
                (
                    l["distance_m"]
                    for l in reversed(logs)
                    if l["distance_m"] is not None
                ),
                None,
            )
            exercises_out.append(
                {
                    "type": "cardio",
                    "exercise_name": ex_name,
                    "intervals": len(logs) if logs else 1,
                    "duration_s": total_duration,
                    "distance_m": distance,
                }
            )

    duration_minutes = workout["duration"] if workout["duration"] else 0

    workouts.append(
        {
            "date": workout["date"],
            "duration_minutes": duration_minutes,
            "exercises": exercises_out,
        }
    )

# Sort workouts by date
workouts.sort(key=lambda w: w["date"])

with open("data/equipments.json", "w") as f:
    json.dump(equipments, f, indent=2, ensure_ascii=False)

with open("data/exercises.json", "w") as f:
    json.dump(exercises, f, indent=2, ensure_ascii=False)

with open("data/workouts.json", "w") as f:
    json.dump(workouts, f, indent=2, ensure_ascii=False)

print(f"equipments.json: {len(equipments)} items")
print(f"exercises.json:  {len(exercises)} items")
print(f"workouts.json:   {len(workouts)} items")
