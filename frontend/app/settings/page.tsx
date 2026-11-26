
"use client";

import { useEffect, useState } from "react";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:5000";

interface Preferences {
  instituteName: string;
  teacherName: string;
  attendanceThreshold: number;
  autoAttendance: boolean;
  reviewEnabled: boolean;
}

const DEFAULT_SETTINGS: Preferences = {
  instituteName: "SmartAttend Training Institute",
  teacherName: "Teacher",
  attendanceThreshold: 80,
  autoAttendance: true,
  reviewEnabled: true,
};

export default function SettingsPage() {
  const [settings, setSettings] = useState<Preferences>(DEFAULT_SETTINGS);
  const [saved, setSaved] = useState(false);
  const [backendStatus, setBackendStatus] = useState<
    "checking" | "connected" | "disconnected"
  >("checking");

  useEffect(() => {
    try {
      const stored = localStorage.getItem("smartattend_settings");

      if (stored) {
        setSettings({
          ...DEFAULT_SETTINGS,
          ...JSON.parse(stored),
        });
      }
    } catch {
      localStorage.removeItem("smartattend_settings");
    }

    checkBackend();
  }, []);

  const checkBackend = async () => {
    try {
      const response = await fetch(`${API_BASE}/api/health`);
      if (!response.ok) throw new Error("Backend unavailable");
      setBackendStatus("connected");
    } catch {
      setBackendStatus("disconnected");
    }
  };

  const updateSetting = <K extends keyof Preferences>(
    key: K,
    value: Preferences[K]
  ) => {
    setSettings((previous) => ({
      ...previous,
      [key]: value,
    }));
    setSaved(false);
  };

  const saveSettings = () => {
    try {
      localStorage.setItem(
        "smartattend_settings",
        JSON.stringify(settings)
      );
      setSaved(true);
    } catch {
      setSaved(false);
      alert("Unable to save settings in this browser.");
    }
  };

  const resetSettings = () => {
    setSettings(DEFAULT_SETTINGS);
    localStorage.removeItem("smartattend_settings");
    setSaved(false);
  };

  return (
    <main className="min-h-screen bg-slate-50 p-5 lg:p-8">
      <div className="mx-auto max-w-5xl space-y-7">

        {/* HEADER */}
        <div>
          <p className="text-sm font-medium text-blue-600">
            SYSTEM CONFIGURATION
          </p>
          <h1 className="mt-1 text-3xl font-bold text-slate-900">
            Settings
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Manage your SmartAttend preferences and system information.
          </p>
        </div>

        {/* INSTITUTE INFORMATION */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-5">
            <h2 className="text-lg font-bold text-slate-900">
              Institute Information
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Configure the institute name displayed in your portal.
            </p>
          </div>

          <label className="mb-2 block text-sm font-medium text-slate-700">
            Institute name
          </label>
          <input
            value={settings.instituteName}
            onChange={(e) =>
              updateSetting("instituteName", e.target.value)
            }
            className="w-full rounded-lg border border-slate-200 px-4 py-3 text-sm text-black outline-none focus:border-blue-500"
            placeholder="Enter institute name"
          />
          <p className="mt-2 text-xs text-slate-400">
            Stored locally in this browser.
          </p>
        </section>

        {/* TEACHER PROFILE */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-5">
            <h2 className="text-lg font-bold text-slate-900">
              Teacher Profile
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Set the teacher display name for this browser.
            </p>
          </div>

          <label className="mb-2 block text-sm font-medium text-slate-700">
            Teacher name
          </label>
          <input
            value={settings.teacherName}
            onChange={(e) =>
              updateSetting("teacherName", e.target.value)
            }
            className="w-full rounded-lg border border-slate-200 px-4 py-3 text-sm text-black outline-none focus:border-blue-500"
            placeholder="Enter teacher name"
          />
        </section>

        {/* ATTENDANCE SETTINGS */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-5">
            <h2 className="text-lg font-bold text-slate-900">
              Attendance Preferences
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Configure the preferences shown by the portal.
            </p>
          </div>

          <div className="space-y-6">
            <div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="font-medium text-slate-800">
                    Automatic attendance
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    Enable the automatic attendance preference.
                  </p>
                </div>

                <input
                  type="checkbox"
                  checked={settings.autoAttendance}
                  onChange={(e) =>
                    updateSetting("autoAttendance", e.target.checked)
                  }
                  className="h-5 w-5 accent-blue-600"
                />
              </div>
            </div>

            <div className="border-t border-slate-100 pt-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="font-medium text-slate-800">
                    Recognition review
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    Enable the review preference for uncertain matches.
                  </p>
                </div>

                <input
                  type="checkbox"
                  checked={settings.reviewEnabled}
                  onChange={(e) =>
                    updateSetting("reviewEnabled", e.target.checked)
                  }
                  className="h-5 w-5 accent-blue-600"
                />
              </div>
            </div>

            <div className="border-t border-slate-100 pt-5">
              <label className="mb-2 block font-medium text-slate-800">
                Displayed auto-attendance threshold
              </label>
              <p className="mb-4 text-sm text-slate-500">
                Current backend experimental threshold: 80%.
                Changing this display value does not change backend
                recognition behavior.
              </p>

              <div className="flex items-center gap-4">
                <input
                  type="range"
                  min={50}
                  max={100}
                  value={settings.attendanceThreshold}
                  onChange={(e) =>
                    updateSetting(
                      "attendanceThreshold",
                      Number(e.target.value)
                    )
                  }
                  className="w-full accent-blue-600"
                />
                <span className="min-w-16 rounded-lg bg-blue-50 px-3 py-2 text-center font-bold text-blue-700">
                  {settings.attendanceThreshold}%
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* SYSTEM STATUS */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-5">
            <h2 className="text-lg font-bold text-slate-900">
              System Status
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Current frontend and backend connection information.
            </p>
          </div>

          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="font-medium text-slate-800">
                Flask Backend
              </p>
              <p className="mt-1 text-sm text-slate-500">
                {API_BASE}
              </p>
            </div>

            <span
              className={`w-fit rounded-full px-4 py-2 text-sm font-semibold ${
                backendStatus === "connected"
                  ? "bg-emerald-50 text-emerald-700"
                  : backendStatus === "disconnected"
                  ? "bg-red-50 text-red-700"
                  : "bg-amber-50 text-amber-700"
              }`}
            >
              {backendStatus === "connected"
                ? (
                  <span className="inline-flex items-center gap-2">
                    <img src="/assets/circle-check.svg" alt="" className="h-4 w-4" />
                    Connected
                  </span>
                )
                : backendStatus === "disconnected"
                ? (
                  <span className="inline-flex items-center gap-2">
                    <img src="/assets/circle-x.svg" alt="" className="h-4 w-4" />
                    Disconnected
                  </span>
                )
                : (
                  <span className="inline-flex items-center gap-2">
                    <img src="/assets/loader-circle.svg" alt="" className="h-4 w-4 animate-spin" />
                    Checking...
                  </span>
                )}
            </span>
          </div>

          <button
            onClick={checkBackend}
            className="mt-5 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Check Connection
          </button>

          <div className="mt-6 border-t border-slate-100 pt-5">
            <div className="flex justify-between gap-4 text-sm">
              <span className="text-slate-500">Frontend</span>
              <span className="font-medium text-slate-800">
                Next.js
              </span>
            </div>
            <div className="mt-3 flex justify-between gap-4 text-sm">
              <span className="text-slate-500">Backend</span>
              <span className="font-medium text-slate-800">
                Python Flask
              </span>
            </div>
            <div className="mt-3 flex justify-between gap-4 text-sm">
              <span className="text-slate-500">Database</span>
              <span className="font-medium text-slate-800">
                MongoDB Atlas
              </span>
            </div>
            <div className="mt-3 flex justify-between gap-4 text-sm">
              <span className="text-slate-500">Recognition</span>
              <span className="font-medium text-slate-800">
                InsightFace / ONNX Runtime
              </span>
            </div>
          </div>
        </section>

        {/* SAVE ACTIONS */}
        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
          <div>
            <p className="font-semibold text-slate-900">
              Save your preferences
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Preferences are saved in this browser only.
            </p>
            {saved && (
              <span className="inline-flex items-center gap-2 text-emerald-600">
                <img src="/assets/check.svg" alt="" className="h-4 w-4" />
                Settings saved successfully.
              </span>
            )}
          </div>

          <div className="flex gap-3">
            <button
              onClick={resetSettings}
              className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Reset
            </button>
            <button
              onClick={saveSettings}
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Save Settings
            </button>
          </div>
        </section>

        <p className="pb-4 text-center text-xs text-slate-400">
          SmartAttend · Teacher Portal
        </p>
      </div>
    </main>
  );
}
