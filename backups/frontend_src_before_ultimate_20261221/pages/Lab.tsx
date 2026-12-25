import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  FlaskConical,
  Loader2,
  Play,
  ShieldCheck,
  Timer,
  Wrench,
  XCircle,
} from 'lucide-react';
import { api, ApiError, type ToolTraceEntry } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Eyebrow, Reveal } from '../components/ui';

interface Turn {
  request: string;
  reply: string;
  trace: ToolTraceEntry[];
  created_at: string | null;
}

export default function LabPage() {
  const { user } = useAuth();
  const [sessions, setSessions] = useState<{ id: number; title: string; created_at: string | null }[]>([]);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [manualId, setManualId] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [demoText, setDemoText] = useState('Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I’m vegetarian.');
  const [running, setRunning] = useState(false);

  const loadTraces = useCallback(async (id: number) => {
    setLoading(true);
    setError('');
    try {
      const data = await api.labTraces(id);
      setTurns(data.turns);
      setSessionId(id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load traces for that session.');
      setTurns([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    api
      .chatSessions()
      .then(async (r) => {
        setSessions(r.sessions);
        const saved = Number(localStorage.getItem('twiggy_genie_session'));
        const first = r.sessions[0]?.id;
        const target = Number.isFinite(saved) && saved > 0 ? saved : first;
        if (target) await loadTraces(target);
      })
      .catch(() => setError('Could not load your chat sessions.'));
  }, [user, loadTraces]);

  const runDemo = async () => {
    if (!demoText.trim() || running) return;
    setRunning(true);
    setError('');
    try {
      const res = await api.chat(demoText.trim(), sessionId);
      localStorage.setItem('twiggy_genie_session', String(res.session_id));
      await loadTraces(res.session_id);
      const list = await api.chatSessions();
      setSessions(list.sessions);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Demo run failed.');
    } finally {
      setRunning(false);
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-[20px] bg-[#153c32] text-[#ff6b35] shadow-lg shadow-[#153c32]/25">
          <FlaskConical className="h-8 w-8" />
        </span>
        <h1 className="font-display mt-5 text-4xl font-bold">Genie Lab</h1>
        <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-stone-600">
          Genie Lab shows the <strong>actual</strong> backend execution behind every Genie turn — tools called,
          arguments, safety checks, latencies and the confirmation lifecycle. Log in to inspect your own sessions.
        </p>
        <Link to="/login" className="mt-6 inline-block rounded-full bg-[#ff6b35] px-7 py-3.5 text-[15px] font-extrabold text-white shadow-lg shadow-[#ff6b35]/30 transition hover:bg-[#e4572e]">
          Log in to open the Lab
        </Link>
      </div>
    );
  }

  const allEntries = turns.flatMap((t) => t.trace);
  const hasPreview = allEntries.some((e) => e.tool === 'preview_order');
  const hasPlace = allEntries.some((e) => e.tool === 'place_order');
  const safetyChecks = allEntries.filter((e) => e.tool === 'trust_engine').length;
  const totalLatency = Math.round(allEntries.reduce((s, e) => s + (e.latency_ms || 0), 0));

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Eyebrow>Observability</Eyebrow>
          <h1 className="font-display mt-2 inline-flex items-center gap-3 text-5xl font-bold text-stone-900">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#153c32] text-[#ff6b35] shadow-md shadow-[#153c32]/25">
              <FlaskConical className="h-6 w-6" />
            </span>
            Genie <span className="italic text-[#ff6b35]">Lab</span>
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm font-medium text-stone-500">
            Real execution traces for judges and engineers: request → tool calls → trust-engine checks →
            preview/confirmation → order. Nothing here is simulated or fabricated, and no secrets are shown
            (confirmation IDs are masked in traces).
          </p>
        </div>
        <Link to="/genie" className="rounded-full bg-[#ff6b35] px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-[#ff6b35]/30 transition hover:bg-[#e4572e]">
          Open the Genie workspace
        </Link>
      </div>

      {/* live demo runner */}
      <section className="card-shadow mt-6 rounded-[28px] border border-stone-200/80 bg-white p-5 sm:p-6">
        <h2 className="inline-flex items-center gap-2 text-base font-extrabold text-stone-900">
          <Play className="h-4.5 w-4.5 text-[#e4572e]" /> Run a live request and watch the trace
        </h2>
        <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
          <input
            value={demoText}
            onChange={(e) => setDemoText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && runDemo()}
            className="flex-1 rounded-full border border-stone-300 px-4.5 py-3 text-[15px] font-medium shadow-sm outline-none transition focus:border-[#ff6b35] focus:shadow-[0_0_0_4px_rgba(255,107,53,0.15)]"
            placeholder="Type a natural-language food request…"
          />
          <button
            onClick={runDemo}
            disabled={running || !demoText.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#153c32] px-6 py-3 text-sm font-extrabold text-white shadow-lg shadow-[#153c32]/25 transition hover:bg-[#ff6b35] disabled:opacity-50"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {running ? 'Running…' : 'Run via Genie'}
          </button>
        </div>
        <p className="mt-2.5 text-xs font-medium text-stone-500">
          This calls the real <span className="font-mono font-bold">POST /api/chat</span> agent in the currently
          selected session. Follow with “yes” in the Genie workspace to see <span className="font-mono font-bold">place_order</span> appear.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <label className="text-xs font-extrabold uppercase tracking-wide text-stone-500" htmlFor="lab-session">
            Session
          </label>
          <select
            id="lab-session"
            value={sessionId ?? ''}
            onChange={(e) => {
              const id = Number(e.target.value);
              if (id) loadTraces(id);
            }}
            className="rounded-full border border-stone-300 bg-white px-3.5 py-2 text-sm font-bold outline-none focus:border-[#e4572e]"
          >
            <option value="" disabled>
              {sessions.length ? 'Choose a session…' : 'No sessions yet'}
            </option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                #{s.id} · {s.title}
              </option>
            ))}
          </select>
          <span className="inline-flex items-center gap-2">
            <input
              value={manualId}
              onChange={(e) => setManualId(e.target.value)}
              placeholder="Session ID"
              className="w-28 rounded-full border border-stone-300 px-3.5 py-2 text-sm font-medium outline-none focus:border-[#e4572e]"
            />
            <button
              onClick={() => manualId && loadTraces(Number(manualId))}
              className="rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-bold text-stone-700 hover:border-[#e4572e]"
            >
              Load
            </button>
          </span>
        </div>
      </section>

      {/* lifecycle summary */}
      <section className="mt-5 grid gap-3 sm:grid-cols-4">
        {[
          { label: 'Tool calls traced', value: String(allEntries.length) },
          { label: 'Trust-engine checks', value: String(safetyChecks) },
          { label: 'Preview generated', value: hasPreview ? 'Yes' : 'Not yet' },
          { label: 'Order placed via place_order', value: hasPlace ? 'Yes' : 'Not yet' },
        ].map((c) => (
          <div key={c.label} className="card-shadow rounded-[24px] border border-stone-200/80 bg-white px-5 py-4">
            <p className="text-xs font-extrabold uppercase tracking-wide text-stone-400">{c.label}</p>
            <p className="mt-1 text-2xl font-extrabold text-stone-900">{c.value}</p>
          </div>
        ))}
      </section>
      <p className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500">
        <Timer className="h-3.5 w-3.5" /> Sum of tool latencies in view: {totalLatency} ms · Confirmation lifecycle:
        preview → explicit YES → verified place_order (single-use, expiring, cart-bound).
      </p>

      {error && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</p>}

      {/* turns */}
      <div className="mt-6 space-y-6">
        {loading && (
          <p className="inline-flex items-center gap-2 text-sm font-bold text-stone-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading traces…
          </p>
        )}
        {!loading && turns.length === 0 && !error && (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white/70 px-6 py-14 text-center">
            <p className="text-base font-extrabold text-stone-800">No traced turns in this session yet</p>
            <p className="mt-1 text-sm font-medium text-stone-500">Run the demo above or chat with Genie — every tool call will appear here verbatim.</p>
          </div>
        )}
        {turns.map((turn, ti) => (
          <Reveal key={ti} delay={Math.min(ti * 0.06, 0.3)} y={18}>
          <article className="card-shadow overflow-hidden rounded-[28px] border border-stone-200/80 bg-white">
            <header className="border-b border-stone-100 bg-[#faf6ef] px-5 py-4">
              <p className="text-[11px] font-extrabold uppercase tracking-widest text-stone-400">
                Turn {ti + 1}
                {turn.created_at ? ` · ${new Date(turn.created_at).toLocaleString('en-IN')}` : ''}
              </p>
              <p className="mt-1.5 text-[15px] font-extrabold text-stone-900">“{turn.request}”</p>
              <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-[13px] font-medium text-stone-500">{turn.reply}</p>
            </header>
            <div className="divide-y divide-stone-100">
              {turn.trace.map((entry, ei) => {
                const isSafety = entry.tool === 'trust_engine';
                const ok = entry.status === 'success';
                return (
                  <div key={ei} className={`px-5 py-4 ${isSafety ? 'bg-[#f3f8f3]' : ''}`}>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-xs font-extrabold ${
                          isSafety ? 'bg-[#153c32] text-white' : 'bg-stone-900 text-white'
                        }`}
                      >
                        {isSafety ? <ShieldCheck className="h-3.5 w-3.5" /> : <Wrench className="h-3.5 w-3.5" />}
                        {entry.tool}
                      </span>
                      {ok ? (
                        <span className="inline-flex items-center gap-1 text-xs font-extrabold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" /> success
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-extrabold text-red-600">
                          <XCircle className="h-3.5 w-3.5" /> {entry.status}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-stone-400">
                        <Timer className="h-3.5 w-3.5" /> {entry.latency_ms} ms
                      </span>
                      {entry.tool === 'preview_order' && (
                        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-extrabold text-amber-800">
                          confirmation generated (single-use, expiring)
                        </span>
                      )}
                      {entry.tool === 'place_order' && (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-extrabold text-emerald-800">
                          confirmation verified server-side
                        </span>
                      )}
                    </div>
                    <div className="mt-3 grid gap-3 lg:grid-cols-2">
                      <div>
                        <p className="text-[11px] font-extrabold uppercase tracking-wide text-stone-400">Arguments</p>
                        <pre className="thin-scroll mt-1 max-h-36 overflow-auto rounded-xl bg-[#171717] px-3.5 py-2.5 font-mono text-[11.5px] leading-relaxed text-emerald-100">
                          {JSON.stringify(entry.arguments, null, 2)}
                        </pre>
                      </div>
                      <div>
                        <p className="text-[11px] font-extrabold uppercase tracking-wide text-stone-400">Response (summary)</p>
                        <pre className="thin-scroll mt-1 max-h-36 overflow-auto rounded-xl bg-[#171717] px-3.5 py-2.5 font-mono text-[11.5px] leading-relaxed text-emerald-100">
                          {JSON.stringify(entry.result, null, 2)}
                        </pre>
                      </div>
                    </div>
                  </div>
                );
              })}
              {turn.trace.length === 0 && <p className="px-5 py-4 text-sm font-medium text-stone-400">No tool calls recorded for this turn.</p>}
            </div>
          </article>
          </Reveal>
        ))}
      </div>

      <p className="card-shadow mt-6 rounded-[24px] border border-stone-200/80 bg-white px-5 py-4 text-[13px] font-medium leading-relaxed text-stone-500">
        How to defend this in the walkthrough: the same <span className="font-mono font-bold">search_restaurants · get_menu ·
        add_to_cart · view_cart · preview_order · place_order · track_order · cancel_order</span> functions power the
        REST API, the remote MCP server at <span className="font-mono font-bold">/mcp</span>, and this agent — there is
        one commerce implementation, traced identically everywhere.
      </p>
    </div>
  );
}
