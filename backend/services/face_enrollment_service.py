
import json
import logging
import os
import tempfile
import threading

from pathlib import Path

import cv2
import numpy as np

import services.face_recognition_service as recognition_service


# Use exactly the same file as the recognition service.
EMBEDDINGS_FILE = recognition_service.EMBEDDINGS_FILE

REQUIRED_SAMPLES = 10
MAX_IMAGE_SIZE = 8 * 1024 * 1024

enrollment_lock = threading.Lock()


def _load_embeddings():
    if not EMBEDDINGS_FILE.exists():
        return {}

    with open(EMBEDDINGS_FILE, "r", encoding="utf-8") as file:
        database = json.load(file)

    if not isinstance(database, dict):
        raise ValueError("Invalid face embeddings database.")

    return database


def _save_embeddings(database):
    EMBEDDINGS_FILE.parent.mkdir(parents=True, exist_ok=True)

    temp_path = None

    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=EMBEDDINGS_FILE.parent,
            suffix=".tmp",
            delete=False
        ) as file:
            temp_path = Path(file.name)

            json.dump(database, file, indent=4)
            file.flush()
            os.fsync(file.fileno())

        os.replace(temp_path, EMBEDDINGS_FILE)

    finally:
        if temp_path and temp_path.exists():
            temp_path.unlink()


def _extract_embedding(image_bytes):
    if not image_bytes or len(image_bytes) > MAX_IMAGE_SIZE:
        raise ValueError("Image is empty or exceeds the 8 MB limit.")

    image_array = np.frombuffer(image_bytes, dtype=np.uint8)
    frame = cv2.imdecode(image_array, cv2.IMREAD_COLOR)

    if frame is None or frame.size == 0:
        raise ValueError("One of the uploaded images is invalid.")

    if frame.shape[0] < 100 or frame.shape[1] < 100:
        raise ValueError("Image resolution is too small.")

    faces = recognition_service.face_app.get(frame)

    if len(faces) != 1:
        raise ValueError(
            "Each image must contain exactly one detectable face."
        )

    embedding = np.asarray(
        faces[0].normed_embedding,
        dtype=np.float32
    )

    if (
        embedding.ndim != 1
        or embedding.size == 0
        or not np.all(np.isfinite(embedding))
    ):
        raise ValueError("Invalid face embedding generated.")

    norm = np.linalg.norm(embedding)

    if norm == 0:
        raise ValueError("Generated face embedding is invalid.")

    return (embedding / norm).tolist()


def enroll_student_faces(student_id, student_name, image_bytes_list):
    """
    Generate and save 10 face embeddings for one student.

    Raw uploaded images are processed in memory and are not stored.
    """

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

    if not isinstance(image_bytes_list, list):
        return {
            "success": False,
            "error": "Images must be provided as a list."
        }

    if len(image_bytes_list) != REQUIRED_SAMPLES:
        return {
            "success": False,
            "error": f"Exactly {REQUIRED_SAMPLES} images are required."
        }

    student_id = student_id.strip()
    student_name = student_name.strip()

    with enrollment_lock:
        try:
            database = _load_embeddings()

            if student_id in database:
                return {
                    "success": False,
                    "error": "Face enrollment already exists for this student."
                }

            # Initialize and reuse the existing InsightFace model.
            recognition_service.initialize_service()

            embeddings = []

            for index, image_bytes in enumerate(image_bytes_list, start=1):
                try:
                    embedding = _extract_embedding(image_bytes)
                    embeddings.append(embedding)

                except Exception as error:
                    raise ValueError(
                        f"Image {index}: {str(error)}"
                    ) from error

            database[student_id] = {
                "student_name": student_name,
                "embeddings": embeddings
            }

            _save_embeddings(database)

            # Refresh the recognition service's in-memory database.
            recognition_service.student_embeddings = database

            logging.info(
                "Face enrollment completed for student %s.",
                student_id
            )

            return {
                "success": True,
                "message": "Face enrollment completed successfully.",
                "student_id": student_id,
                "samples_saved": len(embeddings)
            }

        except Exception as error:
            logging.exception("Face enrollment failed.")

            return {
                "success": False,
                "error": str(error)
            }



def get_enrolled_student_ids():
    """Return student IDs that have saved face embeddings."""
    with enrollment_lock:
        database = _load_embeddings()

    return [
        student_id
        for student_id, student_data in database.items()
        if isinstance(student_data, dict)
        and isinstance(student_data.get("embeddings"), list)
        and len(student_data["embeddings"]) > 0
    ]
