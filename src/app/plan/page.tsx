"use client";

import * as React from "react";
import Link from "next/link";

import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { cn } from "@/lib/cn";

type TransferStatus = "transfers" | "partial" | "no_match" | "unknown";

type CourseResult = {
  id: string;
  fromInstitution: string;
  toInstitution: string;
  courseCode: string;
  courseName: string;
  credits: number;
  status: TransferStatus;
  equivalentCourse?: string;
};

const PLAN_STORAGE_KEY = "transferPlan:v1";

function statusLabel(status: TransferStatus) {
  switch (status) {
    case "transfers":
      return "✅ Transfers";
    case "partial":
      return "⚠️ Partial";
    case "no_match":
      return "❌ No Match";
    case "unknown":
      return "❓ Unknown";
  }
}

function statusPillClasses(status: TransferStatus) {
  switch (status) {
    case "transfers":
      return "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900";
    case "partial":
      return "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-900";
    case "no_match":
      return "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:ring-rose-900";
    case "unknown":
      return "bg-zinc-50 text-zinc-700 ring-zinc-200 dark:bg-zinc-900/40 dark:text-zinc-200 dark:ring-zinc-800";
  }
}

function loadPlan(): CourseResult[] {
  try {
    const raw = window.localStorage.getItem(PLAN_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CourseResult[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistPlan(next: CourseResult[]) {
  window.localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(next));
}

export default function PlanPage() {
  const [plan, setPlan] = React.useState<CourseResult[]>([]);

  React.useEffect(() => {
    setPlan(loadPlan());
  }, []);

  const totalCredits = plan.reduce((sum, c) => sum + (c.credits || 0), 0);

  const summary = React.useMemo(() => {
    const counts: Record<TransferStatus, number> = {
      transfers: 0,
      partial: 0,
      no_match: 0,
      unknown: 0,
    };
    for (const c of plan) counts[c.status] += 1;
    return counts;
  }, [plan]);

  function remove(id: string) {
    const next = plan.filter((c) => c.id !== id);
    setPlan(next);
    persistPlan(next);
  }

  function clearAll() {
    setPlan([]);
    persistPlan([]);
  }

  return (
    <div className="min-h-screen bg-zinc-50 px-4 py-6 text-zinc-900 dark:bg-black dark:text-zinc-50">
      <div className="mx-auto w-full max-w-4xl">
        <header className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              Transfer plan
            </p>
            <h1 className="text-xl font-semibold tracking-tight">Saved courses</h1>
          </div>
          <Link
            href="/"
            className="text-sm font-medium text-zinc-700 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-white"
          >
            Back to search
          </Link>
        </header>

        <div className="mt-5 grid gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Summary</CardTitle>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                {plan.length} course{plan.length === 1 ? "" : "s"} saved • {totalCredits} total
                credits
              </p>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(
                  [
                    ["transfers", "✅ Transfers"],
                    ["partial", "⚠️ Partial"],
                    ["no_match", "❌ No Match"],
                    ["unknown", "❓ Unknown"],
                  ] as const
                ).map(([key, label]) => (
                  <div
                    key={key}
                    className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm dark:border-zinc-800 dark:bg-zinc-950"
                  >
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">{label}</p>
                    <p className="mt-1 text-xl font-semibold">{summary[key]}</p>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
                <Button
                  variant="secondary"
                  onClick={clearAll}
                  disabled={plan.length === 0}
                >
                  Clear plan
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Courses</CardTitle>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                Your saved courses across transfer pairs.
              </p>
            </CardHeader>
            <CardContent>
              {plan.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-200 p-4 text-sm text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
                  No saved courses yet. Go back to search and tap “Save” on a
                  result.
                </div>
              ) : (
                <div className="grid gap-3">
                  {plan.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-950"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                              {c.courseCode}
                            </p>
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ring-1",
                                statusPillClasses(c.status),
                              )}
                            >
                              {statusLabel(c.status)}
                            </span>
                          </div>

                          <p className="mt-1 truncate text-sm text-zinc-700 dark:text-zinc-300">
                            {c.courseName}
                          </p>

                          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                            {c.credits} credits
                            {c.equivalentCourse
                              ? ` • Equivalent: ${c.equivalentCourse}`
                              : ""}
                          </p>

                          <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                            From: {c.fromInstitution} → To: {c.toInstitution}
                          </p>
                        </div>

                        <Button
                          variant="ghost"
                          size="sm"
                          className="shrink-0 text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/30"
                          onClick={() => remove(c.id)}
                        >
                          Remove
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <footer className="pb-8 pt-2 text-center text-xs text-zinc-500 dark:text-zinc-500">
            Export + account sync will come in a later MVP iteration.
          </footer>
        </div>
      </div>
    </div>
  );
}
