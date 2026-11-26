
from datetime import datetime, timezone
from config.database import db
from pymongo.errors import DuplicateKeyError

students_collection = db["students"]

# Student IDs must be unique.
students_collection.create_index(
    "student_id",
    unique=True
)


def create_student(student_id, name, email, course, class_name):
    student = {
        "student_id": student_id.strip(),
        "name": name.strip(),
        "email": email.strip().lower(),
        "course": course.strip(),
        "class_name": class_name.strip(),
        "created_at": datetime.now(timezone.utc),
        "is_active": True
    }

    result = students_collection.insert_one(student)

    return str(result.inserted_id)


def get_all_students():
    return list(
        students_collection.find(
            {"is_active": True},
            {"_id": 0}
        )
    )


def get_student_by_id(student_id):
    return students_collection.find_one(
        {"student_id": student_id.strip()},
        {"_id": 0}
    )
