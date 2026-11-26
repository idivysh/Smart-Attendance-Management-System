
"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:5000"
).replace(/\/+$/, "");

type Session = {
  session_id: string;
  session_name?: string;
  class_name: string;
  session_date: string;
  status: "active" | "completed";
  session_type?: string;
};

type Student = {
  student_id: string;
  name: string;
  class_name?: string;
};

type AttendanceRecord = {
  student_id: string;
  student_name?: string;
  name?: string;
  status: string;
  class_name?: string;
};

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

const navigation = [
  { label: "Dashboard", icon: "▦", href: "/" },
  { label: "Students", icon: "♙", href: "/students" },
  { label: "Attendance Sessions", icon: "✓", href: "/attendance" },
  { label: "AI Face Recognition", icon: "◎", href: "/recognition" },
  { label: "Recognition Review", icon: "▣", href: "/reviews" },
  { label: "Analytics & Reports", icon: "▥", href: "/analytics" },
  { label: "Settings", icon: "⚙", href: "/settings" },
];

async function apiRequest(path: string, options: RequestInit = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    cache: "no-store",
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(body.message || `Request failed (${response.status})`);
  }

  return body;
}

function localDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(now.getDate()).padStart(2, "0")}`;
}

function isTeacherSession(session: Session) {
  const name = (session.session_name || "").trim().toLowerCase();

  return (
    !TEST_SESSION_NAMES.includes(name) &&
    session.session_type !== "test"
  );
}

function formatDate(value: string) {
  if (!value) return "—";

  const date = new Date(`${value}T00:00:00`);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function AttendancePage() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [marking, setMarking] = useState(false);
  const [updatingStudentId, setUpdatingStudentId] = useState("");
  const [selectedSession, setSelectedSession] = useState<Session | null>(null);

  const [loading, setLoading] = useState(true);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [closing, setClosing] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [showCreate, setShowCreate] = useState(false);

  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const [className, setClassName] = useState("");
  const [sessionName, setSessionName] = useState("");
  const [sessionDate, setSessionDate] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [sessionResponse, studentResponse] = await Promise.all([
        apiRequest("/api/attendance/sessions"),
        apiRequest("/api/students/"),
      ]);

      const allSessions: Session[] = Array.isArray(sessionResponse.sessions)
        ? sessionResponse.sessions
        : [];

      const allStudents: Student[] = Array.isArray(studentResponse.students)
        ? studentResponse.students
        : Array.isArray(studentResponse.data)
        ? studentResponse.data
        : Array.isArray(studentResponse)
        ? studentResponse
        : [];

      setSessions(allSessions.filter(isTeacherSession));
      setStudents(allStudents);

      const classes = Array.from(
        new Set(allStudents.map((student) => student.class_name).filter(Boolean))
      );

      if (!className && classes.length > 0) {
        setClassName(classes[0] as string);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load attendance sessions."
      );
    } finally {
      setLoading(false);
    }
  }, [className]);

  useEffect(() => {
  setSessionDate(localDate());
  loadData();
}, [loadData]);

  const classes = useMemo(
    () =>
      Array.from(
        new Set([
          ...students.map((student) => student.class_name || ""),
          ...sessions.map((session) => session.class_name || ""),
        ])
      ).filter(Boolean).sort(),
    [students, sessions]
  );

  const filteredSessions = useMemo(() => {
    return sessions.filter((session) => {
      const matchesSearch = [
        session.session_name,
        session.session_id,
        session.class_name,
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase());

      const matchesClass =
        classFilter === "all" || session.class_name === classFilter;

      const matchesStatus =
        statusFilter === "all" || session.status === statusFilter;

      return matchesSearch && matchesClass && matchesStatus;
    });
  }, [sessions, search, classFilter, statusFilter]);

  const activeCount = sessions.filter(
    (session) => session.status === "active"
  ).length;

  const completedCount = sessions.filter(
    (session) => session.status === "completed"
  ).length;

  const openSession = async (session: Session) => {
    setSelectedSession(session);
    setDetailsLoading(true);
    setAttendance([]);
    setError("");
    setSuccess("");

    try {
      const response = await apiRequest(
        `/api/attendance/sessions/${encodeURIComponent(
          session.session_id
        )}/attendance`
      );

      setAttendance(
        Array.isArray(response.attendance) ? response.attendance : []
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load session attendance."
      );
    } finally {
      setDetailsLoading(false);
    }
  };

  const createSession = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreating(true);
    setError("");
    setSuccess("");

    try {
      const response = await apiRequest("/api/attendance/sessions", {
        method: "POST",
        body: JSON.stringify({
          class_name: className,
          session_date: sessionDate,
          session_name: sessionName.trim() || undefined,
        }),
      });

      setSuccess(response.message || "Session created successfully.");
      setShowCreate(false);
      setSessionName("");
      await loadData();

      if (response.session) {
        setSelectedSession(response.session);
        await openSession(response.session);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to create session."
      );
    } finally {
      setCreating(false);
    }
  };

  const closeSession = async () => {
    if (!selectedSession) return;

    const confirmed = window.confirm(
      "Close this attendance session? No more attendance can be marked after closing."
    );

    if (!confirmed) return;

    setClosing(true);
    setError("");
    setSuccess("");

    try {
      const response = await apiRequest(
        `/api/attendance/sessions/${encodeURIComponent(
          selectedSession.session_id
        )}/close`,
        { method: "POST" }
      );

      setSuccess(response.message || "Session closed successfully.");
      setSelectedSession({
        ...selectedSession,
        status: "completed",
      });
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to close session."
      );
    } finally {
      setClosing(false);
    }
  };

  const markStudentAttendance = async (status: "present" | "absent") => {
  if (!selectedSession || !selectedStudentId) {
    setError("Please select a student.");
    return;
  }

  setMarking(true);
  setError("");
  setSuccess("");

  try {
    const response = await apiRequest(
      `/api/attendance/sessions/${encodeURIComponent(
        selectedSession.session_id
      )}/confirm`,
      {
        method: "POST",
        body: JSON.stringify({
          student_id: selectedStudentId,
          status,
        }),
      }
    );

    setSuccess(response.message || "Attendance marked successfully.");
    setSelectedStudentId("");

    await openSession(selectedSession);
  } catch (err) {
    setError(
      err instanceof Error ? err.message : "Unable to mark attendance."
    );
  } finally {
    setMarking(false);
  }
};

const updateAttendanceStatus = async (
  record: AttendanceRecord
) => {
  if (!selectedSession) return;

  const currentStatus = record.status.toLowerCase();
  const newStatus =
    currentStatus === "present" ? "absent" : "present";

  const confirmed = window.confirm(
    `Change ${record.student_name || record.name || record.student_id} from ${currentStatus} to ${newStatus}?`
  );

  if (!confirmed) return;

  setUpdatingStudentId(record.student_id);
  setError("");
  setSuccess("");

  try {
    const response = await apiRequest(
      `/api/attendance/sessions/${encodeURIComponent(
        selectedSession.session_id
      )}/attendance/${encodeURIComponent(record.student_id)}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          status: newStatus,
        }),
      }
    );

    setAttendance((previous) =>
      previous.map((item) =>
        item.student_id === record.student_id
          ? { ...item, status: response.status }
          : item
      )
    );

    setSuccess(
      response.message || "Attendance updated successfully."
    );
  } catch (err) {
    setError(
      err instanceof Error
        ? err.message
        : "Unable to update attendance."
    );
  } finally {
    setUpdatingStudentId("");
  }
};

  const selectedClassStudents = students.filter(
    (student) => student.class_name === selectedSession?.class_name
  );

  const presentCount = attendance.filter(
    (record) => record.status?.toLowerCase() === "present"
  ).length;

  const absentCount = attendance.filter(
    (record) => record.status?.toLowerCase() === "absent"
  ).length;

  const attendanceByStudent = new Map(
    attendance.map((record) => [record.student_id, record])
  );

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="min-h-screen">

        <section className="min-w-0">
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/90 px-5 backdrop-blur sm:px-8">
            <div>
              <p className="text-sm font-semibold text-slate-800">
                Attendance Sessions
              </p>
              <p className="text-xs text-slate-400">
                Teacher workspace / Attendance
              </p>
            </div>

            <div className="flex items-center gap-3">
              <span className="hidden text-sm text-slate-500 sm:inline">
                Teacher
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-700">
                T
              </div>
            </div>
          </header>

          <div className="mx-auto max-w-7xl p-5 sm:p-8">
            <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-blue-600">
                  Classroom management
                </p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  Attendance Sessions
                </h1>
                <p className="mt-2 text-sm text-slate-500">
                  Create sessions, monitor attendance, and manage class records.
                </p>
              </div>

              <button
                onClick={() => {
                  setError("");
                  setSuccess("");
                  setShowCreate(true);
                }}
                className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
              >
                <span className="inline-flex items-center gap-2">
                  <img src="/assets/calendar-plus-white.svg" alt="" className="h-5 w-5" />
                  Create Session
                </span>
              </button>
            </div>

            {error && (
              <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            {success && (
              <div className="mb-5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
                {success}
              </div>
            )}

            <div className="mb-7 grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm text-slate-500">Total sessions</p>
                <p className="mt-3 text-3xl font-bold text-slate-900">
                  {loading ? "—" : sessions.length}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Available classroom records
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm text-slate-500">Active sessions</p>
                <p className="mt-3 text-3xl font-bold text-blue-600">
                  {loading ? "—" : activeCount}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Currently open
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm text-slate-500">Completed sessions</p>
                <p className="mt-3 text-3xl font-bold text-emerald-600">
                  {loading ? "—" : completedCount}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Closed sessions
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-bold text-slate-900">
                      All Attendance Sessions
                    </h2>
                    <p className="mt-1 text-xs text-slate-400">
                      Search and filter your classroom sessions
                    </p>
                  </div>

                  <button
                    onClick={loadData}
                    disabled={loading}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {loading ? (
                      "Refreshing..."
                    ) : (
                      <span className="inline-flex items-center gap-2">
                        <img src="/assets/refresh-cw.svg" alt="" className="h-4 w-4" />
                        Refresh
                      </span>
                    )}
                  </button>
                </div>

                <div className="mt-5 grid gap-3 md:grid-cols-3">
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search session or class..."
                    className="rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                  />

                  <select
                    value={classFilter}
                    onChange={(event) => setClassFilter(event.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-blue-400"
                  >
                    <option value="all">All classes</option>
                    {classes.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>

                  <select
                    value={statusFilter}
                    onChange={(event) => setStatusFilter(event.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-blue-400"
                  >
                    <option value="all">All statuses</option>
                    <option value="active">Active</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
              </div>

              {loading ? (
                <div className="p-12 text-center text-sm text-slate-400">
                  Loading attendance sessions...
                </div>
              ) : filteredSessions.length === 0 ? (
                <div className="p-12 text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50">
                    <img src="/assets/calendar-check-blue.svg" alt="" className="h-7 w-7" />
                  </div>
                  <h3 className="mt-4 font-semibold text-slate-800">
                    No sessions found
                  </h3>
                  <p className="mt-2 text-sm text-slate-400">
                    Try changing your filters or create a new attendance session.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[700px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-6 py-4">Session</th>
                        <th className="px-6 py-4">Class</th>
                        <th className="px-6 py-4">Date</th>
                        <th className="px-6 py-4">Status</th>
                        <th className="px-6 py-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredSessions.map((session) => (
                        <tr
                          key={session.session_id}
                          className="transition hover:bg-slate-50"
                        >
                          <td className="px-6 py-4">
                            <p className="font-semibold text-slate-800">
                              {session.session_name || "Attendance Session"}
                            </p>
                            <p className="mt-1 text-xs text-slate-400">
                              {session.session_id}
                            </p>
                          </td>
                          <td className="px-6 py-4 text-slate-600">
                            {session.class_name}
                          </td>
                          <td className="px-6 py-4 text-slate-600">
                            {formatDate(session.session_date)}
                          </td>
                          <td className="px-6 py-4">
                            <span
                              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                                session.status === "active"
                                  ? "bg-blue-50 text-blue-700"
                                  : "bg-emerald-50 text-emerald-700"
                              }`}
                            >
                              {session.status === "active"
                                ? "Active"
                                : "Completed"}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-right">
                            <button
                              onClick={() => openSession(session)}
                              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-blue-600 hover:border-blue-200 hover:bg-blue-50"
                            >
                              View details
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="border-t border-slate-100 px-6 py-4 text-xs text-slate-400">
                Showing {filteredSessions.length} of {sessions.length} sessions
              </div>
            </div>
          </div>
        </section>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  Create Attendance Session
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Set up a new classroom attendance session.
                </p>
              </div>
              <button
                onClick={() => setShowCreate(false)}
                className="rounded-lg px-3 py-1 text-xl text-slate-400 hover:bg-slate-100"
                aria-label="Close"
              >
                <img src="/assets/x.svg" alt="" className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={createSession} className="mt-6 space-y-5">
              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700">
                  Class
                </label>
                <select
                  required
                  value={className}
                  onChange={(event) => setClassName(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-blue-400"
                >
                  <option value="">Select class</option>
                  {classes.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
                {classes.length === 0 && (
                  <p className="mt-2 text-xs text-amber-600">
                    No student classes were returned by the API. Add students first.
                  </p>
                )}
              </div>

              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700">
                  Session name
                </label>
                <input
                  value={sessionName}
                  onChange={(event) => setSessionName(event.target.value)}
                  placeholder="e.g. Mathematics - Morning Class"
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-400"
                />
                <p className="mt-1 text-xs text-slate-400">
                  Optional. Use a clear name that identifies the class session.
                </p>
              </div>

              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700">
                  Session date
                </label>
                <input
                  type="date"
                  required
                  value={sessionDate}
                  onChange={(event) => setSessionDate(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-400"
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-5">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating || !className || classes.length === 0}
                  className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {creating ? "Creating..." : "Create Session"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-xl">
            <div className="sticky top-0 flex items-start justify-between border-b border-slate-100 bg-white p-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
                  Session details
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-900">
                  {selectedSession.session_name || "Attendance Session"}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {selectedSession.class_name} ·{" "}
                  {formatDate(selectedSession.session_date)}
                </p>
              </div>
              <button
                onClick={() => setSelectedSession(null)}
                className="rounded-lg px-3 py-1 text-xl text-slate-400 hover:bg-slate-100"
                aria-label="Close details"
              >
                <img src="/assets/x.svg" alt="" className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="text-xs text-slate-500">Recorded entries</p>
                  <p className="mt-2 text-2xl font-bold text-slate-900">
                    {detailsLoading ? "—" : attendance.length}
                  </p>
                </div>
                <div className="rounded-xl bg-emerald-50 p-4">
                  <p className="text-xs text-emerald-700">Present</p>
                  <p className="mt-2 text-2xl font-bold text-emerald-700">
                    {detailsLoading ? "—" : presentCount}
                  </p>
                </div>
                <div className="rounded-xl bg-rose-50 p-4">
                  <p className="text-xs text-rose-700">Absent</p>
                  <p className="mt-2 text-2xl font-bold text-rose-700">
                    {detailsLoading ? "—" : absentCount}
                  </p>
                </div>
              </div>

            {selectedSession.status === "active" && (
            <div className="mt-6 rounded-2xl border border-blue-100 bg-blue-50/50 p-5">
                <h3 className="font-bold text-slate-900">
                Mark Student Attendance
                </h3>

                <p className="mt-1 text-sm text-slate-500">
                Select a student from {selectedSession.class_name}.
                </p>

                <select
                value={selectedStudentId}
                onChange={(event) => setSelectedStudentId(event.target.value)}
                className="mt-4 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-blue-400"
                >
                <option value="">Select student</option>

                {selectedClassStudents
                    .filter((student) => !attendanceByStudent.has(student.student_id))
                    .map((student) => (
                    <option key={student.student_id} value={student.student_id}>
                        {student.name} ({student.student_id})
                    </option>
                    ))}
                </select>

                <div className="mt-4 flex flex-wrap gap-3">
                <button
                    type="button"
                    onClick={() => markStudentAttendance("present")}
                    disabled={!selectedStudentId || marking}
                    className="rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                    {marking ? (
                      "Saving..."
                    ) : (
                      <span className="inline-flex items-center gap-2">
                        <img src="/assets/circle-check.svg" alt="" className="h-4 w-4" />
                        Mark Present
                      </span>
                    )}
                </button>

                <button
                    type="button"
                    onClick={() => markStudentAttendance("absent")}
                    disabled={!selectedStudentId || marking}
                    className="rounded-xl bg-rose-600 px-5 py-3 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                    <span className="inline-flex items-center gap-2">
                      <img src="/assets/circle-x.svg" alt="" className="h-4 w-4" />
                      Mark Absent
                    </span>
                </button>
                </div>
            </div>
            )}

              <div className="mt-6">
                <h3 className="font-bold text-slate-800">
                  Student attendance
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Attendance entries recorded for this session.
                </p>

                {detailsLoading ? (
                  <p className="py-10 text-center text-sm text-slate-400">
                    Loading attendance...
                  </p>
                ) : attendance.length === 0 ? (
                  <div className="mt-4 rounded-xl border border-dashed border-slate-200 p-8 text-center">
                    <p className="font-semibold text-slate-700">
                      No attendance recorded yet
                    </p>
                    <p className="mt-1 text-sm text-slate-400">
                      Attendance will appear here once it is recorded.
                    </p>
                  </div>
                ) : (
                  <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full min-w-[500px] text-left text-sm">
                      <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-3">Student</th>
                          <th className="px-4 py-3">Student ID</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {attendance.map((record) => (
                          <tr key={record.student_id}>
                            <td className="px-4 py-3 font-medium text-slate-800">
                              {record.student_name || record.name || "—"}
                            </td>
                            <td className="px-4 py-3 text-slate-500">
                              {record.student_id}
                            </td>
                            <td className="px-4 py-3">
                            <span
                              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                                record.status.toLowerCase() === "present"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-rose-50 text-rose-700"
                              }`}
                            >
                              {record.status}
                            </span>
                          </td>

                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => updateAttendanceStatus(record)}
                              disabled={updatingStudentId === record.student_id}
                              className={`rounded-lg px-3 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
                                record.status.toLowerCase() === "present"
                                  ? "bg-rose-600 hover:bg-rose-700"
                                  : "bg-emerald-600 hover:bg-emerald-700"
                              }`}
                            >
                              {updatingStudentId === record.student_id
                                ? "Updating..."
                                : record.status.toLowerCase() === "present"
                                ? "Mark Absent"
                                : "Mark Present"}
                            </button>
                          </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <p className="mt-3 text-xs text-slate-400">
                  {selectedClassStudents.length} active students are listed in{" "}
                  {selectedSession.class_name}. Unrecorded students are not
                  automatically marked absent.
                </p>
              </div>

              <div className="mt-7 flex flex-wrap justify-between gap-3 border-t border-slate-100 pt-5">
                <div>
                  {selectedSession.status === "active" && (
                    <button
                      onClick={closeSession}
                      disabled={closing}
                      className="rounded-xl border border-rose-200 px-4 py-3 text-sm font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                    >
                      {closing ? (
                        "Closing..."
                      ) : (
                        <span className="inline-flex items-center gap-2">
                          <img src="/assets/calendar-x.svg" alt="" className="h-4 w-4" />
                          Close Session
                        </span>
                      )}
                    </button>
                  )}
                </div>

                <button
                  onClick={() => setSelectedSession(null)}
                  className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
