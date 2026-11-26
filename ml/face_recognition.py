
import cv2
import numpy as np
import json
import os
from pathlib import Path
from insightface.app import FaceAnalysis


# ==========================================
# CONFIGURATION
# ==========================================

MODEL_NAME = "buffalo_l"

PROVIDERS = [
    "DmlExecutionProvider",
    "CPUExecutionProvider"
]

DETECTION_SIZE = (320, 320)

DATA_DIR = Path("data")
ENROLLMENT_FILE = DATA_DIR / "face_embeddings.json"

# Initial threshold only; must be calibrated on consented test data.
SIMILARITY_THRESHOLD = 0.45


# ==========================================
# INITIALIZE INSIGHTFACE
# ==========================================

def initialize_model():

    print("Loading InsightFace model...")

    app = FaceAnalysis(
        name=MODEL_NAME,
        providers=PROVIDERS
    )

    app.prepare(
        ctx_id=0,
        det_size=DETECTION_SIZE
    )

    print("Face model initialized.")

    return app


# ==========================================
# EMBEDDING UTILITIES
# ==========================================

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

    return float(np.dot(embedding1, embedding2))


# ==========================================
# LOAD ENROLLED STUDENTS
# ==========================================

def load_enrollments():

    DATA_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    if not ENROLLMENT_FILE.exists():
        return {}

    with open(
        ENROLLMENT_FILE,
        "r",
        encoding="utf-8"
    ) as file:

        data = json.load(file)

    return data


# ==========================================
# SAVE ENROLLMENTS
# ==========================================

def save_enrollments(data):

    DATA_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    temporary_file = ENROLLMENT_FILE.with_suffix(".tmp")

    with open(
        temporary_file,
        "w",
        encoding="utf-8"
    ) as file:

        json.dump(
            data,
            file,
            indent=4
        )

    os.replace(
        temporary_file,
        ENROLLMENT_FILE
    )


# ==========================================
# REGISTER A STUDENT
# ==========================================

def register_student(app, student_id, student_name):

    print(f"\nRegistration started for {student_name}")

    cap = cv2.VideoCapture(0, cv2.CAP_DSHOW)

    if not cap.isOpened():

        print("Unable to open webcam.")
        return

    print("Look at the camera.")
    print("Press SPACE to capture your face.")
    print("Press Q to cancel.")

    try:

        while True:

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
                "SPACE: Capture | Q: Cancel",
                (15, 30),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.6,
                (0, 255, 255),
                2
            )

            cv2.imshow(
                "Student Face Enrollment",
                preview
            )

            key = cv2.waitKey(1) & 0xFF

            if key == ord("q"):
                print("Registration cancelled.")
                break

            if key == 32:

                if len(faces) != 1:

                    print(
                        "Please ensure exactly one face "
                        "is visible."
                    )

                    continue

                embedding = normalize_embedding(
                    faces[0].normed_embedding
                )

                enrollments = load_enrollments()

                if student_id in enrollments:

                    print("Student already enrolled.")
                    continue

                enrollments[student_id] = {
                    "student_name": student_name,
                    "embedding": embedding.tolist()
                }

                save_enrollments(enrollments)

                print(
                    f"Successfully enrolled {student_name}."
                )

                break

    finally:

        cap.release()
        cv2.destroyAllWindows()


# ==========================================
# RECOGNIZE A FACE
# ==========================================

def recognize_face(app, frame, enrollments):

    faces = app.get(frame)

    results = []

    for face in faces:

        query_embedding = normalize_embedding(
            face.normed_embedding
        )

        best_match = None
        best_score = -1.0

        for student_id, student_data in enrollments.items():

            stored_embedding = np.asarray(
                student_data["embedding"],
                dtype=np.float32
            )

            score = cosine_similarity(
                query_embedding,
                stored_embedding
            )

            if score > best_score:

                best_score = score
                best_match = student_id

        if (
            best_match is not None
            and best_score >= SIMILARITY_THRESHOLD
        ):

            student_name = enrollments[
                best_match
            ]["student_name"]

            identity = f"{student_name} ({best_match})"

        else:

            identity = "Unknown"

        results.append({
            "bbox": face.bbox.astype(int).tolist(),
            "identity": identity,
            "similarity": best_score
        })

    return results


# ==========================================
# LIVE RECOGNITION
# ==========================================

def live_recognition(app):

    enrollments = load_enrollments()

    if not enrollments:

        print("No enrolled students found.")
        print("Register a student first.")
        return

    cap = cv2.VideoCapture(0, cv2.CAP_DSHOW)

    if not cap.isOpened():

        print("Unable to open webcam.")
        return

    print("\nLive recognition started.")
    print("Press Q to exit.")

    try:

        while True:

            ret, frame = cap.read()

            if not ret:
                break

            results = recognize_face(
                app,
                frame,
                enrollments
            )

            for result in results:

                x1, y1, x2, y2 = result["bbox"]

                identity = result["identity"]

                cv2.rectangle(
                    frame,
                    (x1, y1),
                    (x2, y2),
                    (0, 255, 0) if identity != "Unknown"
                    else (0, 0, 255),
                    2
                )

                cv2.putText(
                    frame,
                    identity,
                    (x1, max(y1 - 10, 20)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.65,
                    (0, 255, 0) if identity != "Unknown"
                    else (0, 0, 255),
                    2
                )

            cv2.imshow(
                "Smart Attendance - Face Recognition",
                frame
            )

            key = cv2.waitKey(10) & 0xFF

            if key == ord("q") or key == ord("Q") or key == 27:
                print("Closing face recognition window...")
                break

    finally:

        cap.release()
        cv2.destroyAllWindows()


# ==========================================
# MAIN MENU
# ==========================================

def main():

    app = initialize_model()

    while True:

        print("\n================================")
        print(" SMART ATTENDANCE - FACE SYSTEM")
        print("================================")
        print("1. Register student")
        print("2. Start face recognition")
        print("3. Exit")

        choice = input("\nEnter your choice: ").strip()

        if choice == "1":

            student_id = input(
                "Enter student ID: "
            ).strip()

            student_name = input(
                "Enter student name: "
            ).strip()

            if not student_id or not student_name:

                print("Student ID and name are required.")
                continue

            register_student(
                app,
                student_id,
                student_name
            )

        elif choice == "2":

            live_recognition(app)

        elif choice == "3":

            print("Exiting face recognition system.")
            break

        else:

            print("Invalid choice. Try again.")


if __name__ == "__main__":

    main()
