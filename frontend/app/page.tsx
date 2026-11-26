"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:5000"
).replace(/\/+$/, "");

type Student = {
  student_id: string;
  name: string;
  email?: string;
  class_name?: string;
};

type Session = {
  session_id: string;
  session_name?: string;
  class_name?: string;
  session_date?: string;
  status?: string;
};

type DailyAttendance = {
  attendance_date: string;
  total_records: number;
  present: number;
  absent: number;
  attendance_percentage: number;
};

type Analytics = {
  overall?: {
    total_records?: number;
    present?: number;
    absent?: number;
    attendance_percentage?: number;
  };
  date_wise?: DailyAttendance[];
};

type DashboardState = {
  students: Student[] | null;
  sessions: Session[] | null;
  today: Analytics | null;
  trends: Analytics | null;
  database: string;
};

const navigation = [
  { label: "Dashboard", icon: "▦", href: "/" },
  { label: "Students", icon: "♙", href: "/students" },
  { label: "Attendance Sessions", icon: "✓", href: "/attendance" },
  { label: "AI Face Recognition", icon: "◎", href: "/recognition" },
  { label: "Recognition Review", icon: "▣", href: "/reviews" },
  { label: "Analytics & Reports", icon: "▥", href: "/analytics" },
  { label: "Settings", icon: "⚙", href: "/settings" },
];

const TEST_SESSION_NAMES = new Set([
  "arcface recognition test",
  "transaction approval test",
  "session closure test",
  "backend testing",
  "face recognition test",
  "recognition rejection test",
  "integration test session",
  "recognition integration test",
]);

function isTeacherSession(session: Session): boolean {
  const name = (session.session_name || "").trim().toLowerCase();

  return !TEST_SESSION_NAMES.has(name);
}

async function apiGet(path: string): Promise<any> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "GET",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(
      `Request failed (${response.status}) for ${path}${body ? `: ${body}` : ""}`
    );
  }

  return response.json();
}

function getLocalDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function extractArray<T>(value: unknown, keys: string[]): T[] | null {
  if (Array.isArray(value)) return value as T[];

  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;

    for (const key of keys) {
      if (Array.isArray(object[key])) return object[key] as T[];
    }
  }

  return null;
}

function extractAnalytics(value: any): Analytics | null {
  if (!value || typeof value !== "object") return null;
  const result = value.analytics ?? value.data ?? value;
  if (!result || typeof result !== "object") return null;
  return result as Analytics;
}

function formatDate(value?: string): string {
  if (!value) return "Date unavailable";

  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function StatCard({
  title,
  value,
  description,
  iconSrc,
  iconClass,
}: {
  title: string;
  value: string | number;
  description: string;
  iconSrc: string;
  iconClass: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-md">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500">{title}</p>
        <div
          className={`flex h-11 w-11 items-center justify-center rounded-xl text-xl font-bold ${iconClass}`}
        >
          <img src={iconSrc} alt="" className="h-6 w-6" />
        </div>
      </div>
      <p className="mt-5 text-3xl font-bold tracking-tight text-slate-900">
        {value}
      </p>
      <p className="mt-2 text-xs text-slate-400">{description}</p>
    </div>
  );
}

export default function Dashboard() {
  const [dashboard, setDashboard] = useState<DashboardState>({
    students: null,
    sessions: null,
    today: null,
    trends: null,
    database: "Not checked",
  });
  const [loading, setLoading] = useState(true);
  const [apiStatus, setApiStatus] = useState<
    "checking" | "online" | "offline"
  >("checking");
  const [error, setError] = useState("");
  const [todayLabel, setTodayLabel] = useState("");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");

    const today = getLocalDateString();

    const results = await Promise.allSettled([
      apiGet("/api/students/"),
      apiGet(`/api/attendance/analytics?attendance_date=${today}`),
      apiGet("/api/attendance/analytics"),
      apiGet("/api/attendance/sessions"),
      apiGet("/api/health"),
    ]);

    const [studentsResult, todayResult, trendsResult, sessionsResult, healthResult] =
      results;

    const students =
      studentsResult.status === "fulfilled"
        ? extractArray<Student>(studentsResult.value, ["students", "data"])
        : null;

    const todayAnalytics =
      todayResult.status === "fulfilled"
        ? extractAnalytics(todayResult.value)
        : null;

    const trends =
      trendsResult.status === "fulfilled"
        ? extractAnalytics(trendsResult.value)
        : null;

    const sessions =
      sessionsResult.status === "fulfilled"
        ? extractArray<Session>(sessionsResult.value, [
            "sessions",
            "attendance_sessions",
            "data",
          ])
        : null;

    const health =
      healthResult.status === "fulfilled" ? healthResult.value : null;
    const isOnline = health?.status === "success";

    setApiStatus(isOnline ? "online" : "offline");
    setDashboard({
      students,
      sessions: sessions
    ? sessions.filter(isTeacherSession).slice(0, 5)
    : null,
      today: todayAnalytics,
      trends,
      database: isOnline
        ? health.database || "Connected"
        : "Connection unavailable",
    });

    const failures = results.filter((result) => result.status === "rejected");
    if (failures.length === results.length) {
      setError(
        "Unable to reach the Flask API. Confirm that the backend is running at " +
          API_BASE
      );
    } else if (failures.length > 0) {
      setError(
        "Some dashboard data could not be loaded. Check the affected API endpoint(s) and refresh."
      );
    } else if (students === null || sessions === null) {
      setError(
        "The API responded, but the students or sessions response has an unexpected format."
      );
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    setTodayLabel(
      new Date().toLocaleDateString("en-IN", {
        weekday: "long",
        day: "2-digit",
        month: "long",
        year: "numeric",
      })
    );
    void loadDashboard();
  }, [loadDashboard]);

  const overall = dashboard.today?.overall;
  const present = overall?.present;
  const absent = overall?.absent;
  const attendanceRate = overall?.attendance_percentage;
  const trendItems = (dashboard.trends?.date_wise ?? []).slice(-7);
  const maxRecords = Math.max(
    1,
    ...trendItems.map((item) => item.total_records || 0)
  );

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="flex min-h-screen">
        <section className="min-w-0 flex-1">
          <header className="flex min-h-[76px] flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-3 md:px-9">
            <div>
              <p className="text-xs text-slate-400">
                Teacher Portal / Overview
              </p>
              <p className="text-sm font-semibold text-slate-800">Dashboard</p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => void loadDashboard()}
                disabled={loading}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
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
              <Link
                href="/reviews"
                aria-label="Recognition reviews"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-lg text-slate-500 hover:bg-slate-50"
              >
                <img src="/assets/bell.svg" alt="" className="h-5 w-5" />
              </Link>
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">
                T
              </div>
            </div>
          </header>

          <div className="mx-auto max-w-[1500px] p-5 md:p-9">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-blue-600">OVERVIEW</p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight">
                  Teacher Dashboard
                </h2>
                <p className="mt-2 text-sm text-slate-500">
                  Monitor your students and classroom attendance.
                </p>
                <p className="mt-2 text-xs text-slate-400">{todayLabel}</p>
              </div>
              <Link
                href="/attendance?new=1"
                className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-200 transition hover:bg-blue-700"
              >
                New Attendance Session
              </Link>
            </div>

            {error && (
              <div
                role="alert"
                className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
              >
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => void loadDashboard()}
                  disabled={loading}
                  className="font-semibold underline disabled:opacity-50"
                >
                  Retry
                </button>
              </div>
            )}

            <div className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                title="Total Students"
                value={
                  loading
                    ? "..."
                    : dashboard.students === null
                      ? "—"
                      : dashboard.students.length
                }
                description="Active registered students"
                iconSrc="/assets/users-blue.svg"
                iconClass="bg-blue-50 text-blue-600"
              />
              <StatCard
                title="Present Today"
                value={loading ? "..." : present ?? "—"}
                description="Attendance marked present"
                iconSrc="/assets/circle-check.svg"
                iconClass="bg-green-50 text-green-600"
              />
              <StatCard
                title="Absent Today"
                value={loading ? "..." : absent ?? "—"}
                description="Attendance marked absent"
                iconSrc="/assets/circle-x.svg"
                iconClass="bg-orange-50 text-orange-600"
              />
              <StatCard
                title="Attendance Rate"
                value={
                  loading
                    ? "..."
                    : attendanceRate == null
                      ? "—"
                      : `${attendanceRate}%`
                }
                description="Today's attendance percentage"
                iconSrc="/assets/chart-pie.svg"
                iconClass="bg-violet-50 text-violet-600"
              />
            </div>

            <div className="mt-7 grid gap-5 xl:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm xl:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-slate-900">
                      Attendance Overview
                    </h3>
                    <p className="mt-1 text-xs text-slate-400">
                      Daily attendance records
                    </p>
                  </div>
                  <span className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700">
                    Recent activity
                  </span>
                </div>

                {loading ? (
                  <div className="mt-8 flex h-52 items-center justify-center text-sm text-slate-400">
                    Loading attendance data...
                  </div>
                ) : trendItems.length === 0 ? (
                  <div className="mt-8 flex h-52 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50">
                    <img
                      src="/assets/chart-column.svg"
                      alt=""
                      className="h-8 w-8"
                    />
                    <p className="mt-3 text-sm font-semibold text-slate-600">
                      No attendance history yet
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Attendance trends will appear here when records exist.
                    </p>
                  </div>
                ) : (
                  <div className="mt-7 space-y-5">
                    {trendItems.map((item) => {
                      const width = Math.max(
                        0,
                        Math.min(
                          100,
                          (item.total_records / maxRecords) * 100
                        )
                      );
                      return (
                        <div key={item.attendance_date}>
                          <div className="mb-2 flex justify-between gap-3 text-xs">
                            <span className="font-medium text-slate-600">
                              {formatDate(item.attendance_date)}
                            </span>
                            <span className="text-slate-500">
                              {item.present}/{item.total_records} present ·{" "}
                              {item.attendance_percentage}%
                            </span>
                          </div>
                          <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-blue-600 transition-all"
                              style={{ width: `${width}%` }}
                              title={`${item.total_records} attendance records`}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="mt-7 border-t border-slate-100 pt-4">
                  <Link
                    href="/analytics"
                    className="text-sm font-semibold text-blue-600 hover:text-blue-800"
                  >
                    View detailed analytics
                  </Link>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="font-bold text-slate-900">System Status</h3>
                <p className="mt-1 text-xs text-slate-400">
                  Backend and database connectivity
                </p>

                <div className="mt-6 rounded-xl bg-slate-50 p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        apiStatus === "online"
                          ? "bg-green-500"
                          : apiStatus === "checking"
                            ? "bg-amber-500"
                            : "bg-red-500"
                      }`}
                    />
                    {apiStatus === "online"
                      ? "Backend connected"
                      : apiStatus === "checking"
                        ? "Checking connection"
                        : "Backend unavailable"}
                  </div>
                  <p className="mt-2 break-words text-xs leading-5 text-slate-500">
                    {error || "Flask API health check"}
                  </p>
                </div>

                <div className="mt-5 space-y-4 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Frontend</span>
                    <span className="font-semibold text-green-600">
                      Running
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Flask API</span>
                    <span
                      className={`font-semibold ${
                        apiStatus === "online"
                          ? "text-green-600"
                          : apiStatus === "checking"
                            ? "text-amber-600"
                            : "text-red-600"
                      }`}
                    >
                      {apiStatus === "online"
                        ? "Connected"
                        : apiStatus === "checking"
                          ? "Checking"
                          : "Unavailable"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">MongoDB</span>
                    <span className="text-right text-xs font-semibold text-slate-600">
                      {dashboard.database}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-7 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-6">
                <div>
                  <h3 className="font-bold text-slate-900">
                    Recent Attendance Sessions
                  </h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Latest classroom sessions
                  </p>
                </div>
                <Link
                  href="/attendance"
                  className="text-sm font-semibold text-blue-600 hover:text-blue-800"
                >
                  View all
                </Link>
              </div>

              {loading ? (
                <p className="p-8 text-center text-sm text-slate-400">
                  Loading sessions...
                </p>
              ) : dashboard.sessions === null ? (
                <p className="p-8 text-center text-sm text-amber-700">
                  Session data could not be loaded. Use Refresh to try again.
                </p>
              ) : dashboard.sessions.length === 0 ? (
                <div className="p-10 text-center">
                  <p className="font-semibold text-slate-600">
                    No sessions found
                  </p>
                  <p className="mt-2 text-sm text-slate-400">
                    Create your first attendance session to get started.
                  </p>
                  <Link
                    href="/attendance?new=1"
                    className="mt-5 inline-block rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700"
                  >
                    Create Session
                  </Link>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-6 py-4">Session</th>
                        <th className="px-6 py-4">Class</th>
                        <th className="px-6 py-4">Date</th>
                        <th className="px-6 py-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dashboard.sessions.map((session) => (
                        <tr
                          key={session.session_id}
                          className="hover:bg-slate-50"
                        >
                          <td className="px-6 py-4 font-semibold text-slate-700">
                            {session.session_name || session.session_id}
                          </td>
                          <td className="px-6 py-4 text-slate-500">
                            {session.class_name || "—"}
                          </td>
                          <td className="px-6 py-4 text-slate-500">
                            {formatDate(session.session_date)}
                          </td>
                          <td className="px-6 py-4">
                            <span
                              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                                session.status === "active"
                                  ? "bg-green-50 text-green-700"
                                  : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {session.status || "Unknown"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="mt-7">
              <h3 className="font-bold text-slate-900">Quick Actions</h3>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  {
                    title: "Register Student",
                    detail: "Add a new student",
                    href: "/students",
                    icon: "/assets/user-plus.svg"
                  },
                  {
                    title: "Create Session",
                    detail: "Start a class session",
                    href: "/attendance?new=1",
                    icon: "/assets/calendar-plus.svg"
                  },
                  {
                    title: "Face Recognition",
                    detail: "Open recognition workflow",
                    href: "/recognition",
                    icon: "/assets/face-scan-blue.svg"
                  },
                  {
                    title: "Review Matches",
                    detail: "Check pending recognition",
                    href: "/reviews",
                    icon: "/assets/clipboard-check-blue.svg"
                  },
                ].map((action) => (
                  <Link
                    key={action.title}
                    href={action.href}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:border-blue-200 hover:shadow-md"
                  >
                    <span className="inline-flex text-blue-600">
                      <img src={action.icon} alt="" className="h-6 w-6" />
                    </span>
                    <p className="mt-3 text-sm font-bold text-slate-800">
                      {action.title}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      {action.detail}
                    </p>
                  </Link>
                ))}
              </div>
            </div>

            <footer className="mt-9 flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-5 text-xs text-slate-400">
              <span>© 2026 SmartAttend · Teacher Portal</span>
              <span>AI-powered Attendance Management</span>
            </footer>
          </div>
        </section>
      </div>
    </main>
  );
}
