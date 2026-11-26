
from datetime import datetime

from flask import Blueprint, request, jsonify

from models.attendance_model import (
    create_session,
    get_session,
    get_all_sessions,
    close_session,
    mark_attendance,
    get_attendance,
    get_session_attendance,
    get_attendance_analytics,
    approve_recognition_transaction,
    update_attendance_status
)



from models.student_model import get_student_by_id

from models.recognition_queue_model import (
    get_review_queue,
    get_review_item,
    review_item
)


# ==================================================
# BLUEPRINT
# ==================================================

attendance_bp = Blueprint("attendance", __name__)


# ==================================================
# VALIDATE DATE
# ==================================================

def valid_date(date_value):

    if not isinstance(date_value, str):
        return False

    try:
        parsed = datetime.strptime(date_value, "%Y-%m-%d")
        return parsed.strftime("%Y-%m-%d") == date_value

    except ValueError:
        return False


# ==================================================
# CREATE ATTENDANCE SESSION
# ==================================================

@attendance_bp.route("/sessions", methods=["POST"])
def create_attendance_session():

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({
            "status": "error",
            "message": "Valid JSON object required."
        }), 400

    class_name = data.get("class_name")
    session_date = data.get("session_date")
    session_name = data.get("session_name")
    session_type = data.get("session_type", "classroom")

    if not isinstance(class_name, str) or not class_name.strip():
        return jsonify({
            "status": "error",
            "message": "Class name is required."
        }), 400

    if not valid_date(session_date):
        return jsonify({
            "status": "error",
            "message": "Date must use YYYY-MM-DD format."
        }), 400

    result = create_session(
        class_name=class_name,
        session_date=session_date,
        session_name=session_name,
        session_type=session_type
    )

    if not result["success"]:
        return jsonify({
            "status": "error",
            "message": result["error"]
        }), 400

    return jsonify({
        "status": "success",
        "message": "Attendance session created successfully.",
        "session": result["session"]
    }), 201


# ==================================================
# GET ALL ATTENDANCE SESSIONS
# ==================================================

@attendance_bp.route("/sessions", methods=["GET"])
def list_attendance_sessions():

    filters = {}


    class_name = request.args.get("class_name")
    session_date = request.args.get("session_date")
    session_status = request.args.get("status")

    if class_name:
        filters["class_name"] = class_name

    if session_date:

        if not valid_date(session_date):
            return jsonify({
                "status": "error",
                "message": "Invalid session date."
            }), 400

        filters["session_date"] = session_date

    if session_status:

        if session_status not in ["active", "completed"]:
            return jsonify({
                "status": "error",
                "message": "Invalid session status."
            }), 400

        filters["status"] = session_status

    sessions = get_all_sessions(filters)

    return jsonify({
        "status": "success",
        "total_sessions": len(sessions),
        "sessions": sessions
    }), 200


# ==================================================
# GET ONE SESSION
# ==================================================

@attendance_bp.route("/sessions/<session_id>", methods=["GET"])
def retrieve_attendance_session(session_id):

    session = get_session(session_id)

    if not session:
        return jsonify({
            "status": "error",
            "message": "Attendance session not found."
        }), 404

    return jsonify({
        "status": "success",
        "session": session
    }), 200


# ==================================================
# CLOSE ATTENDANCE SESSION
# ==================================================

@attendance_bp.route(
    "/sessions/<session_id>/close",
    methods=["POST"]
)
def finish_attendance_session(session_id):

    result = close_session(session_id)

    if not result["success"]:
        return jsonify({
            "status": "error",
            "message": result["error"]
        }), 400

    return jsonify({
        "status": "success",
        "message": result["message"]
    }), 200


# ==================================================
# CONFIRM STUDENT ATTENDANCE
# ==================================================

@attendance_bp.route(
    "/sessions/<session_id>/confirm",
    methods=["POST"]
)
def confirm_session_attendance(session_id):

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({
            "status": "error",
            "message": "Valid JSON object required."
        }), 400

    student_id = data.get("student_id")
    status = data.get("status", "present")

    if not isinstance(student_id, str) or not student_id.strip():
        return jsonify({
            "status": "error",
            "message": "Student ID is required."
        }), 400

    if not isinstance(status, str):
        return jsonify({
            "status": "error",
            "message": "Valid attendance status is required."
        }), 400

    student_id = student_id.strip()
    status = status.lower().strip()

    if status not in ["present", "absent"]:
        return jsonify({
            "status": "error",
            "message": "Status must be present or absent."
        }), 400

    session = get_session(session_id)

    if not session:
        return jsonify({
            "status": "error",
            "message": "Attendance session not found."
        }), 404

    if session.get("status") != "active":
        return jsonify({
            "status": "error",
            "message": "Attendance session is not active."
        }), 400

    student = get_student_by_id(student_id)

    if not student or not student.get("is_active"):
        return jsonify({
            "status": "error",
            "message": "Active student not found."
        }), 404

    if student.get("class_name") != session["class_name"]:
        return jsonify({
            "status": "error",
            "message": "Student does not belong to this session's class."
        }), 400

    result = mark_attendance(
        session_id=session_id,
        student_id=student_id,
        status=status,
        marked_by="teacher"
    )

    if not result["success"]:
        return jsonify({
            "status": "error",
            "message": result["error"]
        }), 409

    return jsonify({
        "status": "success",
        "message": "Attendance confirmed successfully.",
        "attendance": {
            "session_id": session_id,
            "student_id": student_id,
            "student_name": student["name"],
            "class_name": session["class_name"],
            "attendance_date": session["session_date"],
            "status": status,
            "teacher_confirmed": True
        }
    }), 201

# ==================================================
# TEACHER CORRECT ATTENDANCE STATUS
# ==================================================

@attendance_bp.route(
    "/sessions/<session_id>/attendance/<student_id>",
    methods=["PATCH"]
)
def correct_attendance_status(session_id, student_id):

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({
            "status": "error",
            "message": "Valid JSON object required."
        }), 400

    new_status = data.get("status")

    if not isinstance(new_status, str):
        return jsonify({
            "status": "error",
            "message": "Attendance status is required."
        }), 400

    new_status = new_status.strip().lower()

    if new_status not in ["present", "absent"]:
        return jsonify({
            "status": "error",
            "message": "Status must be present or absent."
        }), 400

    session = get_session(session_id)

    if not session:
        return jsonify({
            "status": "error",
            "message": "Attendance session not found."
        }), 404

    student = get_student_by_id(student_id)

    if not student or not student.get("is_active"):
        return jsonify({
            "status": "error",
            "message": "Active student not found."
        }), 404

    if student.get("class_name") != session.get("class_name"):
        return jsonify({
            "status": "error",
            "message": "Student does not belong to this session."
        }), 400

    result = update_attendance_status(
        session_id=session_id,
        student_id=student_id,
        new_status=new_status,
        changed_by="teacher"
    )

    if not result["success"]:
        return jsonify({
            "status": "error",
            "message": result["error"]
        }), 409

    return jsonify({
        "status": "success",
        "message": result["message"],
        "student_id": student_id,
        "student_name": student.get("name"),
        "previous_status": result.get("previous_status"),
        "status": result["status"],
        "changed": result["changed"]
    }), 200


# ==================================================
# GET ATTENDANCE FOR ONE SESSION
# ==================================================

@attendance_bp.route(
    "/sessions/<session_id>/attendance",
    methods=["GET"]
)
def retrieve_session_attendance(session_id):

    session = get_session(session_id)

    if not session:
        return jsonify({
            "status": "error",
            "message": "Attendance session not found."
        }), 404

    records = get_session_attendance(session_id)

    return jsonify({
        "status": "success",
        "session_id": session_id,
        "total_records": len(records),
        "attendance": records
    }), 200


# ==================================================
# CREATE ATTENDANCE (SESSION REQUIRED)
# ==================================================

@attendance_bp.route("/", methods=["POST"])
def create_attendance():

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({
            "status": "error",
            "message": "Valid JSON object required."
        }), 400

    session_id = data.get("session_id")
    student_id = data.get("student_id")
    status = data.get("status", "present")

    if not isinstance(session_id, str) or not session_id.strip():
        return jsonify({
            "status": "error",
            "message": "Session ID is required."
        }), 400

    if not isinstance(student_id, str) or not student_id.strip():
        return jsonify({
            "status": "error",
            "message": "Student ID is required."
        }), 400

    if not isinstance(status, str) or status.lower().strip() not in [
        "present", "absent"
    ]:
        return jsonify({
            "status": "error",
            "message": "Status must be present or absent."
        }), 400

    session = get_session(session_id.strip())

    if not session or session.get("status") != "active":
        return jsonify({
            "status": "error",
            "message": "Active attendance session not found."
        }), 404

    student = get_student_by_id(student_id.strip())

    if not student or not student.get("is_active"):
        return jsonify({
            "status": "error",
            "message": "Active student not found."
        }), 404

    if student.get("class_name") != session["class_name"]:
        return jsonify({
            "status": "error",
            "message": "Student does not belong to this class."
        }), 400

    result = mark_attendance(
        session_id=session_id,
        student_id=student_id,
        status=status,
        marked_by="teacher"
    )

    if not result["success"]:
        return jsonify({
            "status": "error",
            "message": result["error"]
        }), 409

    return jsonify({
        "status": "success",
        "message": "Attendance marked successfully.",
        "attendance_id": result["attendance_id"]
    }), 201


# ==================================================
# GET ALL ATTENDANCE
# ==================================================

@attendance_bp.route("/", methods=["GET"])
def list_attendance():

    filters = {}

    student_id = request.args.get("student_id")
    class_name = request.args.get("class_name")
    attendance_date = request.args.get("attendance_date")
    session_id = request.args.get("session_id")

    if student_id:
        filters["student_id"] = student_id

    if class_name:
        filters["class_name"] = class_name

    if session_id:
        filters["session_id"] = session_id

    if attendance_date:

        if not valid_date(attendance_date):
            return jsonify({
                "status": "error",
                "message": "Invalid attendance date."
            }), 400

        filters["attendance_date"] = attendance_date

    records = get_attendance(filters)

    return jsonify({
        "status": "success",
        "total_records": len(records),
        "attendance": records
    }), 200


# ==================================================
# ATTENDANCE ANALYTICS
# ==================================================


@attendance_bp.route("/analytics", methods=["GET"])
def attendance_analytics():

    filters = {}

    student_id = request.args.get("student_id")
    class_name = request.args.get("class_name")
    attendance_date = request.args.get("attendance_date")
    session_id = request.args.get("session_id")
    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")

    # Reject conflicting date filters
    if attendance_date and (start_date or end_date):
        return jsonify({
            "status": "error",
            "message": (
                "Use attendance_date OR start_date/end_date, "
                "not both."
            )
        }), 400

    if student_id:
        filters["student_id"] = student_id.strip()

    if class_name:
        filters["class_name"] = class_name.strip()

    if session_id:
        filters["session_id"] = session_id.strip()

    # Exact date filter
    if attendance_date:
        if not valid_date(attendance_date):
            return jsonify({
                "status": "error",
                "message": "Invalid attendance date."
            }), 400

        filters["attendance_date"] = attendance_date

    # Date range validation
    if start_date and not valid_date(start_date):
        return jsonify({
            "status": "error",
            "message": "Invalid start date."
        }), 400

    if end_date and not valid_date(end_date):
        return jsonify({
            "status": "error",
            "message": "Invalid end date."
        }), 400

    if start_date and end_date and start_date > end_date:
        return jsonify({
            "status": "error",
            "message": "Start date cannot be after end date."
        }), 400

    # Date range filter
    if start_date or end_date:
        date_filter = {}

        if start_date:
            date_filter["$gte"] = start_date

        if end_date:
            date_filter["$lte"] = end_date

        filters["attendance_date"] = date_filter

    result = get_attendance_analytics(filters)

    return jsonify({
        "status": "success",
        "analytics": result
    }), 200



# ==================================================
# RECOGNITION REVIEW QUEUE
# ==================================================

@attendance_bp.route("/reviews", methods=["GET"])
def list_recognition_reviews():

    session_id = request.args.get("session_id")
    status = request.args.get("status", "pending")

    if status not in ["pending", "approved", "rejected"]:
        return jsonify({
            "status": "error",
            "message": "Invalid review status."
        }), 400

    reviews = get_review_queue(
        session_id=session_id,
        status=status
    )

    return jsonify({
        "status": "success",
        "total_reviews": len(reviews),
        "reviews": reviews
    }), 200


# ==================================================
# APPROVE RECOGNITION
# ==================================================


@attendance_bp.route(
    "/reviews/<queue_id>/approve",
    methods=["POST"]
)
def approve_recognition(queue_id):

    result = approve_recognition_transaction(
        queue_id=queue_id,
        reviewed_by="teacher"
    )

    if not result["success"]:
        return jsonify({
            "status": "error",
            "message": result["error"]
        }), 409

    return jsonify({
        "status": "success",
        "message": result["message"],
        "queue_id": result["queue_id"],
        "student_id": result["student_id"],
        "attendance_recorded": True
    }), 200


# ==================================================
# REJECT RECOGNITION
# ==================================================

@attendance_bp.route(
    "/reviews/<queue_id>/reject",
    methods=["POST"]
)
def reject_recognition(queue_id):

    review = get_review_item(queue_id)

    if not review:
        return jsonify({
            "status": "error",
            "message": "Review item not found."
        }), 404

    if review.get("status") != "pending":
        return jsonify({
            "status": "error",
            "message": "This recognition has already been reviewed."
        }), 409

    result = review_item(
        queue_id=queue_id,
        decision="rejected",
        reviewed_by="teacher"
    )

    if not result["success"]:
        return jsonify({
            "status": "error",
            "message": result["error"]
        }), 409

    return jsonify({
        "status": "success",
        "message": "Recognition rejected successfully.",
        "queue_id": queue_id,
        "attendance_recorded": False
    }), 200
