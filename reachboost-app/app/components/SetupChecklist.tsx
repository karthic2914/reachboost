"use client";

import { useCallback, useEffect, useState } from "react";

type Check = { group: string; label: string; state: "done" | "action" | "waiting"; detail: string };
const looks = { done: ["bi-check-circle-fill", "#176b54", "Working"], action: ["bi-exclamation-circle-fill", "#a15c00", "Needs you"], waiting: ["bi-clock", "#56635b", "Waiting"] } as const;

export default function SetupChecklist() {
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/readiness", { cache: "no-store" }), data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setChecks(data.checks); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "The checklist is unavailable."); }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);

  if (!checks) return <div className="card-body">{error || "Checking…"}</div>;
  return (
    <div className="card-body">
      <div className="d-flex justify-content-between align-items-center gap-3"><strong>{checks.filter(c => c.state === "done").length} of {checks.length} working</strong><button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => void load()}>Check again</button></div>
      {error && <p role="alert" className="mt-2 mb-0">{error}</p>}
      {[...new Set(checks.map(c => c.group))].map(group => <section key={group} className="mt-3">
        <h3 className="h6 fw-semibold mb-1">{group}</h3>
        <ul className="list-unstyled mb-0">{checks.filter(c => c.group === group).map(c => <li key={c.label} className="d-flex gap-3 py-2 border-bottom">
          <i className={"bi " + looks[c.state][0]} style={{ color: looks[c.state][1] }} aria-hidden="true" />
          <div className="flex-grow-1">{c.label}<div className="small text-secondary">{c.detail}</div></div>
          <span className="small fw-semibold text-nowrap" style={{ color: looks[c.state][1] }}>{looks[c.state][2]}</span>
        </li>)}</ul>
      </section>)}
    </div>
  );
}
