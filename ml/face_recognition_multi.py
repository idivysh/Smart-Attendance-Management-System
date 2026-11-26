
import cv2
import json
import time
import numpy as np
import onnxruntime as ort

from pathlib import Path
from insightface.app import FaceAnalysis


# ==================================================
# CONFIGURATION
# ==================================================

MODEL_NAME = "buffalo_l"

PROVIDERS = [
    "DmlExecutionProvider",
    "CPUExecutionProvider"
]

DETECTION_SIZE = (320, 320)

CAMERA_INDEX = 0

REQUIRED_SAMPLES = 10

# Initial experimental threshold, not production validated.
SIMILARITY_THRESHOLD = 0.45

DATA_DIR = Path("data")
DATABASE_FILE = DATA_DIR / "face_embeddings_multi.json"


# ==================================================
# INITIALIZE MODEL
# ==================================================

def initialize_model():

    print("\nChecking ONNX Runtime...")

    available = ort.get_available_providers()

    print("Available providers:", available)

    if "DmlExecutionProvider" not in available:
        raise RuntimeError("DirectML is unavailable.")

    app = FaceAnalysis(
        name=MODEL_NAME,
        providers=PROVIDERS
    )

    app.prepare(
        ctx_id=0,
        det_size=DETECTION_SIZE
    )

    print("InsightFace initialized successfully.")

    return app


# ==================================================
# DATABASE FUNCTIONS
# ==================================================

def load_database():

    DATA_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    if not DATABASE_FILE.exists():
        return {}

    with open(
        DATABASE_FILE,
        "r",
        encoding="utf-8"
    ) as file:

        return json.load(file)


def save_database(database):

    DATA_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    temporary_file = DATABASE_FILE.with_suffix(".tmp")

    with open(
        temporary_file,
        "w",
        encoding="utf-8"
    ) as file:

        json.dump(
            database,
            file,
            indent=4
        )

    temporary_file.replace(DATABASE_FILE)


# ==================================================
# EMBEDDING FUNCTIONS
# ==================================================

def normalize_embedding(embedding):

    embedding = np.asarray(
        embedding,
        dtype=np.float32
    )

    norm = np.linalg.norm(embedding)

    if norm == 0:
        raise ValueError("Invalid face embedding.")

    return embedding / norm


def cosine_similarity(embedding1, embedding2):

    embedding1 = normalize_embedding(embedding1)

    embedding2 = normalize_embedding(embedding2)

    return float(
        np.dot(embedding1, embedding2)
    )


# ==================================================
# STUDENT ENROLLMENT
# ==================================================

def register_student(app):

    student_id = input(
        "\nEnter Student ID: "
    ).strip()

    student_name = input(
        "Enter Student Name: "
    ).strip()

    if not student_id or not student_name:

        print("Student ID and name are required.")
        return

    consent = input(
        "Has the student explicitly consented to biometric "
        "enrollment? (yes/no): "
    ).strip().lower()

    if consent != "yes":

        print("Enrollment cancelled: consent not provided.")
        return

    database = load_database()

    if student_id in database:

        print("Student already enrolled.")
        return

    cap = cv2.VideoCapture(
        CAMERA_INDEX,
        cv2.CAP_DSHOW
    )

    if not cap.isOpened():

        print("Could not open webcam.")
        return

    embeddings = []

    print("\nEnrollment started.")
    print("Look naturally at the camera.")
    print("Press SPACE to capture a sample.")
    print("Press Q to cancel.")
    print(f"Required samples: {REQUIRED_SAMPLES}")

    try:

        while len(embeddings) < REQUIRED_SAMPLES:

            ret, frame = cap.read()

            if not ret:
                break

            faces = app.get(frame)

            preview = frame.copy()

            for face in faces:

                x1, y1, x2, y2 = map(
                    int,
                    face.bbox
                )

                cv2.rectangle(
                    preview,
                    (x1, y1),
                    (x2, y2),
                    (0, 255, 0),
                    2
                )

            cv2.putText(
                preview,
                f"Samples: {len(embeddings)}/{REQUIRED_SAMPLES}",
                (15, 30),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.7,
                (0, 255, 255),
                2
            )

            cv2.putText(
                preview,
                "SPACE: Capture | Q: Cancel",
                (15, 60),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.6,
                (0, 255, 255),
                2
            )

            cv2.imshow(
                "Multi-Sample Enrollment",
                preview
            )

            key = cv2.waitKey(1) & 0xFF

            if key in (ord("q"), ord("Q"), 27):

                print("Enrollment cancelled.")
                return

            if key == 32:

                if len(faces) != 1:

                    print(
                        "Exactly one face must be visible."
                    )

                    continue

                embedding = normalize_embedding(
                    faces[0].normed_embedding
                )

                embeddings.append(
                    embedding.tolist()
                )

                print(
                    f"Sample {len(embeddings)}/"
                    f"{REQUIRED_SAMPLES} captured."
                )

                time.sleep(0.25)

        if len(embeddings) == REQUIRED_SAMPLES:

            database[student_id] = {
                "student_name": student_name,
                "embeddings": embeddings
            }

            save_database(database)

            print(
                f"\nSuccessfully enrolled {student_name}."
            )

    finally:

        cap.release()
        cv2.destroyAllWindows()


# ==================================================
# FACE RECOGNITION
# ==================================================

def recognize_faces(app, frame, database):

    faces = app.get(frame)

    results = []

    for face in faces:

        query_embedding = normalize_embedding(
            face.normed_embedding
        )

        best_student = None

        best_score = -1.0

        for student_id, student_data in database.items():

            student_embeddings = student_data["embeddings"]

            # Compare against all samples for this student.
            scores = [
                cosine_similarity(
                    query_embedding,
                    stored_embedding
                )
                for stored_embedding in student_embeddings
            ]

            # Mean of top 3 scores reduces dependence
            # on a single unusually high comparison.
            top_scores = sorted(
                scores,
                reverse=True
            )[:3]

            student_score = float(
                np.mean(top_scores)
            )

            if student_score > best_score:

                best_score = student_score

                best_student = student_id

        if (
            best_student is not None
            and best_score >= SIMILARITY_THRESHOLD
        ):

            name = database[
                best_student
            ]["student_name"]

            identity = f"{name} ({best_student})"

        else:

            identity = "Unknown"

        results.append({

            "bbox": face.bbox.astype(int).tolist(),

            "identity": identity,

            "similarity": best_score

        })

    return results


# ==================================================
# LIVE RECOGNITION
# ==================================================

def live_recognition(app):

    database = load_database()

    if not database:

        print("No enrolled students found.")
        return

    cap = cv2.VideoCapture(
        CAMERA_INDEX,
        cv2.CAP_DSHOW
    )

    if not cap.isOpened():

        print("Could not open webcam.")
        return

    print("\nLive recognition started.")
    print("Press Q or ESC to exit.")

    try:

        while True:

            ret, frame = cap.read()

            if not ret:
                break

            results = recognize_faces(
                app,
                frame,
                database
            )

            for result in results:

                x1, y1, x2, y2 = result["bbox"]

                identity = result["identity"]

                color = (
                    (0, 255, 0)
                    if identity != "Unknown"
                    else (0, 0, 255)
                )

                cv2.rectangle(
                    frame,
                    (x1, y1),
                    (x2, y2),
                    color,
                    2
                )

                cv2.putText(
                    frame,
                    identity,
                    (x1, max(y1 - 10, 20)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.65,
                    color,
                    2
                )

                cv2.putText(
                    frame,
                    f"Similarity: {result['similarity']:.3f}",
                    (x1, y2 + 25),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.5,
                    color,
                    1
                )

            cv2.imshow(
                "Multi-Sample Face Recognition",
                frame
            )

            key = cv2.waitKey(1) & 0xFF

            if key in (ord("q"), ord("Q"), 27):
                break

    finally:

        cap.release()
        cv2.destroyAllWindows()

        print("Recognition camera closed.")


# ==================================================
# MAIN MENU
# ==================================================

def main():

    app = initialize_model()

    while True:

        print("\n====================================")
        print(" SMART ATTENDANCE - MULTI-SAMPLE ML")
        print("====================================")
        print("1. Register new student")
        print("2. Start face recognition")
        print("3. View enrolled students")
        print("4. Exit")

        choice = input(
            "\nEnter your choice: "
        ).strip()

        if choice == "1":

            register_student(app)

        elif choice == "2":

            live_recognition(app)

        elif choice == "3":

            database = load_database()

            print("\nEnrolled students:")

            if not database:
                print("No students enrolled.")

            for student_id, student_data in database.items():

                print(
                    f"{student_id} - "
                    f"{student_data['student_name']} - "
                    f"{len(student_data['embeddings'])} samples"
                )

        elif choice == "4":

            print("Exiting system.")
            break

        else:

            print("Invalid choice.")


if __name__ == "__main__":

    main()
