
from datetime import date, datetime, timezone
from uuid import uuid4

from pymongo.errors import DuplicateKeyError

from config.database import db, client
from models.recognition_queue_model import review_collection
from models.student_model import students_collection



# ==================================================
# COLLECTIONS
# ==================================================

attendance_collection = db["attendance"]
session_collection = db["attendance_sessions"]
attendance_audit_collection = db["attendance_audit_logs"]


# ==================================================
# DATABASE INDEXES
# ==================================================

# One attendance record per student per session.

attendance_collection.create_index(
    [
        ("session_id", 1),
        ("student_id", 1)
    ],
    unique=True,
    name="session_student_unique"
)

# Session ID must be unique.

session_collection.create_index(
    [("session_id", 1)],
    unique=True
)

# Useful for retrieving sessions by class and date.

session_collection.create_index(
    [
        ("class_name", 1),
        ("session_date", -1)
    ],
    name="class_session_date"
)

attendance_audit_collection.create_index(
    [
        ("session_id", 1),
        ("student_id", 1),
        ("changed_at", -1)
    ],
    name="attendance_audit_history"
)


# ==================================================
# CREATE ATTENDANCE SESSION
# ==================================================

def create_session(
    class_name,
    session_date,
    session_name=None,
    session_type="classroom"
):
    if not isinstance(class_name, str) or not class_name.strip():
        return {
            "success": False,
            "error": "Valid class name is required."
        }

    if not isinstance(session_date, str):
        return {
            "success": False,
            "error": "Valid session date is required."
        }

    class_name = class_name.strip()
    session_date = session_date.strip()

    try:
        date.fromisoformat(session_date)
    except ValueError:
        return {
            "success": False,
            "error": "Date must use YYYY-MM-DD format."
        }

    if session_name is not None:
        if not isinstance(session_name, str):
            return {
                "success": False,
                "error": "Session name must be text."
            }

        session_name = session_name.strip()

    if session_type not in ["classroom", "test"]:
        return {
            "success": False,
            "error": "Session type must be classroom or test."
        }

    session_id = "SES-" + uuid4().hex[:12].upper()

    record = {
        "session_id": session_id,
        "class_name": class_name,
        "session_date": session_date,
        "session_name": session_name or "Attendance Session",
        "session_type": session_type,
        "status": "active",
        "created_at": datetime.now(timezone.utc),
        "closed_at": None
    }

    try:
        session_collection.insert_one(record)
        record.pop("_id", None)

        return {
            "success": True,
            "session": record
        }

    except DuplicateKeyError:
        return {
            "success": False,
            "error": "Session ID already exists."
        }


# ==================================================
# GET SESSION
# ==================================================

def get_session(session_id):

    if not isinstance(session_id, str) or not session_id.strip():
        return None

    return session_collection.find_one(
        {"session_id": session_id.strip()},
        {"_id": 0}
    )


# ==================================================
# GET ALL SESSIONS
# ==================================================

def get_all_sessions(filters=None):

    filters = filters or {}

    return list(
        session_collection.find(
            filters,
            {"_id": 0}
        ).sort("created_at", -1)
    )



# ==================================================
# CLOSE ATTENDANCE SESSION
# ==================================================

def close_session(session_id):

    if not isinstance(session_id, str) or not session_id.strip():
        return {
            "success": False,
            "error": "Valid session ID is required."
        }

    result = session_collection.update_one(
        {
            "session_id": session_id.strip(),
            "status": "active"
        },
        {
            "$set": {
                "status": "completed",
                "closed_at": datetime.now(timezone.utc)
            },
            "$inc": {
                "attendance_revision": 1
            }
        }
    )

    if result.modified_count == 0:

        session = get_session(session_id)

        if not session:
            return {
                "success": False,
                "error": "Session not found."
            }

        return {
            "success": False,
            "error": "Session is already completed."
        }

    return {
        "success": True,
        "message": "Attendance session closed successfully."
    }



# ==================================================
# TRANSACTION-SAFE MANUAL ATTENDANCE
# ==================================================

class AttendanceTransactionError(Exception):
    pass



def mark_attendance(
    session_id,
    student_id,
    status,
    marked_by="teacher"
):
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

    if not isinstance(status, str):
        return {
            "success": False,
            "error": "Valid attendance status is required."
        }

    if not isinstance(marked_by, str) or not marked_by.strip():
        return {
            "success": False,
            "error": "Valid marker information is required."
        }

    session_id = session_id.strip()
    student_id = student_id.strip()
    status = status.lower().strip()
    marked_by = marked_by.strip()

    if status not in ["present", "absent"]:
        return {
            "success": False,
            "error": "Status must be present or absent."
        }

    def transaction_operation(db_session):

        # Lock the active session document through a write.
        active_session = session_collection.update_one(
            {
                "session_id": session_id,
                "status": "active"
            },
            {
                "$inc": {
                    "attendance_revision": 1
                }
            },
            session=db_session
        )

        if active_session.matched_count == 0:
            session = session_collection.find_one(
                {"session_id": session_id},
                session=db_session
            )

            if not session:
                raise AttendanceTransactionError(
                    "Attendance session not found."
                )

            raise AttendanceTransactionError(
                "Attendance session is not active."
            )

        session = session_collection.find_one(
            {"session_id": session_id},
            session=db_session
        )

        student = students_collection.find_one(
            {
                "student_id": student_id,
                "is_active": True
            },
            session=db_session
        )

        if not student:
            raise AttendanceTransactionError(
                "Active student not found."
            )

        if student.get("class_name") != session["class_name"]:
            raise AttendanceTransactionError(
                "Student does not belong to this session's class."
            )

        record = {
            "session_id": session_id,
            "student_id": student_id,
            "class_name": session["class_name"],
            "attendance_date": session["session_date"],
            "status": status,
            "marked_by": marked_by,
            "created_at": datetime.now(timezone.utc)
        }

        result = attendance_collection.insert_one(
            record,
            session=db_session
        )

        return {
            "success": True,
            "attendance_id": str(result.inserted_id)
        }

    try:
        with client.start_session() as mongo_session:
            return mongo_session.with_transaction(
                transaction_operation
            )

    except AttendanceTransactionError as error:
        return {
            "success": False,
            "error": str(error)
        }

    except DuplicateKeyError:
        return {
            "success": False,
            "error": (
                "Attendance already marked for this "
                "student in this session."
            )
        }

    except Exception:
        import logging
        logging.exception("Manual attendance transaction failed.")

        return {
            "success": False,
            "error": "Manual attendance transaction failed."
        }


# ==================================================
# GET ATTENDANCE RECORDS
# ==================================================

def get_attendance(filters=None):

    filters = filters or {}

    return list(
        attendance_collection.find(
            filters,
            {"_id": 0}
        ).sort("created_at", -1)
    )


# ==================================================
# GET ATTENDANCE BY SESSION
# ==================================================

def get_session_attendance(session_id):

    if not isinstance(session_id, str) or not session_id.strip():
        return []

    return get_attendance({
        "session_id": session_id.strip()
    })

def has_attendance(session_id, student_id):
    if (
        not isinstance(session_id, str)
        or not session_id.strip()
        or not isinstance(student_id, str)
        or not student_id.strip()
    ):
        return False

    return attendance_collection.find_one(
        {
            "session_id": session_id.strip(),
            "student_id": student_id.strip()
        },
        {"_id": 1}
    ) is not None

def get_attendance_record(session_id, student_id):

    if (
        not isinstance(session_id, str)
        or not session_id.strip()
        or not isinstance(student_id, str)
        or not student_id.strip()
    ):
        return None

    return attendance_collection.find_one(
        {
            "session_id": session_id.strip(),
            "student_id": student_id.strip()
        },
        {"_id": 0}
    )

# ==================================================
# ATTENDANCE ANALYTICS
# ==================================================

def get_attendance_analytics(filters=None):

    filters = filters or {}

    # Overall statistics

    overall = list(attendance_collection.aggregate([

        {"$match": filters},

        {
            "$group": {
                "_id": None,
                "total_records": {"$sum": 1},

                "present": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$status", "present"]},
                            1,
                            0
                        ]
                    }
                },

                "absent": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$status", "absent"]},
                            1,
                            0
                        ]
                    }
                }
            }
        }
    ]))

    stats = overall[0] if overall else {
        "total_records": 0,
        "present": 0,
        "absent": 0
    }

    total = stats["total_records"]
    present = stats["present"]

    stats["attendance_percentage"] = (
        round((present / total) * 100, 2)
        if total else 0
    )

    stats.pop("_id", None)

    # Student-wise statistics

    student_stats = list(attendance_collection.aggregate([

        {"$match": filters},

        {
            "$group": {
                "_id": "$student_id",
                "class_name": {"$first": "$class_name"},
                "total_records": {"$sum": 1},

                "present": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$status", "present"]},
                            1,
                            0
                        ]
                    }
                },

                "absent": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$status", "absent"]},
                            1,
                            0
                        ]
                    }
                }
            }
        },

        {
            "$project": {
                "_id": 0,
                "student_id": "$_id",
                "class_name": 1,
                "total_records": 1,
                "present": 1,
                "absent": 1,

                "attendance_percentage": {
                    "$round": [
                        {
                            "$multiply": [
                                {
                                    "$divide": [
                                        "$present",
                                        "$total_records"
                                    ]
                                },
                                100
                            ]
                        },
                        2
                    ]
                }
            }
        },

        {"$sort": {"student_id": 1}}

    ]))

    # Class-wise statistics

    class_stats = list(attendance_collection.aggregate([

        {"$match": filters},

        {
            "$group": {
                "_id": "$class_name",
                "total_records": {"$sum": 1},

                "present": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$status", "present"]},
                            1,
                            0
                        ]
                    }
                },

                "absent": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$status", "absent"]},
                            1,
                            0
                        ]
                    }
                }
            }
        },

        {
            "$project": {
                "_id": 0,
                "class_name": "$_id",
                "total_records": 1,
                "present": 1,
                "absent": 1,

                "attendance_percentage": {
                    "$round": [
                        {
                            "$multiply": [
                                {
                                    "$divide": [
                                        "$present",
                                        "$total_records"
                                    ]
                                },
                                100
                            ]
                        },
                        2
                    ]
                }
            }
        },

        {"$sort": {"class_name": 1}}

    ]))

    # Date-wise statistics

    date_stats = list(attendance_collection.aggregate([

        {"$match": filters},

        {
            "$group": {
                "_id": "$attendance_date",
                "total_records": {"$sum": 1},

                "present": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$status", "present"]},
                            1,
                            0
                        ]
                    }
                },

                "absent": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$status", "absent"]},
                            1,
                            0
                        ]
                    }
                }
            }
        },

        {
            "$project": {
                "_id": 0,
                "attendance_date": "$_id",
                "total_records": 1,
                "present": 1,
                "absent": 1,

                "attendance_percentage": {
                    "$round": [
                        {
                            "$multiply": [
                                {
                                    "$divide": [
                                        "$present",
                                        "$total_records"
                                    ]
                                },
                                100
                            ]
                        },
                        2
                    ]
                }
            }
        },

        {"$sort": {"attendance_date": 1}}

    ]))

    return {
        "overall": stats,
        "student_wise": student_stats,
        "class_wise": class_stats,
        "date_wise": date_stats
    }



# ==================================================
# TRANSACTION-SAFE RECOGNITION APPROVAL
# ==================================================

class ApprovalTransactionError(Exception):
    def __init__(self, message):
        self.message = message
        super().__init__(message)


def approve_recognition_transaction(
    queue_id,
    reviewed_by="teacher"
):
    if not isinstance(queue_id, str) or not queue_id.strip():
        return {
            "success": False,
            "error": "Valid queue ID is required."
        }

    if not isinstance(reviewed_by, str) or not reviewed_by.strip():
        return {
            "success": False,
            "error": "Valid reviewer information is required."
        }

    queue_id = queue_id.strip()
    reviewed_by = reviewed_by.strip()

    def transaction_operation(db_session):

        review = review_collection.find_one(
            {
                "queue_id": queue_id,
                "status": "pending"
            },
            session=db_session
        )

        if not review:
            raise ApprovalTransactionError(
                "Review item not found or already reviewed."
            )

        session_id = review["session_id"]
        student_id = review["student_id"]

        # Update the session document inside the transaction.
        # This coordinates attendance approval with session closure.

        active_session = session_collection.update_one(
            {
                "session_id": session_id,
                "status": "active"
            },
            {
                "$inc": {
                    "attendance_revision": 1
                }
            },
            session=db_session
        )

        if active_session.matched_count == 0:
            raise ApprovalTransactionError(
                "Attendance session is not active."
            )

        session_record = session_collection.find_one(
            {"session_id": session_id},
            session=db_session
        )

        if not session_record:
            raise ApprovalTransactionError(
                "Attendance session not found."
            )

        # Verify that the student is active.

        student = students_collection.find_one(
            {
                "student_id": student_id,
                "is_active": True
            },
            session=db_session
        )

        if not student:
            raise ApprovalTransactionError(
                "Active student not found."
            )

        # Verify that the student belongs to the session's class.

        if student.get("class_name") != session_record["class_name"]:
            raise ApprovalTransactionError(
                "Student does not belong to this session's class."
            )

        # Create attendance record.

        attendance_record = {
            "session_id": session_id,
            "student_id": student_id,
            "class_name": session_record["class_name"],
            "attendance_date": session_record["session_date"],
            "status": "present",
            "marked_by": reviewed_by,
            "created_at": datetime.now(timezone.utc)
        }

        attendance_result = attendance_collection.insert_one(
            attendance_record,
            session=db_session
        )

        # Approve the review item.

        review_result = review_collection.update_one(
            {
                "queue_id": queue_id,
                "status": "pending"
            },
            {
                "$set": {
                    "status": "approved",
                    "reviewed_at": datetime.now(timezone.utc),
                    "reviewed_by": reviewed_by
                }
            },
            session=db_session
        )

        if review_result.modified_count != 1:
            raise ApprovalTransactionError(
                "Review item could not be approved."
            )

        return {
            "success": True,
            "message": "Recognition approved and attendance recorded.",
            "queue_id": queue_id,
            "student_id": student_id,
            "attendance_id": str(attendance_result.inserted_id)
        }

    try:
        with client.start_session() as mongo_session:

            result = mongo_session.with_transaction(
                transaction_operation
            )

            return result

    except ApprovalTransactionError as error:
        return {
            "success": False,
            "error": error.message
        }

    except DuplicateKeyError:
        return {
            "success": False,
            "error": "Attendance already marked for this student in this session."
        }

    except Exception:
        import logging
        logging.exception("Recognition approval transaction failed.")

        return {
            "success": False,
            "error": "Recognition approval transaction failed."
        }

def update_attendance_status(
    session_id,
    student_id,
    new_status,
    changed_by="teacher"
):
    if not all([
        isinstance(session_id, str) and session_id.strip(),
        isinstance(student_id, str) and student_id.strip(),
        isinstance(changed_by, str) and changed_by.strip()
    ]):
        return {
            "success": False,
            "error": "Session, student and teacher information are required."
        }

    if not isinstance(new_status, str):
        return {
            "success": False,
            "error": "Invalid attendance status."
        }

    session_id = session_id.strip()
    student_id = student_id.strip()
    changed_by = changed_by.strip()
    new_status = new_status.strip().lower()

    if new_status not in ("present", "absent"):
        return {
            "success": False,
            "error": "Status must be present or absent."
        }

    def transaction_operation(db_session):
        record = attendance_collection.find_one(
            {
                "session_id": session_id,
                "student_id": student_id
            },
            session=db_session
        )

        if not record:
            raise AttendanceTransactionError(
                "Attendance record not found."
            )

        old_status = record.get("status")

        if old_status == new_status:
            return {
                "success": True,
                "changed": False,
                "status": new_status,
                "message": "Attendance already has this status."
            }

        now = datetime.now(timezone.utc)

        result = attendance_collection.update_one(
            {
                "_id": record["_id"],
                "status": old_status
            },
            {
                "$set": {
                    "status": new_status,
                    "updated_at": now,
                    "updated_by": changed_by
                }
            },
            session=db_session
        )

        if result.modified_count != 1:
            raise AttendanceTransactionError(
                "Attendance changed concurrently. Please retry."
            )

        attendance_audit_collection.insert_one(
            {
                "audit_id": "AUD-" + uuid4().hex[:12].upper(),
                "session_id": session_id,
                "student_id": student_id,
                "previous_status": old_status,
                "new_status": new_status,
                "changed_by": changed_by,
                "changed_at": now
            },
            session=db_session
        )

        return {
            "success": True,
            "changed": True,
            "previous_status": old_status,
            "status": new_status,
            "message": "Attendance updated successfully."
        }

    try:
        with client.start_session() as mongo_session:
            return mongo_session.with_transaction(
                transaction_operation
            )

    except AttendanceTransactionError as error:
        return {
            "success": False,
            "error": str(error)
        }

    except Exception:
        import logging
        logging.exception("Attendance correction failed.")

        return {
            "success": False,
            "error": "Attendance correction failed."
        }