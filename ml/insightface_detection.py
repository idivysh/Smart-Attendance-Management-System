
import cv2
import time
import threading
import onnxruntime as ort
from insightface.app import FaceAnalysis


# ==================================================
# CONFIGURATION
# ==================================================

CAMERA_INDEX = 0

CAMERA_WIDTH = 640
CAMERA_HEIGHT = 480

DETECTION_SIZE = (320, 320)

# Run AI detection once every 3 frames
PROCESS_EVERY_N_FRAMES = 3

PROVIDERS = [
    "DmlExecutionProvider",
    "CPUExecutionProvider"
]


# ==================================================
# CAMERA THREAD
# ==================================================

class Camera:

    def __init__(self, camera_index=0):

        self.cap = cv2.VideoCapture(
            camera_index,
            cv2.CAP_DSHOW
        )

        self.cap.set(
            cv2.CAP_PROP_FRAME_WIDTH,
            CAMERA_WIDTH
        )

        self.cap.set(
            cv2.CAP_PROP_FRAME_HEIGHT,
            CAMERA_HEIGHT
        )

        self.lock = threading.Lock()
        self.frame = None
        self.running = True

        self.thread = threading.Thread(
            target=self.update,
            daemon=True
        )

        self.thread.start()

    def update(self):

        while self.running:

            ret, frame = self.cap.read()

            if ret:

                with self.lock:
                    self.frame = frame

    def read(self):

        with self.lock:

            if self.frame is None:
                return None

            return self.frame.copy()

    def release(self):

        self.running = False

        self.thread.join(timeout=2)

        self.cap.release()


# ==================================================
# INITIALIZE INSIGHTFACE
# ==================================================

def initialize_face_model():

    print("\nChecking ONNX Runtime...")

    available = ort.get_available_providers()

    print("ONNX Runtime version:", ort.__version__)

    print("Available providers:", available)

    if "DmlExecutionProvider" not in available:

        raise RuntimeError(
            "DirectML provider is unavailable. "
            "Activate venv-dml and check installation."
        )

    print("\nLoading InsightFace buffalo_l model...")

    app = FaceAnalysis(
        name="buffalo_l",
        providers=PROVIDERS
    )

    app.prepare(
        ctx_id=0,
        det_size=DETECTION_SIZE
    )

    print("\nInsightFace initialized successfully!")

    return app


# ==================================================
# MAIN FUNCTION
# ==================================================

def main():

    app = initialize_face_model()

    print("\nStarting webcam...")

    camera = Camera(CAMERA_INDEX)

    if not camera.cap.isOpened():

        print("ERROR: Webcam could not be opened.")

        camera.release()

        return

    print("\n====================================")
    print(" SMART ATTENDANCE - GPU DETECTION")
    print("====================================")
    print("GPU Provider: DirectML")
    print("Detection Size:", DETECTION_SIZE)
    print("Press Q to exit.")
    print("====================================\n")

    frame_count = 0

    detected_boxes = []

    # Display FPS
    display_fps = 0
    previous_time = time.perf_counter()

    # AI inference metrics
    inference_ms = 0
    detection_fps = 0

    # Average inference time
    inference_times = []

    try:

        while True:

            frame = camera.read()

            if frame is None:

                time.sleep(0.005)

                continue

            frame_count += 1

            # ======================================
            # FACE DETECTION
            # ======================================

            if frame_count % PROCESS_EVERY_N_FRAMES == 0:

                inference_start = time.perf_counter()

                faces = app.get(frame)

                inference_end = time.perf_counter()

                inference_ms = (
                    inference_end - inference_start
                ) * 1000

                detection_fps = (
                    1000 / inference_ms
                    if inference_ms > 0
                    else 0
                )

                inference_times.append(inference_ms)

                # Keep the latest 30 measurements
                if len(inference_times) > 30:

                    inference_times.pop(0)

                detected_boxes = []

                for face in faces:

                    x1, y1, x2, y2 = map(
                        int,
                        face.bbox
                    )

                    detected_boxes.append(
                        (x1, y1, x2, y2)
                    )

            # ======================================
            # DRAW FACE BOUNDING BOXES
            # ======================================

            for x1, y1, x2, y2 in detected_boxes:

                cv2.rectangle(
                    frame,
                    (x1, y1),
                    (x2, y2),
                    (0, 255, 0),
                    2
                )

                cv2.putText(
                    frame,
                    "Face Detected",
                    (x1, max(y1 - 10, 20)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.7,
                    (0, 255, 0),
                    2
                )

            # ======================================
            # DISPLAY FPS CALCULATION
            # ======================================

            current_time = time.perf_counter()

            elapsed = current_time - previous_time

            if elapsed > 0:

                instant_fps = 1 / elapsed

                display_fps = (
                    0.9 * display_fps
                    + 0.1 * instant_fps
                )

            previous_time = current_time

            # Average inference time
            average_inference_ms = (
                sum(inference_times) / len(inference_times)
                if inference_times
                else 0
            )

            # ======================================
            # DISPLAY PERFORMANCE METRICS
            # ======================================

            cv2.putText(
                frame,
                f"Display FPS: {display_fps:.1f}",
                (15, 30),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.7,
                (0, 255, 255),
                2
            )

            cv2.putText(
                frame,
                f"Faces: {len(detected_boxes)}",
                (15, 60),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.7,
                (0, 255, 255),
                2
            )

            cv2.putText(
                frame,
                f"Inference: {inference_ms:.1f} ms",
                (15, 90),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.7,
                (255, 255, 0),
                2
            )

            cv2.putText(
                frame,
                f"Detection FPS: {detection_fps:.1f}",
                (15, 120),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.7,
                (255, 255, 0),
                2
            )

            cv2.putText(
                frame,
                f"Average: {average_inference_ms:.1f} ms",
                (15, 150),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.7,
                (255, 255, 0),
                2
            )

            # ======================================
            # DISPLAY VIDEO
            # ======================================

            cv2.imshow(
                "Smart Attendance - DirectML",
                frame
            )

            if cv2.waitKey(1) & 0xFF == ord("q"):

                break

    except KeyboardInterrupt:

        print("\nStopping webcam...")

    finally:

        camera.release()

        cv2.destroyAllWindows()

        print("\nCamera closed successfully.")

        if inference_times:

            print("\n========== PERFORMANCE REPORT ==========")

            print(
                f"Average inference time: "
                f"{sum(inference_times) / len(inference_times):.2f} ms"
            )

            print(
                f"Minimum inference time: "
                f"{min(inference_times):.2f} ms"
            )

            print(
                f"Maximum inference time: "
                f"{max(inference_times):.2f} ms"
            )

            print(
                f"Average detection FPS: "
                f"{1000 / (sum(inference_times) / len(inference_times)):.2f}"
            )

            print("=========================================")


# ==================================================
# PROGRAM ENTRY POINT
# ==================================================

if __name__ == "__main__":

    main()
