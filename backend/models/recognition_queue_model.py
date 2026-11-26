
from datetime import datetime, timezone
from uuid import uuid4
import math

from pymongo.errors import DuplicateKeyError

from config.database import db


# ==================================================
# COLLECTION
# ==================================================

review_collection = db["recognition_review_queue"]


# ==================================================
# DATABASE INDEXES
# ==================================================

# Every queue ID must be unique.

review_collection.create_index(
    [("queue_id", 1)],
    unique=True
)


# Useful for retrieving reviews by session and status.

review_collection.create_index(
    [
        ("session_id", 1),
        ("status", 1),
        ("created_at", -1)
    ],
    name="session_review_status"
)


# Only one pending review per student per session.
# Approved and rejected reviews are still allowed.

review_collection.create_index(
    [
        ("session_id", 1),
        ("student_id", 1)
    ],
    unique=True,
    partialFilterExpression={
        "status": "pending"
    },
    name="one_pending_review_per_student_session"
)


# ==================================================
# ADD RECOGNITION RESULT TO REVIEW QUEUE
# ==================================================

def add_review_item(
    session_id,
    student_id,
    student_name,
    similarity
):

    # Validate identifiers and name.

    if not isinstance(session_id, str) or not session_id.strip():
        return {
            "success": False,
            "error": "Valid session ID is required."
        }

    if not isinstance(student_id, str) or not student_id.strip():
        return {
            "success": False,
            "error": "Valid student ID is required."
        }

    if not isinstance(student_name, str) or not student_name.strip():
        return {
            "success": False,
            "error": "Valid student name is required."
        }

    # Validate similarity score.

    try:
        similarity = float(similarity)
    except (TypeError, ValueError):
        return {
            "success": False,
            "error": "Valid similarity score is required."
        }

    if not math.isfinite(similarity) or not 0 <= similarity <= 1:
        return {
            "success": False,
            "error": "Similarity must be between 0 and 1."
        }

    session_id = session_id.strip()
    student_id = student_id.strip()
    student_name = student_name.strip()

    record = {
        "queue_id": "REV-" + uuid4().hex[:12].upper(),
        "session_id": session_id,
        "student_id": student_id,
        "student_name": student_name,
        "similarity": similarity,
        "status": "pending",
        "created_at": datetime.now(timezone.utc),
        "reviewed_at": None,
        "reviewed_by": None
    }

    try:

        # Unique partial index prevents concurrent duplicates.

        review_collection.insert_one(record)

        return {
            "success": True,
            "message": "Recognition added to review queue.",
            "queue_id": record["queue_id"]
        }

    except DuplicateKeyError:

        # Another request may have already inserted
        # a pending review for this student and session.

        existing = review_collection.find_one({
            "session_id": session_id,
            "student_id": student_id,
            "status": "pending"
        })

        if existing:
            return {
                "success": True,
                "message": "Student is already awaiting review.",
                "queue_id": existing["queue_id"]
            }

        return {
            "success": False,
            "error": "Duplicate review entry detected."
        }


# ==================================================
# GET REVIEW QUEUE
# ==================================================

def get_review_queue(session_id=None, status="pending"):

    filters = {}

    if session_id:
        filters["session_id"] = session_id.strip()

    if status:
        filters["status"] = status

    return list(
        review_collection.find(
            filters,
            {"_id": 0}
        ).sort("created_at", -1)
    )


# ==================================================
# GET ONE REVIEW ITEM
# ==================================================

def get_review_item(queue_id):

    if not isinstance(queue_id, str) or not queue_id.strip():
        return None

    return review_collection.find_one(
        {
            "queue_id": queue_id.strip()
        },
        {
            "_id": 0
        }
    )


# ==================================================
# UPDATE REVIEW DECISION
# ==================================================

def review_item(
    queue_id,
    decision,
    reviewed_by="teacher"
):

    if not isinstance(queue_id, str) or not queue_id.strip():
        return {
            "success": False,
            "error": "Valid queue ID is required."
        }

    if decision not in ["approved", "rejected"]:
        return {
            "success": False,
            "error": "Decision must be approved or rejected."
        }

    if not isinstance(reviewed_by, str) or not reviewed_by.strip():
        return {
            "success": False,
            "error": "Valid reviewer information is required."
        }

    result = review_collection.update_one(
        {
            "queue_id": queue_id.strip(),
            "status": "pending"
        },
        {
            "$set": {
                "status": decision,
                "reviewed_at": datetime.now(timezone.utc),
                "reviewed_by": reviewed_by.strip()
            }
        }
    )

    if result.modified_count == 0:

        return {
            "success": False,
            "error": "Review item not found or already reviewed."
        }

    return {
        "success": True,
        "message": f"Recognition {decision} successfully."
    }
