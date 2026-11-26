
"use client";

import { useCallback, useEffect, useState } from "react";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:5000";

interface Overall {
  present: number;
  absent: number;
  total_records: number;
  attendance_percentage: number;
}

interface ClassData {
  class_name: string;
  present: number;
  absent: number;
  total_records: number;
  attendance_percentage: number;
}

interface DateData {
  attendance_date: string;
  present: number;
  absent: number;
  total_records: number;
  attendance_percentage: number;
}

interface StudentData {
  student_id: string;
  class_name: string;
  present: number;
  absent: number;
  total_records: number;
  attendance_percentage: number;
}

interface AnalyticsData {
  overall: Overall;
  class_wise: ClassData[];
  date_wise: DateData[];
  student_wise: StudentData[];
}

function percentage(value: number) {
  return `${Number(value || 0).toFixed(1)}%`;
}

function formatDate(value: string) {
  if (!value) return "—";
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function StatCard({
  title,
  value,
  subtitle,
  iconSrc,
}: {
  title: string;
  value: string | number;
  subtitle: string;
  iconSrc: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500">{title}</p>
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50">
          <img src={iconSrc} alt="" className="h-6 w-6" />
        </span>
      </div>
      <h3 className="mt-4 text-3xl font-bold text-slate-900">{value}</h3>
      <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
    </div>
  );
}

export default function AnalyticsPage() {
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");
  const [sortOrder, setSortOrder] = useState("default");

  const loadAnalytics = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const params = new URLSearchParams();

      if (startDate) params.set("start_date", startDate);
      if (endDate) params.set("end_date", endDate);

      const query = params.toString();
      const url = `${API_BASE}/api/attendance/analytics${query ? `?${query}` : ""}`;

      const response = await fetch(url);
      const data = await response.json();

      if (!response.ok || data.status !== "success") {
        throw new Error(data.message || "Unable to load analytics.");
      }

      setAnalytics(data.analytics);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const exportCSV = () => {
    if (!analytics) return;

    setExporting(true);

    const rows = [
      ["Student ID", "Class", "Present", "Absent", "Total Records", "Attendance %"],
      ...filteredStudents.map((student) => [
        student.student_id,
        student.class_name,
        student.present,
        student.absent,
        student.total_records,
        student.attendance_percentage,
      ]),
    ];

    const csv = rows
      .map((row) =>
        row
          .map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`)
          .join(",")
      )
      .join("\n");

    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });

    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);

    link.href = url;
    link.download = "attendance-student-report.csv";
    link.click();

    URL.revokeObjectURL(url);
    setExporting(false);
  };

  const resetFilters = () => {
    setStartDate("");
    setEndDate("");
  };

  if (loading && !analytics) {
    return (
      <main className="min-h-screen bg-slate-50 p-6 lg:p-8">
        <div className="mx-auto max-w-7xl">
          <div className="animate-pulse space-y-5">
            <div className="h-8 w-64 rounded bg-slate-200" />
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
              {[1, 2, 3, 4].map((item) => (
                <div key={item} className="h-36 rounded-2xl bg-slate-200" />
              ))}
            </div>
            <div className="h-72 rounded-2xl bg-slate-200" />
          </div>
        </div>
      </main>
    );
  }

  if (error && !analytics) {
    return (
      <main className="min-h-screen bg-slate-50 p-6 lg:p-8">
        <div className="mx-auto max-w-7xl rounded-2xl border border-red-200 bg-white p-8">
          <h2 className="text-lg font-semibold text-red-600">
            Unable to load analytics
          </h2>
          <p className="mt-2 text-sm text-slate-600">{error}</p>
          <button
            onClick={loadAnalytics}
            className="mt-5 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Try Again
          </button>
        </div>
      </main>
    );
  }

  if (!analytics) return null;

  const overall = analytics.overall;


  const filteredStudents = [...analytics.student_wise]
  .filter((student) => {
    const search = searchTerm.toLowerCase().trim();

    return (
      student.student_id.toLowerCase().includes(search) ||
      student.class_name.toLowerCase().includes(search)
    );
  })
  .sort((a, b) => {
    if (sortOrder === "highest") {
      return b.attendance_percentage - a.attendance_percentage;
    }

    if (sortOrder === "lowest") {
      return a.attendance_percentage - b.attendance_percentage;
    }

    return a.student_id.localeCompare(b.student_id);
  });


  return (
    <main className="min-h-screen bg-slate-50 p-5 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-7">

        {/* PAGE HEADER */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-medium text-blue-600">
              ATTENDANCE MANAGEMENT
            </p>
            <h1 className="mt-1 text-3xl font-bold text-slate-900">
              Analytics & Reports
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Monitor attendance performance and student participation.
            </p>
          </div>

          <button
            onClick={exportCSV}
            disabled={exporting || filteredStudents.length === 0}
            className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="inline-flex items-center gap-2">
              <img src="/assets/download-white.svg" alt="" className="h-4 w-4" />
              Export Student CSV
            </span>
          </button>
        </div>

        {/* DATE FILTERS */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h2 className="font-semibold text-slate-900">
                Filter Attendance
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Select a date range to view attendance records.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600">
                  Start date
                </label>
                <input
                  type="date"
                  value={startDate}
                  max={endDate || undefined}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 text-black px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600">
                  End date
                </label>
                <input
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 text-black  px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                />
              </div>

              <button
                onClick={loadAnalytics}
                disabled={loading}
                className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
              >
                {loading ? "Loading..." : "Apply"}
              </button>

              <button
                onClick={resetFilters}
                className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Reset
              </button>
            </div>
          </div>

          {error && (
            <p className="mt-3 text-sm text-red-600">{error}</p>
          )}
        </section>

        {/* OVERVIEW CARDS */}
        <section>
          <div className="mb-4">
            <h2 className="text-lg font-bold text-slate-900">
              Attendance Overview
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Summary of recorded attendance entries.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              title="Total Records"
              value={overall.total_records}
              subtitle="Attendance entries"
              iconSrc="/assets/clipboard-list.svg"
            />
            <StatCard
              title="Present"
              value={overall.present}
              subtitle="Present entries"
              iconSrc="/assets/circle-check.svg"
            />
            <StatCard
              title="Absent"
              value={overall.absent}
              subtitle="Absent entries"
              iconSrc="/assets/circle-x.svg"
            />
            <StatCard
              title="Attendance Rate"
              value={percentage(overall.attendance_percentage)}
              subtitle="Present / total records"
              iconSrc="/assets/chart-pie.svg"
            />
          </div>
        </section>

        
        {/* DAILY ATTENDANCE TREND */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-6">
            <h2 className="text-lg font-bold text-slate-900">
              Daily Attendance Trend
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Compare present and absent attendance entries by date.
            </p>
          </div>

          {analytics.date_wise.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">
              No attendance data available for this period.
            </p>
          ) : (
            <>
              <div className="mb-5 flex flex-wrap gap-5 text-xs text-slate-500">
                <span className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-sm bg-emerald-500" />
                  Present
                </span>
                <span className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-sm bg-red-400" />
                  Absent
                </span>
              </div>

              <div className="flex h-64 items-end gap-3 overflow-x-auto border-b border-slate-200 pb-2">
                {analytics.date_wise.map((day) => {
                  const maxValue = Math.max(
                    1,
                    ...analytics.date_wise.map(
                      (item) => item.total_records
                    )
                  );

                  const presentHeight =
                    (day.present / maxValue) * 100;

                  const absentHeight =
                    (day.absent / maxValue) * 100;

                  return (
                    <div
                      key={day.attendance_date}
                      className="flex h-full min-w-[65px] flex-1 flex-col items-center justify-end"
                      title={`${formatDate(day.attendance_date)}: ${day.present} present, ${day.absent} absent`}
                    >
                      <div className="mb-2 text-xs font-semibold text-slate-700">
                        {percentage(day.attendance_percentage)}
                      </div>

                      <div className="flex h-full w-full items-end justify-center gap-1">
                        <div
                          className="w-5 rounded-t-md bg-emerald-500 transition-all"
                          style={{
                            height: `${presentHeight}%`,
                            minHeight: day.present > 0 ? "4px" : "0px",
                          }}
                        />
                        <div
                          className="w-5 rounded-t-md bg-red-400 transition-all"
                          style={{
                            height: `${absentHeight}%`,
                            minHeight: day.absent > 0 ? "4px" : "0px",
                          }}
                        />
                      </div>

                      <span className="mt-3 whitespace-nowrap text-xs text-slate-500">
                        {new Date(
                          `${day.attendance_date}T00:00:00`
                        ).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                        })}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 text-xs text-slate-400">
                Bar height represents the number of attendance records.
              </div>
            </>
          )}
        </section>


        {/* CLASS WISE ANALYTICS */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-6">
            <h2 className="text-lg font-bold text-slate-900">
              Class-wise Analytics
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Attendance percentage for each class.
            </p>
          </div>

          {analytics.class_wise.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No class data available.
            </p>
          ) : (
            <div className="space-y-6">
              {analytics.class_wise.map((item) => (
                <div key={item.class_name}>
                  <div className="mb-2 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-slate-800">
                        {item.class_name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {item.present} present / {item.absent} absent
                      </p>
                    </div>
                    <span className="text-sm font-bold text-blue-700">
                      {percentage(item.attendance_percentage)}
                    </span>
                  </div>

                  <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(0, item.attendance_percentage)
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* STUDENT WISE REPORT */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col justify-between gap-2 border-b border-slate-100 p-5 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Student-wise Attendance
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Individual attendance performance.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
            <input
                type="text"
                placeholder="Search student ID or class..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-black outline-none focus:border-blue-500"
            />

            <select
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-black outline-none focus:border-blue-500"
            >
                <option value="default">Default order</option>
                <option value="highest">Highest attendance</option>
                <option value="lowest">Lowest attendance</option>
            </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-4">Student ID</th>
                  <th className="px-5 py-4">Class</th>
                  <th className="px-5 py-4">Present</th>
                  <th className="px-5 py-4">Absent</th>
                  <th className="px-5 py-4">Total</th>
                  <th className="px-5 py-4">Attendance</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((student) => (
                  <tr
                    key={student.student_id}
                    className="transition hover:bg-slate-50"
                  >
                    <td className="px-5 py-4 font-semibold text-slate-800">
                      {student.student_id}
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      {student.class_name}
                    </td>
                    <td className="px-5 py-4 font-medium text-emerald-600">
                      {student.present}
                    </td>
                    <td className="px-5 py-4 font-medium text-red-500">
                      {student.absent}
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      {student.total_records}
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          student.attendance_percentage >= 75
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-red-50 text-red-700"
                        }`}
                      >
                        {percentage(student.attendance_percentage)}
                      </span>
                    </td>
                  </tr>
                ))}

                {filteredStudents.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-5 py-10 text-center text-slate-500"
                    >
                      {searchTerm
                        ? "No students match your search."
                        : "No student attendance records found."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <p className="text-center text-xs text-slate-400">
          Attendance Analytics · Data retrieved from your Flask backend
        </p>
      </div>
    </main>
  );
}
