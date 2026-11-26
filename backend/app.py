
import os

import cv2
import numpy as np

from flask import Flask, jsonify, request
from flask_cors import CORS

from config.database import test_connection

from routes.student_routes import student_bp
from routes.attendance_routes import attendance_bp

from services.face_recognition_service import recognize_frame

from models.student_model import get_student_by_id

from models.attendance_model import (
    get_session,
    get_attendance_record,
    mark_attendance
)

import time
import threading

from models.recognition_queue_model import add_review_item

# ==================================================
# INITIALIZE FLASK APPLICATION
# ==================================================

app = Flask(__name__)

# Maximum uploaded request size: 5 MB
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024

# ==================================================
# HYBRID RECOGNITION CONFIGURATION
# ==================================================

AUTO_ATTENDANCE_THRESHOLD = 0.80
REQUIRED_STABLE_SCANS = 3
STABILITY_WINDOW_SECONDS = 3.0

recognition_stability = {}
recognition_stability_lock = threading.Lock()


# ==================================================
# CORS CONFIGURATION
# ==================================================

allowed_origins = [
    origin.strip()
    for origin in os.getenv(
        "FRONTEND_ORIGINS",
        "http://localhost:3000"
    ).split(",")
    if origin.strip()
]

CORS(
    app,
    resources={
        r"/api/*": {
            "origins": allowed_origins
        }
    }
)


# ==================================================
# REGISTER BLUEPRINTS
# ==================================================

app.register_blueprint(
    student_bp,
    url_prefix="/api/students"
)

app.register_blueprint(
    attendance_bp,
    url_prefix="/api/attendance"
)


# ==================================================
# HOME ROUTE
# ==================================================

@app.route("/", methods=["GET"])
def home():

    return jsonify({
        "status": "success",
        "message": "Smart Attendance API is running!"
    }), 200


# ==================================================
# DATABASE HEALTH CHECK
# ==================================================

@app.route("/api/health", methods=["GET"])
def health():

    try:
        test_connection()

        return jsonify({
            "status": "success",
            "database": "MongoDB connected successfully"
        }), 200

    except Exception:

        app.logger.exception(
            "Database health check failed"
        )

        return jsonify({
            "status": "error",
            "message": "MongoDB connection failed"
        }), 500


# ==================================================
# AUTOMATIC FACE RECOGNITION ATTENDANCE
# ==================================================

@app.route("/api/recognition/", methods=["POST"])
def recognize_student():

    try:

        # --------------------------------------------------
        # 1. REQUIRE AN ACTIVE ATTENDANCE SESSION
        # --------------------------------------------------

        session_id = request.form.get("session_id")

        if not isinstance(session_id, str) or not session_id.strip():

            return jsonify({
                "status": "error",
                "message": "Session ID is required."
            }), 400

        session_id = session_id.strip()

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

        # --------------------------------------------------
        # 2. VALIDATE UPLOADED IMAGE
        # --------------------------------------------------

        if "image" not in request.files:

            return jsonify({
                "status": "error",
                "message": "No image uploaded. Use the image field."
            }), 400

        image_file = request.files["image"]

        if not image_file.filename:

            return jsonify({
                "status": "error",
                "message": "No image selected."
            }), 400

        image_bytes = image_file.read()

        if not image_bytes:

            return jsonify({
                "status": "error",
                "message": "Uploaded image is empty."
            }), 400

        # --------------------------------------------------
        # 3. CONVERT IMAGE TO OPENCV FORMAT
        # --------------------------------------------------

        image_array = np.frombuffer(
            image_bytes,
            dtype=np.uint8
        )

        frame = cv2.imdecode(
            image_array,
            cv2.IMREAD_COLOR
        )

        if frame is None:

            return jsonify({
                "status": "error",
                "message": "Invalid image format."
            }), 400

        # Reject excessively large image dimensions

        height, width = frame.shape[:2]

        if height > 4096 or width > 4096:

            return jsonify({
                "status": "error",
                "message": "Image dimensions are too large."
            }), 400

        # --------------------------------------------------
        # 4. RUN FACE RECOGNITION
        # --------------------------------------------------

        recognition_results = recognize_frame(frame)

        verified_results = []

        # --------------------------------------------------
        # 5. VERIFY EACH RECOGNIZED STUDENT
        # --------------------------------------------------

        for result in recognition_results:

            # ----------------------------------------------
            # UNKNOWN FACE
            # ----------------------------------------------
            face_box = result.get("bbox")


            if result.get("status") != "recognized":

                verified_results.append({
                    "status": "unknown",
                    "student_id": None,
                    "name": "Unknown",
                    "similarity": result.get("similarity", 0),
                    "database_verified": False,
                    "attendance_status": "unknown",
                    "review_status": "not_submitted",
                    "bbox": face_box,
                    "message": "Teacher identification required."
                })

                continue

            student_id = result.get("student_id")

            # ----------------------------------------------
            # VERIFY STUDENT IN DATABASE
            # ----------------------------------------------

            student = get_student_by_id(student_id)

            if not student or not student.get("is_active"):

                verified_results.append({
                    "status": "unverified",
                    "student_id": student_id,
                    "name": result.get("name", "Unknown"),
                    "similarity": result.get("similarity", 0),
                    "database_verified": False,
                    "attendance_status": "not_marked",
                    "bbox": face_box,
                    "review_status": "not_submitted"
                })

                continue

            # ----------------------------------------------
            # VERIFY STUDENT CLASS
            # ----------------------------------------------

            if student.get("class_name") != session["class_name"]:

                verified_results.append({
                    "status": "class_mismatch",
                    "student_id": student_id,
                    "name": student["name"],
                    "class_name": student["class_name"],
                    "similarity": result.get("similarity", 0),
                    "database_verified": True,
                    "attendance_status": "not_marked",
                    "bbox": face_box,
                    "review_status": "not_submitted"
                })

                continue

            # ----------------------------------------------
            # CHECK EXISTING ATTENDANCE
            # ----------------------------------------------

            existing_record = get_attendance_record(
                session_id,
                student_id
            )

            if existing_record:

                with recognition_stability_lock:
                    recognition_stability.pop(
                        (session_id, student_id),
                        None
                    )

                verified_results.append({
                    "status": "already_marked",
                    "student_id": student_id,
                    "name": student["name"],
                    "class_name": student["class_name"],
                    "similarity": result.get("similarity", 0),
                    "database_verified": True,
                    "attendance_status": existing_record.get("status"),
                    "marked_by": existing_record.get("marked_by"),
                    "review_status": "already_recorded",
                    "bbox": face_box,
                    "message": "Attendance is already recorded."
                })

                continue

            similarity = float(result.get("similarity", 0))

            # ----------------------------------------------
            # MEDIUM-CONFIDENCE MATCH: TEACHER REVIEW
            # ----------------------------------------------

            if similarity < AUTO_ATTENDANCE_THRESHOLD:

                with recognition_stability_lock:
                    recognition_stability.pop(
                        (session_id, student_id),
                        None
                    )

                queue_result = add_review_item(
                    session_id=session_id,
                    student_id=student_id,
                    student_name=student["name"],
                    similarity=similarity
                )

                queue_id = (
                    queue_result.get("queue_id")
                    if isinstance(queue_result, dict)
                    else None
                )

                if not queue_id:

                    app.logger.error(
                        "Review queue insertion failed for %s: %s",
                        student_id,
                        queue_result
                    )

                    verified_results.append({
                        "status": "recognized",
                        "student_id": student_id,
                        "name": student["name"],
                        "class_name": student["class_name"],
                        "similarity": similarity,
                        "database_verified": True,
                        "attendance_status": "not_marked",
                        "review_status": "submission_failed",
                        "bbox": face_box,
                        "message": "Could not submit this match for teacher review."
                    })

                    continue

                verified_results.append({
                    "status": "review_required",
                    "student_id": student_id,
                    "name": student["name"],
                    "class_name": student["class_name"],
                    "similarity": similarity,
                    "database_verified": True,
                    "attendance_status": "pending_review",
                    "review_status": "pending",
                    "queue_id": queue_id,
                    "bbox": face_box,
                    "message": "Match requires teacher approval."
                })

                continue

            # ----------------------------------------------
            # HIGH-CONFIDENCE MATCH: CHECK STABILITY
            # ----------------------------------------------

            now = time.monotonic()
            stability_key = (session_id, student_id)

            with recognition_stability_lock:

                # Remove expired stability records.
                expired_keys = [
                    key
                    for key, value in recognition_stability.items()
                    if now - value["last_seen"] > STABILITY_WINDOW_SECONDS
                ]

                for key in expired_keys:
                    recognition_stability.pop(key, None)

                previous = recognition_stability.get(stability_key)

                if (
                    previous
                    and now - previous["last_seen"] <= STABILITY_WINDOW_SECONDS
                ):
                    scan_count = previous["count"] + 1
                else:
                    scan_count = 1

                recognition_stability[stability_key] = {
                    "count": scan_count,
                    "last_seen": now
                }

            # Wait for repeated matching scans.
            if scan_count < REQUIRED_STABLE_SCANS:

                verified_results.append({
                    "status": "confirming",
                    "student_id": student_id,
                    "name": student["name"],
                    "class_name": student["class_name"],
                    "similarity": similarity,
                    "database_verified": True,
                    "attendance_status": "not_marked",
                    "review_status": "confirming",
                    "stable_scans": scan_count,
                    "required_scans": REQUIRED_STABLE_SCANS,
                    "bbox": face_box,
                    "message": "Confirming consistent recognition."
                })

                continue

            # ----------------------------------------------
            # STABLE MATCH: MARK ATTENDANCE
            # ----------------------------------------------

            attendance_result = mark_attendance(
                session_id=session_id,
                student_id=student_id,
                status="present",
                marked_by="face_recognition"
            )

            if attendance_result.get("success"):

                with recognition_stability_lock:
                    recognition_stability.pop(
                        stability_key,
                        None
                    )

                verified_results.append({
                    "status": "attendance_marked",
                    "student_id": student_id,
                    "name": student["name"],
                    "class_name": student["class_name"],
                    "similarity": similarity,
                    "database_verified": True,
                    "attendance_status": "present",
                    "marked_by": "face_recognition",
                    "review_status": "recorded",
                    "bbox": face_box,
                    "message": "Attendance marked Present after stable recognition."
                })

                continue

            # ----------------------------------------------
            # CHECK FOR DUPLICATE OR CONCURRENT REQUEST
            # ----------------------------------------------

            existing_record = get_attendance_record(
                session_id,
                student_id
            )

            if existing_record:

                with recognition_stability_lock:
                    recognition_stability.pop(
                        stability_key,
                        None
                    )

                verified_results.append({
                    "status": "already_marked",
                    "student_id": student_id,
                    "name": student["name"],
                    "class_name": student["class_name"],
                    "similarity": similarity,
                    "database_verified": True,
                    "attendance_status": existing_record.get("status"),
                    "marked_by": existing_record.get("marked_by"),
                    "review_status": "already_recorded",
                    "bbox": face_box,
                    "message": "Attendance is already recorded."
                })

                continue

            # ----------------------------------------------
            # AUTO ATTENDANCE FAILED
            # SEND TO TEACHER REVIEW
            # ----------------------------------------------

            app.logger.error(
                "Automatic attendance failed for student %s: %s",
                student_id,
                attendance_result.get("error")
            )

            queue_result = add_review_item(
                session_id=session_id,
                student_id=student_id,
                student_name=student["name"],
                similarity=similarity
            )

            queue_id = (
                queue_result.get("queue_id")
                if isinstance(queue_result, dict)
                else None
            )

            verified_results.append({
                "status": "review_required" if queue_id else "recognized",
                "student_id": student_id,
                "name": student["name"],
                "class_name": student["class_name"],
                "similarity": similarity,
                "database_verified": True,
                "attendance_status": "pending_review" if queue_id else "not_marked",
                "review_status": "pending" if queue_id else "submission_failed",
                "queue_id": queue_id,
                "bbox": face_box,
                "message": (
                    "Automatic attendance failed. Sent for teacher review."
                    if queue_id
                    else "Attendance failed and review submission also failed."
                )
            })

        # --------------------------------------------------
        # 6. RETURN RECOGNITION RESULTS
        # --------------------------------------------------

        return jsonify({
            "status": "success",
            "session_id": session_id,
            "face_count": len(verified_results),
            "results": verified_results
        }), 200

    except Exception:

        app.logger.exception(
            "Face recognition failed"
        )

        return jsonify({
            "status": "error",
            "message": "Face recognition failed."
        }), 500


# ==================================================
# HANDLE LARGE UPLOADS
# ==================================================

@app.errorhandler(413)
def request_entity_too_large(error):

    return jsonify({
        "status": "error",
        "message": "Uploaded file exceeds the 5 MB limit."
    }), 413


# ==================================================
# RUN FLASK APPLICATION
# ==================================================

if __name__ == "__main__":

    debug_mode = (
        os.getenv("FLASK_DEBUG", "false").lower() == "true"
    )

    app.run(
        host="127.0.0.1",
        port=5000,
        debug=debug_mode,
        use_reloader=False
    )
