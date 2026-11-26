
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:5000";

type Session = {
  session_id: string;
  session_name?: string;
  class_name: string;
  session_date: string;
  status: string;
};

type RecognitionResult = {
  student_id?: string | null;
  name?: string;
  similarity?: number;
  confidence?: number;
  queue_id?: string;
  review_status?: string;
  status?: string;
  message?: string;
  bbox?: [number, number, number, number];
  attendance_status?: string;
  class_name?: string;
  marked_by?: string;
};

type ApiResponse = {
  status?: string;
  message?: string;
  data?: unknown;
  results?: unknown;
  faces?: unknown;
  recognized_faces?: unknown;
  [key: string]: unknown;
};

const navigation = [
  { label: "Dashboard", href: "/", icon: "▦" },
  { label: "Students", href: "/students", icon: "♙" },
  { label: "Attendance Sessions", href: "/attendance", icon: "✓" },
  { label: "AI Face Recognition", href: "/recognition", icon: "◎" },
  { label: "Recognition Review", href: "/reviews", icon: "▣" },
  { label: "Analytics & Reports", href: "/analytics", icon: "▥" },
  { label: "Settings", href: "/settings", icon: "⚙" },
];

const TEST_SESSION_NAMES = [
  "arcface recognition test",
  "transaction approval test",
  "session closure test",
  "backend testing",
  "face recognition test",
  "recognition rejection test",
  "integration test session",
  "recognition integration test",
];

function isTeacherSession(session: Session) {
  const name = (session.session_name || "").trim().toLowerCase();
  return !TEST_SESSION_NAMES.includes(name);
}

async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(`${API_BASE}${endpoint}`, options);

  let payload: unknown;

  try {
    payload = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }

  if (!response.ok) {
    const errorPayload = payload as { message?: string; error?: string };

    throw new Error(
      errorPayload.message ||
        errorPayload.error ||
        `Request failed (${response.status}).`
    );
  }

  return payload as T;
}

function extractResults(payload: ApiResponse): RecognitionResult[] {
  const data =
    payload.data && typeof payload.data === "object"
      ? (payload.data as Record<string, unknown>)
      : undefined;

  const possibleValues = [
    payload.faces,
    payload.recognized_faces,
    payload.results,
    payload.data,
    data?.faces,
    data?.recognized_faces,
    data?.results,
  ];

  for (const value of possibleValues) {
    if (Array.isArray(value)) {
      return value as RecognitionResult[];
    }
  }

  if (data) {
    if (
      data.student_id ||
      data.name ||
      data.similarity !== undefined
    ) {
      return [data as RecognitionResult];
    }
  }

  if (payload.student_id || payload.name) {
    return [payload as RecognitionResult];
  }

  return [];
}

function formatSimilarity(result: RecognitionResult) {
  const value = result.similarity ?? result.confidence;

  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "Not provided";
  }

  return `${(value * 100).toFixed(1)}%`;
}


function smoothFaceResults(
  current: RecognitionResult[],
  previous: RecognitionResult[]
): RecognitionResult[] {
  const usedPrevious = new Set<number>();

  return current.map((face, index) => {
    if (!face.bbox) return face;

    const [x1, y1, x2, y2] = face.bbox;

    // Match known students by student ID.
    let matchIndex = face.student_id
      ? previous.findIndex(
          (old, i) =>
            !usedPrevious.has(i) &&
            old.student_id === face.student_id &&
            old.bbox
        )
      : -1;

    // For unknown faces, match the closest previous face box.
    if (!face.student_id) {
      let closestDistance = Infinity;

      previous.forEach((old, i) => {
        if (usedPrevious.has(i) || !old.bbox || old.student_id) return;

        const oldCenterX = (old.bbox[0] + old.bbox[2]) / 2;
        const oldCenterY = (old.bbox[1] + old.bbox[3]) / 2;

        const newCenterX = (x1 + x2) / 2;
        const newCenterY = (y1 + y2) / 2;

        const distance = Math.hypot(
          newCenterX - oldCenterX,
          newCenterY - oldCenterY
        );

        if (distance < closestDistance && distance < 250) {
          closestDistance = distance;
          matchIndex = i;
        }
      });
    }

    if (matchIndex === -1) return face;

    usedPrevious.add(matchIndex);

    const oldBox = previous[matchIndex].bbox!;

    // Smooth 65% new position + 35% previous position.
    const smooth = (newValue: number, oldValue: number) =>
      Math.round(newValue * 0.65 + oldValue * 0.35);

    return {
      ...face,
      bbox: [
        smooth(x1, oldBox[0]),
        smooth(y1, oldBox[1]),
        smooth(x2, oldBox[2]),
        smooth(y2, oldBox[3]),
      ],
    };
  });
}

export default function RecognitionPage() {
  const scanInFlightRef = useRef(false);
  const previousCameraResultsRef = useRef<RecognitionResult[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);

  const [sessions, setSessions] = useState<Session[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState("");

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");

  const [results, setResults] = useState<RecognitionResult[]>([]);
  const [serverMessage, setServerMessage] = useState("");

  const [loadingSessions, setLoadingSessions] = useState(true);
  const [recognizing, setRecognizing] = useState(false);

  const [cameraOn, setCameraOn] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [cameraResults, setCameraResults] = useState<RecognitionResult[]>([]);

  const selectedSession = useMemo(
    () => sessions.find((item) => item.session_id === selectedSessionId),
    [sessions, selectedSessionId]
  );

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    setError("");

    try {
      const response = await apiRequest<{
        data?: Session[];
        sessions?: Session[];
      }>("/api/attendance/sessions");

      const sessionList = Array.isArray(response)
        ? (response as unknown as Session[])
        : response.sessions || response.data || [];

      const activeSessions = sessionList.filter(
        (session) =>
          session.status === "active" && isTeacherSession(session)
      );

      setSessions(activeSessions);

      setSelectedSessionId((current) => {
        if (
          current &&
          activeSessions.some(
            (session) => session.session_id === current
          )
        ) {
          return current;
        }

        return activeSessions[0]?.session_id || "";
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load attendance sessions."
      );
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  // Release the image preview URL when it changes or the page unmounts.
  useEffect(() => {
    return () => {
      if (imagePreview) {
        URL.revokeObjectURL(imagePreview);
      }
    };
  }, [imagePreview]);

  // Always stop the camera when leaving this page.
  useEffect(() => {
    return () => {
      cameraStreamRef.current?.getTracks().forEach((track) => {
        track.stop();
      });
      cameraStreamRef.current = null;
    };
  }, []);

  // Automatically scan webcam frames while the camera is active.
useEffect(() => {
  if (!cameraOn || !selectedSessionId) return;

  let cancelled = false;

  const scanFrame = async () => {
    const video = videoRef.current;

    if (
      cancelled ||
      !video ||
      video.readyState < 2 ||
      !video.videoWidth ||
      scanInFlightRef.current
    ) {
      return;
    }

    scanInFlightRef.current = true;

    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;

      const context = canvas.getContext("2d");
      if (!context) return;

      context.drawImage(video, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, "image/jpeg", 0.85);
      });

      if (!blob || cancelled) return;

      const formData = new FormData();
      formData.append("session_id", selectedSessionId);
      formData.append(
        "image",
        new File([blob], "live-scan.jpg", {
          type: "image/jpeg",
        })
      );

      const response = await apiRequest<ApiResponse>(
        "/api/recognition/",
        {
          method: "POST",
          body: formData,
        }
      );

      if (cancelled) return;

      const detected = extractResults(response);

      const trackedResults = smoothFaceResults(
        detected,
        previousCameraResultsRef.current
      );

      previousCameraResultsRef.current = trackedResults;

      setCameraResults(trackedResults);
      setResults(detected);
      setServerMessage(response.message || "");
      setError("");
    } catch (err) {
      if (!cancelled) {
        setError(
          err instanceof Error
            ? err.message
            : "Automatic face recognition failed."
        );
      }
    } finally {
      scanInFlightRef.current = false;
    }
  };

  void scanFrame();

  const intervalId = window.setInterval(() => {
    void scanFrame();
  }, 900);

  return () => {
    cancelled = true;
    window.clearInterval(intervalId);
  };
}, [cameraOn, selectedSessionId]);

  const handleImageChange = (file?: File) => {
    setError("");
    setSuccess("");
    setResults([]);
    setServerMessage("");

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Please select a valid image file.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError("Image size must be 10 MB or less.");
      return;
    }

    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const clearImage = () => {
    setImageFile(null);
    setImagePreview("");
    setResults([]);
    setServerMessage("");
    setError("");
    setSuccess("");

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const startCamera = async () => {
    setError("");
    setSuccess("");

    if (!selectedSessionId) {
      setError("Please select an active attendance session first.");
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        "Camera access is unavailable. Use localhost or a secure HTTPS connection."
      );
      return;
    }

    if (cameraStreamRef.current) {
      return;
    }

    setCameraStarting(true);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      cameraStreamRef.current = stream;

      const video = videoRef.current;

      if (!video) {
        stream.getTracks().forEach((track) => track.stop());
        cameraStreamRef.current = null;
        throw new Error("Camera preview element is unavailable.");
      }

      video.srcObject = stream;
      await video.play();

      setCameraOn(true);
    } catch (err) {
      cameraStreamRef.current?.getTracks().forEach((track) => {
        track.stop();
      });
      cameraStreamRef.current = null;

      const message =
        err instanceof Error ? err.message : "Unable to access the camera.";

      if (
        message.toLowerCase().includes("notallowed") ||
        message.toLowerCase().includes("permission")
      ) {
        setError(
          "Camera permission was denied. Allow camera access in your browser settings."
        );
      } else if (
        message.toLowerCase().includes("notfound") ||
        message.toLowerCase().includes("devices")
      ) {
        setError("No camera was found on this device.");
      } else {
        setError(message);
      }
    } finally {
      setCameraStarting(false);
    }
  };

  const stopCamera = () => {
    cameraStreamRef.current?.getTracks().forEach((track) => {
      track.stop();
    });

    cameraStreamRef.current = null;

    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }

    previousCameraResultsRef.current = [];
    setCameraResults([]);

    setCameraOn(false);
  };

  const recognizeFace = async (fileOverride?: File) => {
    const selectedFile = fileOverride || imageFile;

    if (!selectedSessionId) {
      setError("Please select an active attendance session.");
      return;
    }

    if (!selectedFile) {
      setError("Please upload or capture an image first.");
      return;
    }

    setRecognizing(true);
    setError("");
    setSuccess("");
    setResults([]);
    setServerMessage("");

    try {
      const formData = new FormData();
      formData.append("session_id", selectedSessionId);
      formData.append("image", selectedFile);

      const response = await apiRequest<ApiResponse>(
        "/api/recognition/",
        {
          method: "POST",
          body: formData,
        }
      );

      const recognized = extractResults(response);

      setResults(recognized);

      if (fileOverride) {
        setCameraResults(recognized);
      } else {
        setCameraResults([]);
      }
      setServerMessage(response.message || "");

      if (recognized.length > 0) {
        setSuccess(
          "Recognition request completed. Review the matches before approving attendance."
        );
      } else {
        setServerMessage(
          response.message ||
            "No recognized face was returned. Check the image and try again."
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Face recognition failed. Please try again."
      );
    } finally {
      setRecognizing(false);
    }
  };

  const captureAndRecognize = () => {
    const video = videoRef.current;

    if (!video || video.readyState < 2 || !video.videoWidth) {
      setError("The camera is not ready. Please wait and try again.");
      return;
    }

    if (!selectedSessionId) {
      setError("Please select an active attendance session.");
      return;
    }

    if (recognizing) return;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const context = canvas.getContext("2d");

    if (!context) {
      setError("Unable to capture an image from the camera.");
      return;
    }

    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError("Unable to create the captured image.");
          return;
        }

        const capturedFile = new File(
          [blob],
          `webcam-capture-${Date.now()}.jpg`,
          { type: "image/jpeg" }
        );

        recognizeFace(capturedFile);
      },
      "image/jpeg",
      0.9
    );
  };

  const cameraVideo = videoRef.current;
  const cameraVideoWidth = cameraVideo?.videoWidth ?? 0;
  const cameraVideoHeight = cameraVideo?.videoHeight ?? 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">

      <section className="min-w-0 flex-1">
        {/* Header */}
        <header className="sticky top-0 z-30 flex h-20 items-center justify-between border-b border-slate-200 bg-white px-6 lg:px-10">
          <div>
            <h2 className="font-semibold text-slate-800">
              AI Face Recognition
            </h2>
            <p className="text-sm text-slate-400">
              Teacher workspace / Recognition
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-sm text-slate-500">Teacher</span>
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700">
              T
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-6 py-9 lg:px-10">
          {/* Page title */}
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-medium text-blue-600">
                Intelligent attendance
              </p>
              <h1 className="mt-1 text-3xl font-bold tracking-tight">
                AI Face Recognition
              </h1>
              <p className="mt-2 text-slate-500">
                Recognize enrolled students using image upload or a live camera.
              </p>
            </div>

            <button
              type="button"
              onClick={loadSessions}
              disabled={loadingSessions}
              className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <span className="inline-flex items-center gap-2">
                <img src="/assets/refresh-cw.svg" alt="" className="h-4 w-4" />
                Refresh sessions
              </span>
            </button>
          </div>

          {/* Alerts */}
          {error && (
            <div
              role="alert"
              className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {success && (
            <div
              role="status"
              className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"
            >
              {success}
            </div>
          )}

          <div className="mt-8 grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
            {/* Recognition workspace */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div>
                <h2 className="text-lg font-bold">
                  Recognition workspace
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Choose an active session, then use your camera or upload an image.
                </p>
              </div>

              {/* Session selection */}
              <label
                htmlFor="recognition-session"
                className="mb-2 mt-7 block text-sm font-semibold text-slate-700"
              >
                Active attendance session
              </label>

              <select
                id="recognition-session"
                value={selectedSessionId}
                onChange={(event) => {
                  stopCamera();
                  setSelectedSessionId(event.target.value);
                  setResults([]);
                  setSuccess("");
                  setError("");
                  setServerMessage("");
                }}
                disabled={loadingSessions}
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
              >
                <option value="">
                  {loadingSessions
                    ? "Loading sessions..."
                    : "Select an active session"}
                </option>

                {sessions.map((session) => (
                  <option
                    key={session.session_id}
                    value={session.session_id}
                  >
                    {session.session_name || "Attendance Session"} —{" "}
                    {session.class_name} ({session.session_date})
                  </option>
                ))}
              </select>

              {sessions.length === 0 && !loadingSessions && (
                <p className="mt-2 text-sm text-amber-700">
                  No active classroom sessions found. Create an active session
                  in Attendance Sessions first.
                </p>
              )}

              {selectedSession && (
                <div className="mt-3 rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-800">
                  <span className="font-semibold">Selected:</span>{" "}
                  {selectedSession.class_name} ·{" "}
                  {selectedSession.session_date}
                </div>
              )}

              {/* Live webcam */}
              <div className="mt-7">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-700">
                      Live Camera Recognition
                    </h3>
                    <p className="mt-1 text-sm text-slate-500">
                      Start the camera to automatically detect and recognize faces.
                    </p>
                  </div>

                  <span
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                      cameraOn
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {cameraOn ? "Camera active" : "Camera off"}
                  </span>
                </div>

                <div className="relative mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  className={`aspect-video w-full object-cover ${
                    cameraOn ? "block" : "hidden"
                  }`}
                />

                {cameraOn &&
                  cameraVideo &&
                  cameraVideoWidth > 0 &&
                  cameraVideoHeight > 0 &&
                  cameraResults.length > 0 && (
                    <svg
                      viewBox={`0 0 ${cameraVideoWidth} ${cameraVideoHeight}`}
                      preserveAspectRatio="xMidYMid slice"
                      className="pointer-events-none absolute inset-0 h-full w-full"
                    >
                      {cameraResults.map((result, index) => {
                        if (!result.bbox) return null;

                        const [x1, y1, x2, y2] = result.bbox;

                        const recognized = result.status !== "unknown";

                        

                        return (
                          <g key={`${result.student_id || "unknown"}-${index}`}>
                            <rect
                              x={x1}
                              y={y1}
                              style={{ transition: "all 250ms ease" }}
                              width={Math.max(0, x2 - x1)}
                              height={Math.max(0, y2 - y1)}
                              fill="none"
                              stroke={recognized ? "#22c55e" : "#ef4444"}
                              strokeWidth="6"
                            />

                            <rect
                              x={x1}
                              y={Math.max(0, y1 - 65)}
                              style={{ transition: "all 250ms ease" }}
                              width={Math.min(
                                Math.max(280, x2 - x1),
                                cameraVideoWidth - x1
                              )}
                              height="65"
                              rx="8"
                              fill={recognized ? "#15803d" : "#b91c1c"}
                            />

                            <text
                              x={x1 + 12}
                              y={Math.max(25, y1 - 38)}
                              fill="white"
                              style={{ transition: "all 250ms ease" }}
                              fontSize="25"
                              fontWeight="bold"
                            >
                              {result.name || "Unknown Face"}
                            </text>

                            <text
                              x={x1 + 12}
                              y={Math.max(50, y1 - 12)}
                              fill="white"
                              style={{ transition: "all 250ms ease" }}
                              fontSize="18"
                              fontWeight="bold"
                            >
                              {recognized
                              ? result.attendance_status === "present"
                                ? result.status === "already_marked"
                                  ? "ALREADY MARKED PRESENT"
                                  : "MARKED PRESENT"
                                : "RECOGNIZED"
                              : "UNKNOWN FACE"}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  )}

                {!cameraOn && (
                  <div className="flex aspect-video flex-col items-center justify-center px-5 text-center text-white">
                    <img src="/assets/camera.svg" alt="" className="h-12 w-12" />
                    <p className="mt-3 font-semibold">Camera preview</p>
                    <p className="mt-1 text-sm text-slate-300">
                      Start your camera to see the live preview.
                    </p>
                  </div>
                )}
              </div>

                <div className="mt-4 flex flex-wrap gap-3">
                  {!cameraOn ? (
                    <button
                      type="button"
                      onClick={startCamera}
                      disabled={
                        cameraStarting ||
                        !selectedSessionId ||
                        loadingSessions
                      }
                      className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {cameraStarting ? "Starting camera..." : "Start Auto Attendance"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="rounded-xl border border-red-200 bg-red-50 px-5 py-3 text-sm font-semibold text-red-700 hover:bg-red-100"
                    >
                      Stop Camera
                    </button>
                  )}
                </div>

                <p className="mt-3 text-xs leading-5 text-slate-500">
                  The camera continuously scans frames while active. Recognized
                  students are matched against the selected attendance session.
                </p>
              </div>

              {/* Image upload */}
              <div className="mt-8 border-t border-slate-100 pt-7">
                <h3 className="text-sm font-semibold text-slate-700">
                  Or upload a classroom image
                </h3>

                <div
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    handleImageChange(event.dataTransfer.files?.[0]);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-3 flex min-h-48 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-5 py-8 text-center transition hover:border-blue-400 hover:bg-blue-50/40"
                >
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-100">
                    <img src="/assets/upload.svg" alt="" className="h-7 w-7" />
                  </div>

                  <p className="mt-4 font-semibold text-slate-800">
                    Click to upload or drag and drop
                  </p>

                  <p className="mt-2 text-sm text-slate-500">
                    JPG, PNG or other supported image formats · Maximum 10 MB
                  </p>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(event) =>
                      handleImageChange(event.target.files?.[0])
                    }
                  />
                </div>
              </div>

              {imagePreview && (
                <div className="mt-5 overflow-hidden rounded-2xl border border-slate-200">
                  <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800">
                        Image preview
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {imageFile?.name}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={clearImage}
                      className="ml-3 text-sm font-semibold text-red-600 hover:text-red-700"
                    >
                      Remove
                    </button>
                  </div>

                  <div className="flex max-h-96 justify-center bg-slate-100 p-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imagePreview}
                      alt="Uploaded recognition preview"
                      className="max-h-80 max-w-full rounded-lg object-contain"
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => recognizeFace()}
                disabled={
                  recognizing ||
                  !imageFile ||
                  !selectedSessionId ||
                  loadingSessions
                }
                className="mt-6 w-full rounded-xl bg-blue-600 px-5 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {recognizing
                  ? "Processing image..."
                  : "Recognize Uploaded Image"}
              </button>

              <p className="mt-3 text-center text-xs text-slate-400">
                Recognition results are submitted for teacher review.
              </p>
            </section>

            {/* Workflow information */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-bold">How it works</h2>
              <p className="mt-1 text-sm text-slate-500">
                Recognition and attendance workflow
              </p>

              <div className="mt-7 space-y-6">
                {[
                  {
                    number: "01",
                    title: "Select session",
                    description:
                      "Choose an active classroom attendance session.",
                  },
                  {
                    number: "02",
                    title: "Start camera or upload",
                    description:
                      "Use the live camera capture or select an image.",
                  },
                  {
                    number: "03",
                    title: "AI processing",
                    description:
                      "The backend detects faces and compares available embeddings.",
                  },
                  {
                    number: "04",
                    title: "Teacher review",
                    description:
                      "Review recognition results before attendance is approved.",
                  },
                ].map((step) => (
                  <div key={step.number} className="flex gap-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-sm font-bold text-blue-700">
                      {step.number}
                    </div>

                    <div>
                      <h3 className="font-semibold text-slate-800">
                        {step.title}
                      </h3>
                      <p className="mt-1 text-sm leading-6 text-slate-500">
                        {step.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-8 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="font-semibold text-amber-900">
                  Important review rule
                </p>

                <p className="mt-2 text-sm leading-6 text-amber-800">
                  A similarity score is not a probability of identity. A face
                  match does not automatically confirm attendance. A teacher
                  must review the result.
                </p>
              </div>

              <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50 p-4">
                <p className="font-semibold text-blue-900">
                  Camera privacy
                </p>
                <p className="mt-2 text-sm leading-6 text-blue-800">
                  Camera access is started by the teacher and can be stopped
                  at any time. Use this feature only with appropriate consent
                  and authorization.
                </p>
              </div>
            </section>
          </div>

          {/* Recognition results */}
          <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-lg font-bold">
                  Recognition results
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Results returned by the recognition API.
                </p>
              </div>

              <span className="w-fit rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
                {results.length} detected result
                {results.length === 1 ? "" : "s"}
              </span>
            </div>

            {results.length === 0 ? (
              <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 py-12 text-center">
                <div className="flex justify-center">
                  <img src="/assets/scan-eye.svg" alt="" className="h-10 w-10 opacity-40" />
                </div>

                <h3 className="mt-3 font-semibold text-slate-700">
                  No recognition results yet
                </h3>

                <p className="mt-2 text-sm text-slate-500">
                  Capture an image or upload one to see recognition results here.
                </p>

                {serverMessage && (
                  <p className="mx-auto mt-3 max-w-xl text-sm text-slate-600">
                    {serverMessage}
                  </p>
                )}
              </div>
            ) : (
              <div className="mt-6 overflow-x-auto">
                <table className="w-full min-w-[650px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-4">Student</th>
                      <th className="px-4 py-4">Student ID</th>
                      <th className="px-4 py-4">Similarity</th>
                      <th className="px-4 py-4">Review status</th>
                    </tr>
                  </thead>

                  <tbody>
                    {results.map((result, index) => (
                      <tr
                        key={`${
                          result.queue_id ||
                          result.student_id ||
                          "result"
                        }-${index}`}
                        className="border-b border-slate-100 last:border-0"
                      >
                        <td className="px-4 py-4 font-semibold text-slate-800">
                          {result.name || "Unknown"}
                        </td>

                        <td className="px-4 py-4 text-slate-600">
                          {result.student_id || "—"}
                        </td>

                        <td className="px-4 py-4 font-medium text-slate-700">
                          {formatSimilarity(result)}
                        </td>

                        <td className="px-4 py-4">
                          <span className="rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700">
                            {result.review_status ||
                              result.status ||
                              "Check review queue"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </main>
      </section>
    </div>
  );
}
