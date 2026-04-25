"use client";

import { useConvexAuth, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { api } from "../../convex/_generated/api";

export default function AdminPage() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const isAdmin = useQuery(api.admin.isAdmin);
  const stats = useQuery(api.admin.getStats);
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/login");
    }
  }, [isLoading, isAuthenticated, router]);

  useEffect(() => {
    if (isAdmin === false) {
      router.replace("/");
    }
  }, [isAdmin, router]);

  if (isLoading || isAdmin === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <span className="text-sm" style={{ color: "#919191" }}>Loading…</span>
      </div>
    );
  }

  if (!isAdmin) return null;

  return (
    <div className="min-h-screen bg-white">
      <nav
        className="flex items-center justify-between px-6 py-4"
        style={{ borderBottom: "1px solid #e8e8e8" }}
      >
        <span
          className="text-sm font-bold uppercase"
          style={{ letterSpacing: "0.12em", color: "#111111" }}
        >
          TodoAI
        </span>
        <div className="flex items-center gap-5 text-sm">
          <a href="/" style={{ color: "#666666" }} className="transition-colors hover:text-black">
            Dashboard
          </a>
          <span
            className="font-semibold uppercase"
            style={{ fontSize: "11px", letterSpacing: "0.08em", color: "#00bbff" }}
          >
            Admin
          </span>
        </div>
      </nav>

      <main className="mx-auto max-w-4xl px-6 py-12">
        <h1
          className="mb-8 font-semibold uppercase"
          style={{ fontSize: "11px", letterSpacing: "0.12em", color: "#919191" }}
        >
          Admin Panel
        </h1>

        {stats === undefined ? (
          <p className="text-sm" style={{ color: "#919191" }}>Loading stats…</p>
        ) : stats === null ? (
          <p className="text-sm" style={{ color: "#d1322d" }}>Access denied.</p>
        ) : (
          <>
            {/* Summary cards */}
            <div className="mb-10 grid grid-cols-3 gap-4">
              <StatCard label="Total Users" value={stats.totalUsers} />
              <StatCard label="Total Tasks" value={stats.totalTasks} />
              <StatCard
                label="Completion Rate"
                value={
                  stats.totalTasks > 0
                    ? `${Math.round((stats.totalCompleted / stats.totalTasks) * 100)}%`
                    : "—"
                }
              />
            </div>

            {/* User table */}
            <div>
              <p
                className="mb-3 font-semibold uppercase"
                style={{ fontSize: "10px", letterSpacing: "0.11em", color: "#919191" }}
              >
                Users ({stats.totalUsers})
              </p>
              <div style={{ border: "1px solid #e8e8e8", borderRadius: "6px", overflow: "hidden" }}>
                <table className="w-full text-sm">
                  <thead>
                    <tr style={{ borderBottom: "1px solid #e8e8e8", backgroundColor: "#fafafa" }}>
                      <th className="px-4 py-2 text-left font-semibold" style={{ color: "#919191", fontSize: "11px", letterSpacing: "0.05em" }}>
                        Email
                      </th>
                      <th className="px-4 py-2 text-right font-semibold" style={{ color: "#919191", fontSize: "11px", letterSpacing: "0.05em" }}>
                        Tasks
                      </th>
                      <th className="px-4 py-2 text-right font-semibold" style={{ color: "#919191", fontSize: "11px", letterSpacing: "0.05em" }}>
                        Done
                      </th>
                      <th className="px-4 py-2 text-left font-semibold" style={{ color: "#919191", fontSize: "11px", letterSpacing: "0.05em" }}>
                        Role
                      </th>
                      <th className="px-4 py-2 text-left font-semibold" style={{ color: "#919191", fontSize: "11px", letterSpacing: "0.05em" }}>
                        Joined
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.users.map((u) => (
                      <tr
                        key={u.id}
                        style={{ borderBottom: "1px solid #f0f0f0" }}
                      >
                        <td className="px-4 py-3" style={{ color: "#1a1a1a" }}>
                          {u.email}
                        </td>
                        <td className="px-4 py-3 text-right" style={{ color: "#666666" }}>
                          {u.taskCount}
                        </td>
                        <td className="px-4 py-3 text-right" style={{ color: "#666666" }}>
                          {u.completedCount}
                        </td>
                        <td className="px-4 py-3">
                          {u.role === "admin" ? (
                            <span
                              className="rounded px-2 py-0.5 text-xs font-semibold uppercase"
                              style={{ backgroundColor: "#e8f7ff", color: "#00bbff", letterSpacing: "0.05em" }}
                            >
                              Admin
                            </span>
                          ) : (
                            <span style={{ color: "#919191", fontSize: "12px" }}>User</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs" style={{ color: "#919191" }}>
                          {new Date(u.createdAt).toLocaleDateString(undefined, {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div
      className="rounded-lg px-5 py-4"
      style={{ border: "1px solid #e8e8e8" }}
    >
      <p
        className="mb-1 font-semibold uppercase"
        style={{ fontSize: "10px", letterSpacing: "0.11em", color: "#919191" }}
      >
        {label}
      </p>
      <p className="text-2xl font-semibold" style={{ color: "#111111" }}>
        {value}
      </p>
    </div>
  );
}
