import { useCallback, useEffect, useState } from "react";
import { errText } from "../netGuard";
import { getActor } from "../actor";

/**
 * The close calendar's own configuration.
 *
 * The calendar used to be a rule's output with no way for a controller to disagree with it. This
 * sets the eight close days and moves an individual reconciliation, and the server decides whether
 * the change is possible: dates must run in order and skip weekends, a move needs a reason, no row
 * moves more than two stages, and a P1 control may not land after BD3.
 *
 * The panel says which calendar you are looking at. Until someone saves one it is the rule's
 * proposal; after that it carries the name and the reason against it, and every refusal stays
 * listed with the rule it broke.
 */

interface Calendar {
  mode: string;
  configured_by: string | null;
  configured_at: string | null;
  reason: string | null;
  dates: Record<string, string>;
  placements: Record<string, string>;
  moved: { id: string; name: string; priority: string; from: string; to: string }[];
  checks: { rule: string; result: string }[];
  refused: { at: string; actor: string; rule: string; detail: string }[];
  storage: { path: string | null; durable: boolean };
}

const STAGES = ["BD0", "BD1", "BD2", "BD3", "BD4", "BD5", "BD6", "BD7"];

export function CloseCalendarConfig({ onConfigured }: { onConfigured?: () => void }) {
  const [calendar, setCalendar] = useState<Calendar | null>(null);
  const [dates, setDates] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/close/calendar");
      if (!response.ok) throw new Error(`calendar: HTTP ${response.status}`);
      const body = (await response.json()) as Calendar;
      setCalendar(body);
      setDates(body.dates ?? {});
    } catch (failure) {
      setNotice(errText(failure));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setBusy(true);
    setProblems([]);
    setNotice("");
    try {
      const response = await fetch("/api/close/calendar", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-volt-actor": getActor() },
        body: JSON.stringify({ actor: getActor(), reason, dates }),
      });
      const body = (await response.json()) as { ok?: boolean; problems?: string[]; calendar?: Calendar; error?: string };
      if (response.ok && body.ok) {
        setCalendar(body.calendar ?? null);
        setNotice(`Saved: ${Object.keys(dates).filter((stage) => dates[stage]).length} close days configured.`);
        onConfigured?.();
      } else {
        setProblems(body.problems ?? [body.error ?? `HTTP ${response.status}`]);
      }
    } catch (failure) {
      setProblems([errText(failure)]);
    } finally {
      setBusy(false);
    }
  };

  if (!calendar) return null;

  return (
    <div className="cc">
      <div className="cc-head">
        <span className={`mr-chip ${calendar.mode === "configured" ? "ok" : ""}`}>{calendar.mode}</span>
        {calendar.configured_by && (
          <span className="cc-by">
            by {calendar.configured_by} on {calendar.configured_at?.slice(0, 16).replace("T", " ")}
          </span>
        )}
        <span className="cc-store">
          {calendar.storage.durable ? `kept in ${calendar.storage.path}` : "kept in memory: set VOLT_STATE_DIR to keep it"}
        </span>
      </div>

      <div className="cc-dates">
        {STAGES.map((stage) => (
          <label key={stage}>
            <span>{stage}</span>
            <input
              type="date"
              value={dates[stage] ?? ""}
              onChange={(event) => setDates((current) => ({ ...current, [stage]: event.target.value }))}
              aria-label={`${stage} close date`}
            />
          </label>
        ))}
      </div>
      <div className="cc-bar">
        <input
          type="text"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Why the calendar moves (required for any placement change)"
          aria-label="Reason for the calendar change"
        />
        <button type="button" onClick={() => void save()} disabled={busy}>
          {busy ? "Saving…" : "Save calendar"}
        </button>
      </div>

      {notice && <p className="gv-notice ok">{notice}</p>}
      {problems.length > 0 && (
        <ul className="cc-problems">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}

      {calendar.moved.length > 0 && (
        <ul className="cc-moved">
          {calendar.moved.map((row) => (
            <li key={row.id}>
              <b>{row.id}</b> {row.priority} {row.from} → {row.to} {row.name}
            </li>
          ))}
        </ul>
      )}

      {calendar.refused.length > 0 && (
        <ul className="cc-refused">
          {calendar.refused.map((row) => (
            <li key={`${row.at}-${row.rule}`}>
              <span>{row.at.slice(11, 19)}</span>
              <span>{row.actor}</span>
              <span>{row.rule}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
