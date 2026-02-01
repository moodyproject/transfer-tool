"use client";

import * as React from "react";

import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Combobox } from "@/components/ui/Combobox";

type Institution = {
  id: string;
  name: string;
  shortName: string | null;
  state: string | null;
  type: string;
};

type Equivalency = {
  id: string;
  equivalencyType: string;
  creditsTransferred: string;
  minimumGrade: string | null;
  notes: string | null;
  isVerified: boolean;
  sourceCourse: { id: string; code: string; title: string; credits: string };
  targetCourse: { id: string; code: string; title: string; credits: string } | null;
};

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(await res.text());
  return res.json() as Promise<T>;
}

export function TransferSearch() {
  const [institutions, setInstitutions] = React.useState<Institution[]>([]);
  const [sourceInstitutionId, setSourceInstitutionId] = React.useState<string>("");
  const [targetInstitutionId, setTargetInstitutionId] = React.useState<string>("");
  const [q, setQ] = React.useState<string>("");

  const [results, setResults] = React.useState<Equivalency[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let mounted = true;
    fetchJson<{ items: Institution[] }>("/api/institutions?limit=200")
      .then((data) => {
        if (!mounted) return;
        setInstitutions(data.items);
      })
      .catch((e) => {
        if (!mounted) return;
        setError(e instanceof Error ? e.message : "Failed to load institutions");
      });
    return () => {
      mounted = false;
    };
  }, []);

  const institutionOptions = React.useMemo(
    () =>
      institutions.map((i) => ({
        value: i.id,
        label: `${i.shortName ? i.shortName + " — " : ""}${i.name}${i.state ? ` (${i.state})` : ""}`,
      })),
    [institutions],
  );

  async function runSearch() {
    setError(null);
    if (!sourceInstitutionId || !targetInstitutionId) {
      setError("Pick both a source and target institution.");
      return;
    }

    setLoading(true);
    try {
      const url = new URL("/api/equivalencies/search", window.location.origin);
      url.searchParams.set("sourceInstitutionId", sourceInstitutionId);
      url.searchParams.set("targetInstitutionId", targetInstitutionId);
      if (q.trim()) url.searchParams.set("q", q.trim());
      const data = await fetchJson<{ items: Equivalency[] }>(url.toString());
      setResults(data.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-10">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
          College credit transfer lookup
        </h1>
        <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
          Select a source and target institution, then search for a course code or title.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Search</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1 text-xs font-medium text-zinc-600 dark:text-zinc-300">
                From
              </div>
              <Combobox
                value={sourceInstitutionId}
                onChange={setSourceInstitutionId}
                options={institutionOptions}
                placeholder="Search source institution..."
              />
            </div>
            <div>
              <div className="mb-1 text-xs font-medium text-zinc-600 dark:text-zinc-300">
                To
              </div>
              <Combobox
                value={targetInstitutionId}
                onChange={setTargetInstitutionId}
                options={institutionOptions}
                placeholder="Search target institution..."
              />
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder='Try "MATH" or "Calculus"'
            />
            <Button onClick={runSearch} disabled={loading} className="sm:w-32">
              {loading ? "Searching…" : "Search"}
            </Button>
          </div>

          {error ? (
            <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900/40 dark:bg-red-950/40 dark:text-red-200">
              {error}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div className="mt-6">
        <div className="mb-2 text-sm font-medium text-zinc-700 dark:text-zinc-300">
          Results {results.length ? `(${results.length})` : ""}
        </div>

        {results.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-200 p-6 text-sm text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
            No results yet. Run a search to see transfer equivalencies.
          </div>
        ) : (
          <div className="space-y-3">
            {results.map((r) => (
              <Card key={r.id}>
                <CardContent className="pt-5">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                        {r.sourceCourse.code} — {r.sourceCourse.title}
                      </div>
                      <div className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                        Transfers as:{" "}
                        <span className="font-medium text-zinc-900 dark:text-zinc-100">
                          {r.targetCourse ? `${r.targetCourse.code} — ${r.targetCourse.title}` : "Elective / unspecified"}
                        </span>
                      </div>
                    </div>

                    <div className="text-xs text-zinc-600 dark:text-zinc-400 sm:text-right">
                      <div>
                        Type: <span className="font-medium">{r.equivalencyType}</span>
                      </div>
                      <div>
                        Credits: <span className="font-medium">{r.creditsTransferred}</span>
                      </div>
                      {r.minimumGrade ? (
                        <div>
                          Min grade: <span className="font-medium">{r.minimumGrade}</span>
                        </div>
                      ) : null}
                      <div>
                        Verified: <span className="font-medium">{r.isVerified ? "Yes" : "No"}</span>
                      </div>
                    </div>
                  </div>

                  {r.notes ? (
                    <div className="mt-3 text-sm text-zinc-700 dark:text-zinc-300">
                      {r.notes}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <div className="mt-10 text-xs leading-5 text-zinc-500 dark:text-zinc-500">
        Demo app: seeded data only. Add your own institutions/courses via seed scripts or admin tooling.
      </div>
    </div>
  );
}
