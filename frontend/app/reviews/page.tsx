
"use client";

import { useCallback, useEffect, useState } from "react";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:5000";

type ReviewStatus = "pending" | "approved" | "rejected";

type Review = {
  queue_id: string;
  session_id: string;
  student_id: string;
  student_name: string;
  similarity: number;
  status: ReviewStatus;
  created_at?: string;
  reviewed_at?: string;
  reviewed_by?: string;
};

const STATUS_OPTIONS: ReviewStatus[] = [
  "pending",
  "approved",
  "rejected",
];

function formatDate(value?: string) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function ReviewsPage() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [activeStatus, setActiveStatus] =
    useState<ReviewStatus>("pending");
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(
        `${API_BASE}/api/attendance/reviews?status=${activeStatus}`,
        { cache: "no-store" }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to load recognition reviews.");
      }

      if (!Array.isArray(data.reviews)) {
        throw new Error("Unexpected review data received.");
      }

      setReviews(data.reviews);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while loading reviews."
      );
    } finally {
      setLoading(false);
    }
  }, [activeStatus]);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  async function handleReviewAction(
    review: Review,
    action: "approve" | "reject"
  ) {
    const actionLabel = action === "approve" ? "approve" : "reject";

    const confirmed = window.confirm(
      `Are you sure you want to ${actionLabel} the recognition for ${review.student_name}?`
    );

    if (!confirmed) return;

    setProcessingId(review.queue_id);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(
        `${API_BASE}/api/attendance/reviews/${encodeURIComponent(
          review.queue_id
        )}/${action}`,
        { method: "POST" }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || data.message || `Unable to ${actionLabel} recognition.`
        );
      }

      setSuccess(
        action === "approve"
          ? `${review.student_name} approved. Attendance has been recorded as Present.`
          : `${review.student_name}'s recognition was rejected. No attendance was recorded.`
      );

      await loadReviews();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Unable to ${actionLabel} recognition.`
      );
    } finally {
      setProcessingId(null);
    }
  }

  const pendingCount =
    activeStatus === "pending" ? reviews.length : null;

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-7xl space-y-7 px-4 py-7 sm:px-6 lg:px-8">

        {/* Header */}
        <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-medium text-blue-600">
              Attendance Management
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">
              Recognition Review
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Review AI face recognition results before confirming attendance.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setSuccess("");
              loadReviews();
            }}
            disabled={loading}
            className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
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

        {/* Summary */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <SummaryCard
            label="Pending Reviews"
            value={pendingCount === null ? "—" : pendingCount}
            description="Awaiting teacher decision"
          />
          <SummaryCard
            label="Current Filter"
            value={activeStatus.toUpperCase()}
            description="Selected review status"
          />
          <SummaryCard
            label="Loaded Records"
            value={reviews.length}
            description="Records returned by the API"
          />
        </section>

        {/* Review table */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">

          <div className="flex flex-col justify-between gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-semibold">Recognition Queue</h2>
              <p className="mt-1 text-sm text-slate-500">
                Review each recognition result individually.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {STATUS_OPTIONS.map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => {
                    setActiveStatus(status);
                    setSuccess("");
                  }}
                  className={`rounded-lg px-4 py-2 text-sm font-semibold capitalize transition ${
                    activeStatus === status
                      ? "bg-blue-600 text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] text-left">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-4 font-semibold">Student</th>
                  <th className="px-5 py-4 font-semibold">Student ID</th>
                  <th className="px-5 py-4 font-semibold">Session ID</th>
                  <th className="px-5 py-4 font-semibold">Similarity</th>
                  <th className="px-5 py-4 font-semibold">Recognized At</th>
                  <th className="px-5 py-4 font-semibold">Status</th>
                  <th className="px-5 py-4 font-semibold">Action</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-5 py-14 text-center text-sm text-slate-500"
                    >
                      Loading recognition records...
                    </td>
                  </tr>
                ) : reviews.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-16 text-center">
                      <div className="flex justify-center">
                        <img
                            src="/assets/clipboard-pen.svg"
                            alt=""
                            className="h-10 w-10 opacity-40"
                          />
                      </div>
                      <p className="mt-3 font-semibold text-slate-700">
                        No {activeStatus} reviews
                      </p>
                      <p className="mt-1 text-sm text-slate-500">
                        Recognition records with this status will appear here.
                      </p>
                    </td>
                  </tr>
                ) : (
                  reviews.map((review) => (
                    <tr
                      key={review.queue_id}
                      className="transition hover:bg-slate-50"
                    >
                      <td className="px-5 py-4">
                        <p className="font-semibold text-slate-800">
                          {review.student_name}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Queue: {review.queue_id}
                        </p>
                      </td>

                      <td className="px-5 py-4 text-sm font-medium text-slate-700">
                        {review.student_id}
                      </td>

                      <td className="px-5 py-4 text-sm text-slate-600">
                        {review.session_id}
                      </td>

                      <td className="px-5 py-4">
                        <span className="font-semibold text-slate-800">
                          {(review.similarity * 100).toFixed(1)}%
                        </span>
                        <p className="mt-1 text-xs text-slate-400">
                          Similarity score, not probability
                        </p>
                      </td>

                      <td className="px-5 py-4 text-sm text-slate-600">
                        {formatDate(review.created_at)}
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${
                            review.status === "pending"
                              ? "bg-amber-50 text-amber-700"
                              : review.status === "approved"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-red-50 text-red-700"
                          }`}
                        >
                          {review.status}
                        </span>

                        {review.reviewed_by && (
                          <p className="mt-1 text-xs text-slate-400">
                            By: {review.reviewed_by}
                          </p>
                        )}
                      </td>

                      <td className="px-5 py-4">
                        {review.status === "pending" ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                handleReviewAction(review, "approve")
                              }
                              disabled={processingId === review.queue_id}
                              className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                            >
                              {processingId === review.queue_id
                                ? "Processing..."
                                : "Approve"}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleReviewAction(review, "reject")
                              }
                              disabled={processingId === review.queue_id}
                              className="rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            No action available
                          </span>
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
              Showing {reviews.length} {activeStatus} records
            </span>
            <span>Data from your Flask review API</span>
          </div>
        </section>

        <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm leading-6 text-blue-800">
          <strong>Teacher review:</strong> Approving a recognition records
          attendance as Present. Rejecting it does not create an attendance
          record. Check the student and session before approving.
        </div>
      </div>
    </main>
  );
}

function SummaryCard({
  label,
  value,
  description,
}: {
  label: string;
  value: string | number;
  description: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900">
        {value}
      </p>
      <p className="mt-1 text-xs text-slate-500">{description}</p>
    </div>
  );
}
