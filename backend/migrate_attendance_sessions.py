
from datetime import datetime, timezone

from config.database import db


# ==================================================
# ATTENDANCE SESSION MIGRATION
# ==================================================

attendance = db["attendance"]
sessions = db["attendance_sessions"]

BACKUP_NAME = "attendance_backup_20261125"

backup = db[BACKUP_NAME]

# Safety checks
if BACKUP_NAME not in db.list_collection_names():
    raise RuntimeError("Attendance backup not found. Migration stopped.")

backup_count = backup.count_documents({})
current_count = attendance.count_documents({})

if backup_count != current_count:
    raise RuntimeError(
        f"Record count mismatch. Backup={backup_count}, "
        f"Current={current_count}. Migration stopped."
    )

print("Backup verified:", backup_count, "records")


# ==================================================
# CREATE SESSION INDEX
# ==================================================

sessions.create_index(
    [("session_id", 1)],
    unique=True
)


# ==================================================
# GROUP EXISTING ATTENDANCE RECORDS
# ==================================================

groups = attendance.aggregate([
    {
        "$group": {
            "_id": {
                "class_name": "$class_name",
                "attendance_date": "$attendance_date"
            },
            "record_count": {"$sum": 1}
        }
    }
])

group_list = list(groups)

print("Legacy sessions identified:", len(group_list))


# ==================================================
# CREATE LEGACY SESSIONS
# ==================================================

for group in group_list:

    class_name = group["_id"]["class_name"]
    session_date = group["_id"]["attendance_date"]

    session_id = (
        f"LEGACY-{class_name}-{session_date}"
    )

    sessions.update_one(
        {"session_id": session_id},
        {
            "$setOnInsert": {
                "session_id": session_id,
                "class_name": class_name,
                "session_date": session_date,
                "status": "completed",
                "session_type": "legacy",
                "created_at": datetime.now(timezone.utc)
            }
        },
        upsert=True
    )

    # Attach old attendance records to this session

    result = attendance.update_many(
        {
            "class_name": class_name,
            "attendance_date": session_date,
            "session_id": {"$exists": False}
        },
        {
            "$set": {
                "session_id": session_id
            }
        }
    )

    print(
        session_id,
        "| Updated records:",
        result.modified_count
    )


# ==================================================
# VERIFY MIGRATED RECORDS
# ==================================================

total_records = attendance.count_documents({})

missing_sessions = attendance.count_documents({
    "$or": [
        {"session_id": {"$exists": False}},
        {"session_id": None},
        {"session_id": ""}
    ]
})

if total_records != backup_count:
    raise RuntimeError("Record count changed. Old index retained.")

if missing_sessions != 0:
    raise RuntimeError(
        "Some attendance records lack session IDs. "
        "Old index retained."
    )


# ==================================================
# CREATE NEW UNIQUE INDEX
# ==================================================

attendance.create_index(
    [
        ("session_id", 1),
        ("student_id", 1)
    ],
    unique=True,
    name="session_student_unique"
)


# ==================================================
# REMOVE OLD UNIQUE INDEX
# ==================================================

old_index = "student_id_1_class_name_1_attendance_date_1"

index_info = attendance.index_information()

if old_index in index_info:

    attendance.drop_index(old_index)

    print("Old attendance index removed.")


# ==================================================
# FINAL VERIFICATION
# ==================================================

print("\nMIGRATION SUCCESSFUL")

print(
    "Attendance records:",
    attendance.count_documents({})
)

print(
    "Legacy sessions:",
    sessions.count_documents({})
)

print(
    "New attendance index:",
    attendance.index_information()
)
