"use client";
import { useEffect, useState, useRef, type FormEvent } from "react";
import { FIELD_KEYS, REQUIRED_FIELDS } from "@/lib/types";
import { snapshot, registerNames, blank, type Activity, type Snapshot } from "@/lib/observer/schema";
import { AlertIcon, GlobeIcon, PersonIcon, FieldIcon, MicIcon, CheckIcon } from "@/components/icons";
import styles from "./observer.module.css";

const key = "boldidi.observer.reader";
const names = {
  name: "Patient",
  month: "Pregnancy month",
  bp: "Blood pressure",
  weight: "Weight",
  symptoms: "Symptoms",
  ifa: "Iron tablets",
  nextVisit: "Next visit",
};
function Brand() {
  return (
    <div className={styles.brand}>
      <svg width="38" height="38" viewBox="0 0 40 40" fill="none" aria-hidden>
        <rect width="40" height="40" rx="12" fill="#046c65" />
        <path d="M9 18v5m5-10v14m6-11v8m6-15v22m5-14v6" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
      Bol Didi
    </div>
  );
}
function Clock({ s }: { s: Snapshot }) {
  const [now, set] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => set(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  const t = s.start ? Math.max(0, Math.floor(((s.end || now) - s.start) / 1000)) : 0;
  return (
    <b className={styles.clock}>
      {String(Math.floor(t / 60)).padStart(2, "0")}:{String(t % 60).padStart(2, "0")}
    </b>
  );
}
function displayDate(date: string) {
  const d = new Date(date + "T00:00:00Z");
  return Number.isNaN(d.getTime())
    ? date
    : d.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
}

function ActivityRecord({ card, phase, saved }: { card: Activity; phase: string; saved: boolean }) {
  const rows = [["Patient", card.patient]];
  if (card.kind === "attempt") {
    const reasons = {
      absent: "Not at home",
      unreachable: "No answer",
      declined: "Visit declined",
      reschedule: "Rescheduling",
    };
    rows.push(
      ["Reason", reasons[card.reason]],
      [saved ? "Return visit" : "Proposed return", card.revisit ? displayDate(card.revisit) : "Date not set"],
    );
  } else {
    const attendance = {
      transport: "Not confirmed",
      pending: "Not yet arrived",
      planned: "Plans to go",
      unreachable: "Unknown",
      arrived: "Reached facility",
    };
    rows.push(["Referred on", displayDate(card.date)], ["Arrival", attendance[card.status]]);
    if (card.status === "transport") rows.push(["Barrier", "Transport unavailable"]);
    if (card.status === "unreachable") rows.push(["Contact", "No answer"]);
    rows.push(["Referral", card.status !== "arrived" ? "Open" : saved ? "Closed" : "Awaiting closure"]);
  }
  return (
    <div className={styles.scroll}>
      <div className={styles.workStatus} role="status" data-saved={saved}>
        {saved ? (
          <>
            <CheckIcon /> Saved on device
          </>
        ) : phase === "Save failed" ? (
          "Save failed · Not recorded"
        ) : phase === "Saving" ? (
          "Saving…"
        ) : (
          "Awaiting confirmation"
        )}
      </div>
      {rows.map(([label, value]) => (
        <div key={label} className={styles.field}>
          <span>{label}</span>
          <strong key={value}>
            {value}
            {label === "Patient" && <small>Register</small>}
          </strong>
        </div>
      ))}
    </div>
  );
}

function Board({ s, connection }: { s: Snapshot; connection: string }) {
  const chat = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const lastEvent = s.events.at(-1)?.at;
  const lastMessage = s.chat.at(-1)?.text;
  useEffect(() => {
    for (const el of [chat.current, log.current]) if (el) el.scrollTop = el.scrollHeight;
  }, [lastEvent, lastMessage]);
  const card = s.activity;
  const title =
    card?.kind === "referral"
      ? "Referral follow-up"
      : card?.reason === "reschedule"
        ? "Rescheduled visit"
        : "Missed visit";
  const hasRecord = FIELD_KEYS.some((k) => s.fields[k]) || !!s.validation;
  function registerStatus(i: number) {
    if (s.registers[i]) return s.registers[i];
    if (s.end) return "No update";
    const scheduled = card?.kind === "attempt" && card.revisit && (i === 1 || i === 3);
    if (card ? i !== 0 && !scheduled : !hasRecord) return "No changes";
    return s.phase === "Save failed" ? "Not saved" : "Awaiting save";
  }
  const done = REQUIRED_FIELDS.filter((k) => s.fields[k]).length;
  const percent = (100 * done) / REQUIRED_FIELDS.length;
  return (
    <div className={styles.board}>
      <header>
        <Brand />
        <span className={styles.subtitle}>Visit observer</span>
        <span className={styles.live} data-live={connection === "Live"}>
          {connection}
        </span>
        <span className={styles.phase}>{s.recording && connection === "Live" ? "Listening" : s.phase}</span>
        <span className={styles.lang}>
          <GlobeIcon size={17} />
          {s.lang}
        </span>
        <Clock s={s} />
      </header>
      <div className={styles.grid}>
        <section>
          <h2>
            <MicIcon size={19} />
            Conversation{" "}
            <span
              className={styles.wave}
              data-on={s.recording && connection === "Live"}
              aria-label={s.recording ? "Recording" : "Microphone idle"}
            >
              {[5, 12, 19, 9, 15, 6].map((n) => (
                <i key={n} style={{ height: n, animationDelay: n * 35 + "ms" }} />
              ))}
            </span>
          </h2>
          <div className={styles.scroll} ref={chat}>
            {!s.chat.length && (
              <div className={styles.empty}>
                <MicIcon size={32} />
                <strong>{s.recording && connection === "Live" ? "Listening…" : "Ready for the first message"}</strong>
                {connection === "Waiting"
                  ? "Opening the register…"
                  : "The worker’s words will appear here after each turn."}
              </div>
            )}
            {s.chat.map(({ who, text }, i) => (
              <div key={i + text} className={styles.message} data-worker={who !== "Bol Didi"}>
                <small>{who}</small>
                <p dir="auto">{text}</p>
              </div>
            ))}
          </div>
        </section>
        <section>
          <h2>
            <PersonIcon />
            {card ? title : hasRecord ? "Pregnancy visit" : "Visit record"} {!card && hasRecord && <b>{percent}%</b>}
          </h2>
          {card ? (
            <ActivityRecord card={card} phase={s.phase} saved={!!s.registers[0]} />
          ) : !hasRecord ? (
            <div className={styles.scroll}>
              <div className={styles.empty} role="status">
                <div className={styles.recordIcon}>
                  <PersonIcon size={34} />
                </div>
                <strong>Waiting for a visit</strong>
                Bol Didi will organise visit details here as the ASHA worker shares them.
              </div>
            </div>
          ) : (
            <>
              <div className={styles.progress}>
                <div style={{ width: percent + "%" }} />
              </div>
              <div className={styles.scroll}>
                <div className={styles.caption}>
                  {done} of {REQUIRED_FIELDS.length} required fields captured
                </div>
                {FIELD_KEYS.filter((k) => s.fields[k] || REQUIRED_FIELDS.includes(k)).map((k) => (
                  <div className={styles.field} key={k}>
                    <span>
                      <FieldIcon field={k} />
                      {names[k]}
                    </span>
                    {s.fields[k] ? (
                      <strong key={s.fields[k]}>
                        {s.previous[k] && <del>{s.previous[k]}</del>} <bdi>{s.fields[k]}</bdi>
                        {s.sources[k] && <small>{s.sources[k]}</small>}
                      </strong>
                    ) : (
                      <em>{s.registers[0] ? "Pending" : "Awaiting reply"}</em>
                    )}
                  </div>
                ))}
                {s.validation && (
                  <div className={styles.validation} data-warn={s.validation.startsWith("Check")}>
                    {s.validation}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
        <section>
          <h2>
            <svg width="21" height="20" viewBox="0 0 22 20" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M0 10h5l3-8 5 16 3-8h6" />
            </svg>
            Processing
          </h2>
          <div ref={log} className={styles.scroll}>
            {!s.events.length && (
              <div className={styles.empty}>Processing steps and timings appear as the visit unfolds.</div>
            )}
            {s.events.map((e, i) => (
              <div key={e.at + "-" + i} className={styles.event} data-warn={e.warn}>
                {e.label}
                {e.ms !== undefined && <small>{e.ms} ms</small>}
              </div>
            ))}
          </div>
          {!card && (
            <aside data-alert={!!s.alerts.length}>
              <strong>
                <AlertIcon size={17} />
                Clinical safety
              </strong>
              {s.alerts.length
                ? s.alerts.map((a) => <p key={a}>{a}</p>)
                : s.registers[0]
                  ? "No alerts triggered"
                  : "Checked when the visit is filed"}
            </aside>
          )}
        </section>
      </div>
      <footer>
        {registerNames(card).map((r, i) => (
          <div key={r} data-done={!!s.registers[i]}>
            <span key={s.registers[i]}>
              {s.registers[i] ? (
                <CheckIcon />
              ) : (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                  <rect x="4" y="4" width="16" height="17" rx="3" />
                  <path d={i === 3 ? "M8 2v5m8-5v5M4 10h16m-12 5h5" : "M8 9h8m-8 4h8m-8 4h5"} />
                </svg>
              )}
            </span>
            <div>
              <strong>{r}</strong>
              <p>{registerStatus(i)}</p>
            </div>
          </div>
        ))}
      </footer>
      <div className={styles.note} style={{ justifyContent: "flex-end" }}>
        <span>Read-only observer</span>
      </div>
    </div>
  );
}

export default function Observer({ embedded = false }: { embedded?: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [reader, setReader] = useState("");
  const [state, setState] = useState(() => blank());
  const [connection, setConnection] = useState("Waiting");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!embedded) {
      try {
        const saved = sessionStorage.getItem(key);
        if (saved) queueMicrotask(() => setReader(saved));
      } catch {}
      return;
    }
    function message(e: MessageEvent) {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow || e.data?.type !== "bol-visit")
        return;
      const parsed = snapshot.safeParse(e.data.state);
      setState(parsed.success ? parsed.data : blank());
      setConnection(parsed.success ? "Live" : "Waiting");
    }
    window.addEventListener("message", message);
    return () => window.removeEventListener("message", message);
  }, [embedded]);
  useEffect(() => {
    if (!reader) return;
    const ctrl = new AbortController();
    const expire = () => {
      setReader("");
      setState(blank());
      setError("Session ended. Pair again with a new code.");
      try {
        sessionStorage.removeItem(key);
      } catch {}
    };
    async function follow() {
      while (!ctrl.signal.aborted) {
        try {
          const res = await fetch("/api/observer", {
            headers: { Authorization: "Bearer " + reader },
            signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(28000)]),
            cache: "no-store",
          });
          if (res.status === 403) return expire();
          if (!res.ok || !res.body) throw Error();
          const stream = res.body.pipeThrough(new TextDecoderStream()).getReader();
          let pending = "";
          for (;;) {
            const { done, value } = await stream.read();
            if (ctrl.signal.aborted) return;
            if (done) break;
            pending += value;
            const packets = pending.split("\n\n");
            pending = packets.pop()!;
            for (const packet of packets) {
              if (!packet.startsWith("data: ")) continue;
              const next = JSON.parse(packet.slice(6));
              if (next === null) return expire();
              if (next === false) {
                setConnection("Worker offline");
                continue;
              }
              setState(snapshot.parse(next));
              setConnection("Live");
            }
          }
        } catch {
          if (ctrl.signal.aborted) return;
          setConnection("Reconnecting");
          await new Promise((r) => setTimeout(r, 1200));
        }
      }
    }
    void follow();
    return () => ctrl.abort();
  }, [reader]);
  async function pair(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code")).trim().toUpperCase();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/observer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "pair", code }),
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) {
        setError(
          res.status === 403 ? "Code invalid, expired or already used." : "Pairing unavailable right now. Try again in a moment.",
        );
        return;
      }
      const { reader } = await res.json();
      setReader(reader);
      try {
        sessionStorage.setItem(key, reader);
      } catch {}
    } catch {
      setError("Connection failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={styles.root}>
      {embedded && <iframe title="ASHA worker" ref={frame} src="/?present=1" allow="microphone" />}
      {embedded || reader ? (
        <Board s={state} connection={connection} />
      ) : (
        <form onSubmit={pair}>
          <Brand />
          <h1>Observe a live visit</h1>
          <p>
            In the worker app, open <b>Live view</b> and select <b>Share live</b>. Enter the one-time code within 3
            minutes.
          </p>
          <label>
            Session code
            <input
              name="code"
              required
              autoComplete="off"
              spellCheck={false}
              placeholder="10 characters"
              maxLength={10}
            />
          </label>
          <button disabled={busy}>{busy ? "Connecting…" : "Join as observer →"}</button>
          {error && <p role="alert">{error}</p>}
          <small>Read-only access</small>
        </form>
      )}
    </div>
  );
}
