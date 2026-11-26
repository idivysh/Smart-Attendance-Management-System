
import json
import logging
import threading
from pathlib import Path

import cv2
import numpy as np
from insightface.app import FaceAnalysis


# Project paths
PROJECT_ROOT = Path(__file__).resolve().parents[2]

EMBEDDINGS_FILE = (
    PROJECT_ROOT / "data" / "face_embeddings_multi.json"
)

# Experimental threshold. Must be calibrated using test data.
SIMILARITY_THRESHOLD = 0.45

# Model and embeddings
face_app = None
student_embeddings = None

# Prevent simultaneous initialization
initialization_lock = threading.Lock()



def initialize_service():
    global face_app, student_embeddings

    if face_app is not None:
        return

    with initialization_lock:

        if face_app is not None:
            return

        # An empty database is valid when enrolling the first student.
        if EMBEDDINGS_FILE.exists():
            with open(EMBEDDINGS_FILE, "r", encoding="utf-8") as file:
                loaded_embeddings = json.load(file)
        else:
            loaded_embeddings = {}

        if not isinstance(loaded_embeddings, dict):
            raise ValueError("Invalid embeddings data format.")

        # Validate existing student embeddings, if any.
        for student_id, student_data in loaded_embeddings.items():

            if not isinstance(student_data, dict):
                raise ValueError(
                    f"Invalid embedding data for {student_id}."
                )

            embeddings = student_data.get("embeddings", [])

            if not isinstance(embeddings, list) or not embeddings:
                raise ValueError(
                    f"No valid embeddings found for {student_id}."
                )

            for embedding in embeddings:

                vector = np.asarray(embedding, dtype=np.float32)

                if (
                    vector.ndim != 1
                    or vector.size == 0
                    or not np.all(np.isfinite(vector))
                    or np.linalg.norm(vector) == 0
                ):
                    raise ValueError(
                        f"Invalid embedding vector for {student_id}."
                    )

        # Initialize the recognition model independently
        # of whether students have been enrolled.
        loaded_app = FaceAnalysis(
            name="buffalo_l",
            providers=[
                "DmlExecutionProvider",
                "CPUExecutionProvider"
            ]
        )

        loaded_app.prepare(
            ctx_id=0,
            det_size=(320, 320)
        )

        student_embeddings = loaded_embeddings
        face_app = loaded_app

        logging.info(
            "Face recognition service initialized with %d students.",
            len(student_embeddings)
        )


def cosine_similarity(embedding1, embedding2):

    embedding1 = np.asarray(embedding1, dtype=np.float32)
    embedding2 = np.asarray(embedding2, dtype=np.float32)

    if embedding1.shape != embedding2.shape:
        return 0.0

    denominator = (
        np.linalg.norm(embedding1) *
        np.linalg.norm(embedding2)
    )

    if denominator == 0:
        return 0.0

    return float(
        np.dot(embedding1, embedding2) / denominator
    )




def recognize_frame(frame):
    """
    Recognize faces in an OpenCV BGR frame.
    Returns recognized and unknown faces with bounding boxes.
    """

    if (
        not isinstance(frame, np.ndarray)
        or frame.size == 0
        or frame.ndim != 3
        or frame.shape[2] != 3
    ):
        raise ValueError("A valid BGR image frame is required.")

    initialize_service()

    detected_faces = face_app.get(frame)

    results = []

    height, width = frame.shape[:2]

    # Initial filtering settings. Tune after testing with multiple people.
    MIN_FACE_WIDTH = 80
    MIN_FACE_HEIGHT = 80
    MIN_DETECTION_SCORE = 0.65

    for face in detected_faces:

        # Check detector quality.
        detection_score = float(
            getattr(face, "det_score", 1.0)
        )

        if detection_score < MIN_DETECTION_SCORE:
            continue

        # Extract and validate bounding box.
        bbox = np.asarray(face.bbox, dtype=np.float32)

        if bbox.shape != (4,) or not np.all(np.isfinite(bbox)):
            continue

        x1, y1, x2, y2 = bbox.tolist()

        # Clip coordinates to image dimensions.
        x1 = max(0, min(int(round(x1)), width))
        y1 = max(0, min(int(round(y1)), height))
        x2 = max(0, min(int(round(x2)), width))
        y2 = max(0, min(int(round(y2)), height))

        face_width = x2 - x1
        face_height = y2 - y1

        # Ignore very small detections.
        if (
            face_width < MIN_FACE_WIDTH
            or face_height < MIN_FACE_HEIGHT
        ):
            continue

        face_box = [x1, y1, x2, y2]

        query_embedding = face.normed_embedding

        best_student = None
        best_score = -1.0

        for student_id, student_data in student_embeddings.items():

            stored_embeddings = student_data.get("embeddings", [])

            scores = [
                cosine_similarity(query_embedding, stored)
                for stored in stored_embeddings
            ]

            if not scores:
                continue

            top_scores = sorted(scores, reverse=True)[:3]
            student_score = float(np.mean(top_scores))

            if student_score > best_score:
                best_score = student_score

                best_student = {
                    "student_id": student_id,
                    "name": student_data.get(
                        "student_name", "Unknown"
                    )
                }

        if (
            best_student is not None
            and best_score >= SIMILARITY_THRESHOLD
        ):
            results.append({
                "status": "recognized",
                "student_id": best_student["student_id"],
                "name": best_student["name"],
                "similarity": round(best_score, 4),
                "detection_score": round(detection_score, 4),
                "bbox": face_box
            })

        else:
            results.append({
                "status": "unknown",
                "student_id": None,
                "name": "Unknown",
                "similarity": round(max(best_score, 0), 4),
                "detection_score": round(detection_score, 4),
                "bbox": face_box
            })

    return results
