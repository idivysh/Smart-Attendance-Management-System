
"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:5000";

type Student = {
  student_id: string;
  name: string;
  email: string;
  course: string;
  class_name: string;
  is_active?: boolean;
  created_at?: string;
};

type StudentForm = {
  student_id: string;
  name: string;
  email: string;
  course: string;
  class_name: string;
};

const EMPTY_FORM: StudentForm = {
  student_id: "",
  name: "",
  email: "",
  course: "",
  class_name: "",
};

export default function StudentsPage() {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<StudentForm>(EMPTY_FORM);

  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [samples, setSamples] = useState<File[]>([]);
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [enrollmentMessage, setEnrollmentMessage] = useState("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [enrolledStudentIds, setEnrolledStudentIds] = useState<string[]>([]);

  const samplePreviews = useMemo(
  () => samples.map((sample) => URL.createObjectURL(sample)),
  [samples]
  );

  useEffect(() => {
    return () => {
      samplePreviews.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [samplePreviews]);

  const loadStudents = useCallback(async () => {
  setLoading(true);
  setError("");

  try {
    const [studentsResponse, enrollmentResponse] = await Promise.all([
      fetch(`${API_BASE}/api/students/`),
      fetch(`${API_BASE}/api/students/face-enrollments`),
    ]);

    if (!studentsResponse.ok || !enrollmentResponse.ok) {
      throw new Error("Unable to load student or enrollment data.");
    }

    const studentsData = await studentsResponse.json();
    const enrollmentData = await enrollmentResponse.json();

    if (!Array.isArray(studentsData)) {
      throw new Error("Unexpected student data received.");
    }

    if (
      !enrollmentData.success ||
      !Array.isArray(enrollmentData.enrolled_student_ids)
    ) {
      throw new Error("Unable to load face enrollment status.");
    }

    setStudents(studentsData);
    setEnrolledStudentIds(enrollmentData.enrolled_student_ids);
  } catch (err) {
    setError(
      err instanceof Error ? err.message : "Something went wrong."
    );
  } finally {
    setLoading(false);
  }
}, []);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  const classes = useMemo(() => {
    return [...new Set(students.map((s) => s.class_name).filter(Boolean))].sort();
  }, [students]);

  const filteredStudents = useMemo(() => {
    const term = search.trim().toLowerCase();

    return students.filter((student) => {
      const matchesSearch =
        !term ||
        student.student_id.toLowerCase().includes(term) ||
        student.name.toLowerCase().includes(term) ||
        student.email.toLowerCase().includes(term);

      const matchesClass =
        classFilter === "all" || student.class_name === classFilter;

      return matchesSearch && matchesClass;
    });
  }, [students, search, classFilter]);

  async function registerStudent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(`${API_BASE}/api/students/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          student_id: form.student_id.trim(),
          name: form.name.trim(),
          email: form.email.trim(),
          course: form.course.trim(),
          class_name: form.class_name.trim(),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Student registration failed.");
      }

      setSuccess("Student registered successfully.");
      setForm(EMPTY_FORM);
      setShowForm(false);
      await loadStudents();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Registration failed."
      );
    } finally {
      setSaving(false);
    }
  }

  function closeForm() {
    setShowForm(false);
    setForm(EMPTY_FORM);
  }


function openFaceEnrollment(student: Student) {
  setSelectedStudent(student);
  setSamples([]);
  setConsentConfirmed(false);
  setEnrollmentMessage("");
  setError("");
}

async function startCamera() {
  try {
    setCameraLoading(true);
    setEnrollmentMessage("");

    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: "user",
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });

    streamRef.current = stream;

    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
    }

    setCameraOn(true);
  } catch (err) {
    setEnrollmentMessage(
      err instanceof Error
        ? `Camera error: ${err.message}`
        : "Unable to access the camera."
    );
  } finally {
    setCameraLoading(false);
  }
}

function stopCamera() {
  streamRef.current?.getTracks().forEach((track) => track.stop());
  streamRef.current = null;

  if (videoRef.current) {
    videoRef.current.srcObject = null;
  }

  setCameraOn(false);
}

function captureSample() {
  const video = videoRef.current;
  const canvas = canvasRef.current;

  if (!video || !canvas || video.videoWidth === 0) {
    setEnrollmentMessage("Camera is not ready.");
    return;
  }

  if (samples.length >= 10) {
    setEnrollmentMessage("All 10 samples have already been captured.");
    return;
  }

  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;

  const context = canvas.getContext("2d");

  if (!context) {
    setEnrollmentMessage("Unable to process camera image.");
    return;
  }

  context.drawImage(video, 0, 0, canvas.width, canvas.height);

  canvas.toBlob(
    (blob) => {
      if (!blob) {
        setEnrollmentMessage("Failed to capture image.");
        return;
      }

      const file = new File(
        [blob],
        `sample-${samples.length + 1}.jpg`,
        { type: "image/jpeg" }
      );

      setSamples((current) => [...current, file]);
      setEnrollmentMessage("");
    },
    "image/jpeg",
    0.92
  );
}

function removeSample(index: number) {
  setSamples((current) =>
    current.filter((_, sampleIndex) => sampleIndex !== index)
  );
}

function closeFaceEnrollment() {
  stopCamera();
  setSelectedStudent(null);
  setSamples([]);
  setConsentConfirmed(false);
  setEnrollmentMessage("");
}

async function submitFaceEnrollment() {
  if (!selectedStudent || samples.length !== 10) {
    setEnrollmentMessage("Capture all 10 samples before submitting.");
    return;
  }

  if (!consentConfirmed) {
    setEnrollmentMessage("Please confirm biometric consent first.");
    return;
  }

  setEnrolling(true);
  setEnrollmentMessage("");

  const body = new FormData();

  samples.forEach((sample) => {
    body.append("images", sample);
  });

  body.append("consent_confirmed", "true");

  try {
    const response = await fetch(
      `${API_BASE}/api/students/${encodeURIComponent(
        selectedStudent.student_id
      )}/enroll-face`,
      {
        method: "POST",
        body,
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Face enrollment failed.");
    }

    stopCamera();
    setSelectedStudent(null);
    setSamples([]);
    setConsentConfirmed(false);
    setSuccess(
      `Face enrollment completed for ${selectedStudent.name}. ${data.samples_saved} samples saved.`
    );

    await loadStudents();
    
  } catch (err) {
    setEnrollmentMessage(
      err instanceof Error ? err.message : "Face enrollment failed."
    );
  } finally {
    setEnrolling(false);
  }
}

useEffect(() => {
  return () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
  };
}, []);


  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-7xl space-y-7 px-4 py-7 sm:px-6 lg:px-8">

        {/* Header */}
        <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-medium text-blue-600">
              Management
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">
              Students
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Manage student records and face enrollment.
            </p>
          </div>

          <button
            onClick={() => {
              setError("");
              setSuccess("");
              setShowForm(true);
            }}
            className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
          >
            <span className="inline-flex items-center gap-2">
              <img src="/assets/user-plus-white.svg" alt="" className="h-5 w-5" />
              Add Student
            </span>
          </button>
        </header>

        {/* Notifications */}
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {success}
          </div>
        )}

        {/* Statistics */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            label="Total Students"
            value={students.length}
            description="Registered student records"
          />
          <StatCard
            label="Active Students"
            value={students.filter((s) => s.is_active !== false).length}
            description="Currently active records"
          />
          <StatCard
            label="Classes"
            value={classes.length}
            description="Classes represented in records"
          />
        </section>

        {/* Student table */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-slate-100 p-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="font-semibold">Student Directory</h2>
              <p className="mt-1 text-sm text-slate-500">
                Search and manage registered students.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, ID or email..."
                className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 sm:w-64"
              />

              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-blue-500"
              >
                <option value="all">All Classes</option>
                {classes.map((className) => (
                  <option key={className} value={className}>
                    {className}
                  </option>
                ))}
              </select>

              <button
                onClick={loadStudents}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium transition hover:bg-slate-50"
              >
                <span className="inline-flex items-center gap-2">
                  <img src="/assets/refresh-cw.svg" alt="" className="h-4 w-4" />
                  Refresh
                </span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-6 py-4 font-semibold">Student</th>
                  <th className="px-6 py-4 font-semibold">Student ID</th>
                  <th className="px-6 py-4 font-semibold">Course</th>
                  <th className="px-6 py-4 font-semibold">Class</th>
                  <th className="px-6 py-4 font-semibold">Status</th>
                  <th className="px-6 py-4 font-semibold">Face Enrollment</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-sm text-slate-500">
                      Loading students...
                    </td>
                  </tr>
                ) : filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center">
                      <p className="font-medium text-slate-700">
                        No students found
                      </p>
                      <p className="mt-1 text-sm text-slate-500">
                        Try changing your search or class filter.
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((student) => (
                    <tr
                      key={student.student_id}
                      className="transition hover:bg-slate-50"
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-50 text-sm font-bold text-blue-700">
                            {student.name?.charAt(0)?.toUpperCase() || "S"}
                          </div>
                          <div>
                            <p className="font-semibold text-slate-800">
                              {student.name}
                            </p>
                            <p className="text-xs text-slate-500">
                              {student.email}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-4 text-sm font-medium text-slate-700">
                        {student.student_id}
                      </td>

                      <td className="px-6 py-4 text-sm text-slate-600">
                        {student.course}
                      </td>

                      <td className="px-6 py-4">
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                          {student.class_name}
                        </span>
                      </td>

                      <td className="px-6 py-4">
                        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                          {student.is_active === false ? "Inactive" : "Active"}
                        </span>
                      </td>

                      <td className="px-6 py-4">
                        {enrolledStudentIds.includes(student.student_id) ? (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                            <span className="inline-flex items-center gap-1">
                              <img src="/assets/badge-check.svg" alt="" className="h-4 w-4" />
                              Face Enrolled
                            </span>
                          </span>
                        ) : (
                          <button
                            onClick={() => openFaceEnrollment(student)}
                            disabled={student.is_active === false}
                            className="whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <span className="inline-flex items-center gap-2">
                              <img src="/assets/face-scan-blue.svg" alt="" className="h-4 w-4" />
                              Register Face
                            </span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col justify-between gap-2 border-t border-slate-100 px-5 py-4 text-sm text-slate-500 sm:flex-row">
            <span>
              Showing {filteredStudents.length} of {students.length} students
            </span>
            <span>Data from your Flask API</span>
          </div>
        </section>

        {/* Add student modal */}
        {showForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-4">
            <div className="my-auto w-full max-w-xl rounded-2xl bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
                <div>
                  <h2 className="text-lg font-bold">Register Student</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Enter the student's details.
                  </p>
                </div>

                <button
                  onClick={closeForm}
                  disabled={saving}
                  aria-label="Close registration form"
                  className="rounded-lg px-3 py-2 text-slate-500 hover:bg-slate-100"
                >
                  <img src="/assets/x.svg" alt="" className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={registerStudent} className="space-y-4 p-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    label="Student ID"
                    value={form.student_id}
                    onChange={(v) => setForm({ ...form, student_id: v })}
                    placeholder="e.g. STU011"
                  />
                  <FormField
                    label="Full Name"
                    value={form.name}
                    onChange={(v) => setForm({ ...form, name: v })}
                    placeholder="Student name"
                  />
                  <FormField
                    label="Email"
                    value={form.email}
                    onChange={(v) => setForm({ ...form, email: v })}
                    placeholder="student@example.com"
                    type="email"
                  />
                  <FormField
                    label="Course"
                    value={form.course}
                    onChange={(v) => setForm({ ...form, course: v })}
                    placeholder="e.g. CSE"
                  />
                  <div className="sm:col-span-2">
                    <FormField
                      label="Class"
                      value={form.class_name}
                      onChange={(v) => setForm({ ...form, class_name: v })}
                      placeholder="e.g. CSE-A"
                    />
                  </div>
                </div>

                <div className="flex flex-col-reverse gap-3 pt-3 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={closeForm}
                    disabled={saving}
                    className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {saving ? "Registering..." : "Register Student"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}


{selectedStudent && (
  <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4">
    <div className="my-auto w-full max-w-3xl rounded-2xl bg-white shadow-2xl">

      <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
            Face Enrollment
          </p>
          <h2 className="mt-1 text-lg font-bold text-slate-900">
            {selectedStudent.name}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {selectedStudent.student_id} · {selectedStudent.class_name}
          </p>
        </div>

        <button
          onClick={closeFaceEnrollment}
          disabled={enrolling}
          className="rounded-lg px-3 py-2 text-slate-500 hover:bg-slate-100"
        >
          ✕
        </button>
      </div>

      <div className="space-y-5 p-6">

        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-slate-800">
              Capture face samples
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Capture exactly 10 separate samples.
            </p>
          </div>

          <span className="rounded-full bg-blue-50 px-3 py-2 text-sm font-bold text-blue-700">
            {samples.length}/10
          </span>
        </div>

        <div className="h-2 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-blue-600 transition-all"
            style={{ width: `${samples.length * 10}%` }}
          />
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className={`aspect-video w-full object-cover ${
              cameraOn ? "block" : "hidden"
            }`}
          />

          {!cameraOn && (
            <div className="flex aspect-video flex-col items-center justify-center gap-3 text-white">
              <img
                src="/assets/face-scan.svg"
                alt=""
                className="h-12 w-12"
              />
              <p className="text-sm text-slate-300">
                Camera preview will appear here.
              </p>
            </div>
          )}
        </div>

        <canvas ref={canvasRef} className="hidden" />

        <div className="flex flex-wrap gap-3">
          {!cameraOn ? (
            <button
              onClick={startCamera}
              disabled={cameraLoading || samples.length === 10}
              className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {cameraLoading ? (
                "Starting camera..."
              ) : (
                <span className="inline-flex items-center gap-2">
                  <img src="/assets/video.svg" alt="" className="h-4 w-4" />
                  Start Camera
                </span>
              )}
            </button>
          ) : (
            <>
              <button
                onClick={captureSample}
                disabled={samples.length === 10}
                className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <span className="inline-flex items-center gap-2">
                  <img src="/assets/camera.svg" alt="" className="h-4 w-4" />
                  Capture Sample ({samples.length + 1}/10)
                </span>
              </button>

              <button
                onClick={stopCamera}
                className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <span className="inline-flex items-center gap-2">
                  <img src="/assets/video-off.svg" alt="" className="h-4 w-4" />
                  Stop Camera
                </span>
              </button>
            </>
          )}
        </div>

        {samples.length > 0 && (
          <div>
            <h3 className="mb-3 text-sm font-semibold text-slate-800">
              Captured samples
            </h3>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {samples.map((sample, index) => (
                <div
                  key={`${sample.name}-${index}`}
                  className="relative overflow-hidden rounded-xl border border-slate-200"
                >
                  <img
                    src={samplePreviews[index]}
                    alt={`Face sample ${index + 1}`}
                    className="aspect-square w-full object-cover"
                  />

                  <div className="flex items-center justify-between px-2 py-2">
                    <span className="text-xs font-medium text-slate-600">
                      Sample {index + 1}
                    </span>

                    <button
                      onClick={() => removeSample(index)}
                      disabled={enrolling}
                      className="text-xs font-semibold text-red-600 hover:text-red-700"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <input
            type="checkbox"
            checked={consentConfirmed}
            onChange={(e) => setConsentConfirmed(e.target.checked)}
            className="mt-1 h-4 w-4 accent-blue-600"
          />
          <span className="text-sm leading-6 text-slate-600">
            I confirm that the student has provided informed consent for
            biometric face enrollment and that this enrollment is
            authorized by the institution.
          </span>
        </label>

        {enrollmentMessage && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            {enrollmentMessage}
          </div>
        )}

        <div className="flex flex-col-reverse justify-end gap-3 border-t border-slate-100 pt-5 sm:flex-row">
          <button
            onClick={closeFaceEnrollment}
            disabled={enrolling}
            className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            onClick={submitFaceEnrollment}
            disabled={
              enrolling ||
              samples.length !== 10 ||
              !consentConfirmed
            }
            className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {enrolling ? "Enrolling..." : "Submit 10 Samples"}
          </button>
        </div>

      </div>
    </div>
  </div>
)}

      </div>
    </main>
  );
}

function StatCard({
  label,
  value,
  description,
}: {
  label: string;
  value: number;
  description: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
        {value}
      </p>
      <p className="mt-1 text-xs text-slate-500">{description}</p>
    </div>
  );
}

function FormField({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  type?: string;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-semibold text-slate-700">
        {label}
      </span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required
        className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
      />
    </label>
  );
}
