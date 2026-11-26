from config.database import db

sessions = db["attendance_sessions"]

print("\n========== ATTENDANCE SESSIONS ==========\n")

for session in sessions.find({}, {"_id": 0}).sort("created_at", 1):
    print({
        "session_id": session.get("session_id"),
        "session_name": session.get("session_name"),
        "class_name": session.get("class_name"),
        "session_date": session.get("session_date"),
        "session_type": session.get("session_type"),
        "status": session.get("status")
    })

print("\n========== SESSION TYPE COUNTS ==========\n")

pipeline = [
    {
        "$group": {
            "_id": "$session_type",
            "count": {"$sum": 1}
        }
    }
]

for item in sessions.aggregate(pipeline):
    print(item)