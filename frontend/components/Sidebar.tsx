
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const navigation = [
  { label: "Dashboard", href: "/", icon: "/assets/layout-dashboard-slate.svg" },
  { label: "Students", href: "/students", icon: "/assets/users-slate.svg" },
  { label: "Attendance Sessions", href: "/attendance", icon: "/assets/calendar-check-slate.svg" },
  { label: "AI Face Recognition", href: "/recognition", icon: "/assets/face-scan-slate.svg" },
  { label: "Recognition Review", href: "/reviews", icon: "/assets/clipboard-check-slate.svg" },
  { label: "Analytics & Reports", href: "/analytics", icon: "/assets/chart-pie.svg" },
  { label: "Settings", href: "/settings", icon: "/assets/settings-slate.svg" },
];

type ApiStatus = "online" | "offline" | "checking";

export default function Sidebar() {
  const pathname = usePathname();
  const [apiStatus, setApiStatus] = useState<ApiStatus>("checking");

  useEffect(() => {
    let mounted = true;

    async function checkBackend() {
      try {
        const response = await fetch(
          `${process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:5000"}/api/health`,
          { cache: "no-store" }
        );

        if (mounted) {
          setApiStatus(response.ok ? "online" : "offline");
        }
      } catch {
        if (mounted) setApiStatus("offline");
      }
    }

    checkBackend();

    return () => {
      mounted = false;
    };
  }, []);

  return (
    <aside className="fixed left-0 top-0 z-40 hidden h-screen w-64 shrink-0 flex-col overflow-hidden border-r border-slate-200 bg-white px-5 py-7 lg:flex">
      <Link href="/" className="flex items-center gap-3 px-2">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-xl font-bold text-white shadow-lg shadow-blue-200">
          S
        </div>
        <div>
          <h1 className="text-lg font-bold text-black tracking-tight">
            Smart<span className="text-blue-600">Attend</span>
          </h1>
          <p className="text-[10px] font-semibold tracking-[0.2em] text-slate-400">
            TEACHER PORTAL
          </p>
        </div>
      </Link>

      <p className="mb-3 mt-12 px-3 text-[11px] font-bold uppercase tracking-widest text-slate-400">
        Main Menu
      </p>

      <nav className="space-y-1">
        {navigation.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname === item.href ||
                pathname.startsWith(`${item.href}/`);

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`group flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition ${
                active
                  ? "bg-blue-50 text-blue-700"
                  : "text-slate-500 hover:bg-slate-50 hover:text-blue-700"
              }`}
            >
              <span
                className={`h-5 w-5 shrink-0 ${
                  active
                    ? "bg-blue-600"
                    : "bg-slate-500 group-hover:bg-blue-700"
                }`}
                style={{
                  maskImage: `url("${item.icon}")`,
                  WebkitMaskImage: `url("${item.icon}")`,
                  maskRepeat: "no-repeat",
                  WebkitMaskRepeat: "no-repeat",
                  maskPosition: "center",
                  WebkitMaskPosition: "center",
                  maskSize: "contain",
                  WebkitMaskSize: "contain",
                }}
              />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto rounded-2xl bg-blue-50 p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-blue-900">
          <span
            className={`h-2 w-2 rounded-full ${
              apiStatus === "online"
                ? "bg-green-500"
                : apiStatus === "checking"
                  ? "bg-amber-500"
                  : "bg-red-500"
            }`}
          />
          System Status
        </div>
        <p className="mt-2 text-xs leading-5 text-blue-700">
          {apiStatus === "online"
            ? "Backend connection established."
            : apiStatus === "checking"
              ? "Checking backend connection..."
              : "Backend connection unavailable."}
        </p>
      </div>
    </aside>
  );
}
