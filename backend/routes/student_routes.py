
from flask import Blueprint, request, jsonify
from pymongo.errors import DuplicateKeyError
from services.face_enrollment_service import enroll_student_faces
from services.face_enrollment_service import get_enrolled_student_ids

from models.student_model import (
    create_student,
    get_all_students,
    get_student_by_id
)

student_bp = Blueprint("students", __name__)

REQUIRED_FIELDS = [
    "student_id",
    "name",
    "email",
    "course",
    "class_name"
]


@student_bp.route("/", methods=["GET"])
def list_students():
    students = get_all_students()
    return jsonify(students), 200


@student_bp.route("/", methods=["POST"])
def register_student():
    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({"error": "A valid JSON object is required"}), 400

    if not all(
        isinstance(data.get(field), str) and data[field].strip()
        for field in REQUIRED_FIELDS
    ):
        return jsonify({"error": "All fields are required"}), 400

    student_id = data["student_id"].strip()

    if get_student_by_id(student_id):
        return jsonify({"error": "Student ID already exists"}), 409

    try:
        new_id = create_student(
            student_id,
            data["name"],
            data["email"],
            data["course"],
            data["class_name"]
        )
    except DuplicateKeyError:
        return jsonify({"error": "Student ID already exists"}), 409

    return jsonify({
        "message": "Student registered successfully",
        "id": new_id
    }), 201


# BULK STUDENT REGISTRATION
@student_bp.route("/bulk", methods=["POST"])
def bulk_register_students():
    data = request.get_json(silent=True)

    if not isinstance(data, list) or not data:
        return jsonify({
            "error": "Send a non-empty JSON array of students"
        }), 400

    registered = []
    skipped = []

    for index, student in enumerate(data):

        if not isinstance(student, dict):
            skipped.append({
                "index": index,
                "reason": "Student data must be a JSON object"
            })
            continue

        if not all(
            isinstance(student.get(field), str)
            and student[field].strip()
            for field in REQUIRED_FIELDS
        ):
            skipped.append({
                "index": index,
                "reason": "All fields are required"
            })
            continue

        student_id = student["student_id"].strip()

        if get_student_by_id(student_id):
            skipped.append({
                "student_id": student_id,
                "reason": "Student ID already exists"
            })
            continue

        try:
            new_id = create_student(
                student_id,
                student["name"],
                student["email"],
                student["course"],
                student["class_name"]
            )

            registered.append({
                "student_id": student_id,
                "database_id": new_id
            })

        except DuplicateKeyError:
            skipped.append({
                "student_id": student_id,
                "reason": "Student ID already exists"
            })

    response = {
        "message": "Bulk registration completed",
        "total_received": len(data),
        "total_registered": len(registered),
        "total_skipped": len(skipped),
        "registered": registered,
        "skipped": skipped
    }

    if registered:
        return jsonify(response), 201

    return jsonify(response), 409


@student_bp.route("/<student_id>", methods=["GET"])
def student_details(student_id):
    student = get_student_by_id(student_id)

    if not student:
        return jsonify({"error": "Student not found"}), 404

    return jsonify(student), 200



@student_bp.route("/<student_id>/enroll-face", methods=["POST"])
def enroll_student_face(student_id):

    student = get_student_by_id(student_id)

    if not student or student.get("is_active") is False:
        return jsonify({
            "success": False,
            "error": "Active student not found."
        }), 404

    # Require explicit consent confirmation from the enrollment workflow.
    if request.form.get("consent_confirmed") != "true":
        return jsonify({
            "success": False,
            "error": "Biometric consent confirmation is required."
        }), 400

    image_files = request.files.getlist("images")

    if len(image_files) != 10:
        return jsonify({
            "success": False,
            "error": "Exactly 10 images are required."
        }), 400

    image_bytes_list = []

    for index, image in enumerate(image_files, start=1):
        if not image or not image.filename:
            return jsonify({
                "success": False,
                "error": f"Image {index} is missing."
            }), 400

        image_bytes = image.read(8 * 1024 * 1024 + 1)

        if not image_bytes or len(image_bytes) > 8 * 1024 * 1024:
            return jsonify({
                "success": False,
                "error": f"Image {index} is empty or exceeds 8 MB."
            }), 400

        image_bytes_list.append(image_bytes)

    result = enroll_student_faces(
        student_id=student_id,
        student_name=student["name"],
        image_bytes_list=image_bytes_list
    )

    if not result["success"]:
        message = result.get("error", "Enrollment failed.")

        status_code = (
            409 if "already exists" in message.lower()
            else 400 if message.startswith("Image ")
            else 500
        )

        return jsonify(result), status_code

    return jsonify(result), 201


@student_bp.route("/face-enrollments", methods=["GET"])
def get_face_enrollments():
    try:
        enrolled_ids = get_enrolled_student_ids()

        return jsonify({
            "success": True,
            "enrolled_student_ids": enrolled_ids
        }), 200

    except Exception:
        return jsonify({
            "success": False,
            "error": "Unable to load face enrollment status."
        }), 500