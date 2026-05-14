import React, { useState, useEffect, useRef } from 'react';
import './App.css';

const API = '';  // Uses proxy in dev; replace with http://localhost:3001 if needed

// ─── Score color helper ───────────────────────────────────────────────────────
function scoreColor(v) {
  if (!v) return '#666';
  if (v <= 3) return '#f87171';
  if (v <= 6) return '#fbbf24';
  return '#4ade80';
}

function scoreBand(v) {
  if (!v) return '—';
  if (v <= 3) return 'NEED ATTENTION';
  if (v <= 6) return 'PRODUCTIVITY';
  return 'PERFORMANCE';
}

// ─── Tag components ──────────────────────────────────────────────────────────
function Tag({ type, children }) {
  const colors = {
    positive: { bg: 'rgba(74,222,128,0.12)', border: 'rgba(74,222,128,0.3)', text: '#4ade80' },
    negative: { bg: 'rgba(248,113,113,0.12)', border: 'rgba(248,113,113,0.3)', text: '#f87171' },
    neutral:  { bg: 'rgba(96,165,250,0.12)',  border: 'rgba(96,165,250,0.3)',  text: '#60a5fa' },
    layer1:   { bg: 'rgba(251,191,36,0.1)',   border: 'rgba(251,191,36,0.25)', text: '#fbbf24' },
    layer2:   { bg: 'rgba(74,222,128,0.1)',   border: 'rgba(74,222,128,0.25)', text: '#4ade80' },
    system:   { bg: 'rgba(74,222,128,0.1)',   border: 'rgba(74,222,128,0.25)', text: '#4ade80' },
    personal: { bg: 'rgba(251,191,36,0.1)',   border: 'rgba(251,191,36,0.25)', text: '#fbbf24' },
  };
  const c = colors[type] || { bg: '#1e1e1e', border: '#333', text: '#a0a0a0' };
  return (
    <span style={{
      display: 'inline-block', padding: '2px 8px', borderRadius: '3px',
      fontSize: '11px', fontFamily: 'IBM Plex Mono, monospace', letterSpacing: '0.05em',
      fontWeight: 600, textTransform: 'uppercase',
      background: c.bg, border: `1px solid ${c.border}`, color: c.text
    }}>
      {children}
    </span>
  );
}

// ─── Section wrapper ─────────────────────────────────────────────────────────
function Section({ title, count, children, accent }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="section">
      <button className="section-header" onClick={() => setOpen(o => !o)}>
        <span className="section-title">
          {accent && <span className="section-accent" style={{ background: accent }} />}
          {title}
          {count !== undefined && <span className="section-count">{count}</span>}
        </span>
        <span className="chevron" style={{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}>▾</span>
      </button>
      {open && <div className="section-body fade-in">{children}</div>}
    </div>
  );
}

// ─── Editable text ───────────────────────────────────────────────────────────
function EditableText({ value, onChange, multiline }) {
  const [editing, setEditing] = useState(false);
  const [local, setLocal] = useState(value);
  const ref = useRef();

  useEffect(() => { if (editing && ref.current) ref.current.focus(); }, [editing]);

  if (editing) {
    const props = {
      ref,
      value: local,
      onChange: e => setLocal(e.target.value),
      onBlur: () => { setEditing(false); onChange(local); },
      className: 'edit-input',
    };
    return multiline ? <textarea {...props} rows={3} /> : <input {...props} />;
  }

  return (
    <span className="editable" onClick={() => setEditing(true)} title="Click to edit">
      {value}
      <span className="edit-icon">✎</span>
    </span>
  );
}

// ─── Score Gauge ──────────────────────────────────────────────────────────────
function ScoreGauge({ value }) {
  const color = scoreColor(value);
  const pct = ((value - 1) / 9) * 100;
  return (
    <div className="gauge-wrap">
      <div className="gauge-number" style={{ color }}>{value ?? '?'}</div>
      <div className="gauge-bar-bg">
        <div className="gauge-bar-fill" style={{ width: `${pct}%`, background: color }} />
      </div>
      <div className="gauge-labels">
        <span style={{ color: '#f87171' }}>1</span>
        <span style={{ color: '#fbbf24' }}>5</span>
        <span style={{ color: '#4ade80' }}>10</span>
      </div>
    </div>
  );
}

// ─── Main App ────────────────────────────────────────────────────────────────
export default function App() {
  const [transcript, setTranscript] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [meta, setMeta] = useState(null);
  const [ollamaStatus, setOllamaStatus] = useState(null);
  const [samples, setSamples] = useState([]);
  const [editedResult, setEditedResult] = useState(null);
  const [accepted, setAccepted] = useState({});
  const [model, setModel] = useState('llama3.2');
  const [loadingMsg, setLoadingMsg] = useState('');

  const LOADING_MSGS = [
    'Connecting to Ollama…',
    'Reading transcript…',
    'Extracting evidence…',
    'Mapping KPIs…',
    'Detecting gaps…',
    'Generating follow-up questions…',
    'Finalizing analysis…',
  ];

  // Check Ollama on mount
  useEffect(() => {
    fetch('/api/ollama-status')
      .then(r => r.json())
      .then(d => setOllamaStatus(d))
      .catch(() => setOllamaStatus({ connected: false }));

    fetch('/api/samples')
      .then(r => r.json())
      .then(d => setSamples(d.transcripts || []));
  }, []);

  // Cycle loading messages
  useEffect(() => {
    if (!loading) return;
    let i = 0;
    setLoadingMsg(LOADING_MSGS[0]);
    const iv = setInterval(() => {
      i = (i + 1) % LOADING_MSGS.length;
      setLoadingMsg(LOADING_MSGS[i]);
    }, 2200);
    return () => clearInterval(iv);
  }, [loading]);

  async function runAnalysis() {
    if (!transcript.trim()) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setEditedResult(null);
    setAccepted({});

    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript, model })
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        setError(data.error || 'Analysis failed.');
        if (data.rawResponse) setError(e => e + '\n\nRaw output:\n' + data.rawResponse);
      } else {
        setResult(data.result);
        setEditedResult(JSON.parse(JSON.stringify(data.result)));
        setMeta(data.meta);
      }
    } catch (err) {
      setError('Network error: ' + err.message + '\n\nMake sure the backend is running on port 3001.');
    } finally {
      setLoading(false);
    }
  }

  function loadSample(s) {
    setTranscript(s.transcript);
    setResult(null);
    setError(null);
  }

  function updateScore(field, val) {
    setEditedResult(r => ({ ...r, score: { ...r.score, [field]: val } }));
  }

  function updateEvidence(i, field, val) {
    setEditedResult(r => {
      const ev = [...r.evidence];
      ev[i] = { ...ev[i], [field]: val };
      return { ...r, evidence: ev };
    });
  }

  function toggleAccept(key) {
    setAccepted(a => ({ ...a, [key]: !a[key] }));
  }

  const er = editedResult;

  return (
    <div className="app">
      {/* ── Header ── */}
      <header className="app-header">
        <div className="header-left">
          <div className="logo">
            <span className="logo-eye">◈</span>
            <div>
              <div className="logo-title">TRINETHRA</div>
              <div className="logo-sub">Supervisor Feedback Analyzer · DeepThought PDGMS</div>
            </div>
          </div>
        </div>
        <div className="header-right">
          <div className={`ollama-pill ${ollamaStatus?.connected ? 'ok' : 'err'}`}>
            <span className="pill-dot" />
            {ollamaStatus === null ? 'Checking Ollama…' :
             ollamaStatus.connected ? `Ollama · ${ollamaStatus.models?.length || 0} model(s)` :
             'Ollama offline'}
          </div>
        </div>
      </header>

      <div className="main-grid">
        {/* ── Left: Input panel ── */}
        <aside className="left-panel">
          <div className="panel-label">INPUT</div>

          {/* Sample transcripts */}
          {samples.length > 0 && (
            <div className="samples-section">
              <div className="samples-label">Sample Transcripts</div>
              {samples.map(s => (
                <button key={s.id} className="sample-btn" onClick={() => loadSample(s)}>
                  <span className="sample-name">{s.fellow.name}</span>
                  <span className="sample-co">{s.company.name}</span>
                  <span className="sample-range">Expected {s.expectedScoreRange[0]}–{s.expectedScoreRange[1]}</span>
                </button>
              ))}
            </div>
          )}

          {/* Model selector */}
          <div className="field-group">
            <label className="field-label">Ollama Model</label>
            <select className="field-select" value={model} onChange={e => setModel(e.target.value)}>
              <option value="llama3.2">llama3.2 (recommended)</option>
              <option value="llama3.1">llama3.1</option>
              <option value="mistral">mistral</option>
              <option value="phi3">phi3</option>
              <option value="gemma">gemma</option>
              <option value="gemma2">gemma2</option>
            </select>
          </div>

          {/* Transcript input */}
          <div className="field-group" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <label className="field-label">
              Supervisor Transcript
              {transcript && <span className="char-count">{transcript.length} chars</span>}
            </label>
            <textarea
              className="transcript-input"
              placeholder="Paste supervisor call transcript here…&#10;&#10;The intern will review the AI analysis before finalizing anything."
              value={transcript}
              onChange={e => setTranscript(e.target.value)}
            />
          </div>

          <button
            className={`run-btn ${loading ? 'loading' : ''}`}
            onClick={runAnalysis}
            disabled={loading || !transcript.trim()}
          >
            {loading ? (
              <><span className="spinner" /> {loadingMsg}</>
            ) : (
              <><span className="run-icon">▶</span> Run Analysis</>
            )}
          </button>

          {meta && (
            <div className="meta-bar">
              <span>Model: {meta.model}</span>
              <span>Attempts: {meta.attempts}</span>
              <span>{new Date(meta.timestamp).toLocaleTimeString()}</span>
            </div>
          )}
        </aside>

        {/* ── Right: Results panel ── */}
        <main className="right-panel">
          {!er && !loading && !error && (
            <div className="empty-state">
              <div className="empty-icon">◈</div>
              <div className="empty-title">Paste a transcript and run analysis</div>
              <div className="empty-sub">The AI will produce a draft assessment. You review, edit, and finalize each finding before it's accepted.</div>
              <div className="empty-disclaimer">
                <strong>Important:</strong> This tool assists your judgment — it does not replace it. Always review AI suggestions critically.
              </div>
            </div>
          )}

          {error && (
            <div className="error-card fade-in">
              <div className="error-title">⚠ Analysis Failed</div>
              <pre className="error-body">{error}</pre>
            </div>
          )}

          {er && (
            <div className="results fade-in">
              {/* Draft banner */}
              <div className="draft-banner">
                <span className="draft-icon">⚑</span>
                <strong>DRAFT ANALYSIS — REQUIRES HUMAN REVIEW</strong>
                <span className="draft-sub">Review each section. Edit where needed. Accept findings you agree with.</span>
              </div>

              {/* ── Score ── */}
              <Section title="Suggested Score" accent={scoreColor(er.score?.value)}>
                <div className="score-card">
                  <div className="score-left">
                    <ScoreGauge value={er.score?.value} />
                    <div className="score-band" style={{ color: scoreColor(er.score?.value) }}>
                      {scoreBand(er.score?.value)}
                    </div>
                  </div>
                  <div className="score-right">
                    <div className="score-label-row">
                      <div className="score-label-big">{er.score?.label}</div>
                      <div className="confidence-tag" data-level={er.score?.confidence}>
                        {er.score?.confidence?.toUpperCase()} CONFIDENCE
                      </div>
                    </div>
                    <div className="score-justification">
                      <EditableText
                        value={er.score?.justification}
                        onChange={v => updateScore('justification', v)}
                        multiline
                      />
                    </div>
                    {er.score?.biasesDetected?.length > 0 && (
                      <div className="biases">
                        <div className="biases-label">⚠ Supervisor Biases Detected:</div>
                        {er.score.biasesDetected.map((b, i) => (
                          <div key={i} className="bias-item">· {b}</div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div className="accept-row">
                  <button
                    className={`accept-btn ${accepted.score ? 'accepted' : ''}`}
                    onClick={() => toggleAccept('score')}
                  >
                    {accepted.score ? '✓ Score Accepted' : 'Accept Score'}
                  </button>
                  <span className="accept-hint">Edit the score or justification above before accepting</span>
                </div>
              </Section>

              {/* ── Evidence ── */}
              <Section title="Extracted Evidence" count={er.evidence?.length} accent="#60a5fa">
                {er.evidence?.length === 0 && <div className="empty-section">No evidence extracted.</div>}
                {er.evidence?.map((ev, i) => (
                  <div key={i} className={`evidence-card ${accepted[`ev-${i}`] ? 'is-accepted' : ''}`}>
                    <div className="evidence-quote">
                      <span className="quote-mark">"</span>
                      <EditableText
                        value={ev.quote}
                        onChange={v => updateEvidence(i, 'quote', v)}
                        multiline
                      />
                      <span className="quote-mark">"</span>
                    </div>
                    <div className="evidence-meta">
                      <Tag type={ev.signal}>{ev.signal}</Tag>
                      <Tag type={ev.layer}>{ev.layer === 'layer1' ? 'Layer 1 · Execution' : 'Layer 2 · Systems'}</Tag>
                      <span className="dim-label">{ev.dimension?.replace('_', ' ')}</span>
                    </div>
                    <div className="evidence-interp">
                      <EditableText
                        value={ev.interpretation}
                        onChange={v => updateEvidence(i, 'interpretation', v)}
                        multiline
                      />
                    </div>
                    <button
                      className={`accept-btn small ${accepted[`ev-${i}`] ? 'accepted' : ''}`}
                      onClick={() => toggleAccept(`ev-${i}`)}
                    >
                      {accepted[`ev-${i}`] ? '✓ Accepted' : 'Accept'}
                    </button>
                  </div>
                ))}
              </Section>

              {/* ── KPI Mapping ── */}
              <Section title="KPI Mapping" count={er.kpiMapping?.length} accent="#a78bfa">
                {er.kpiMapping?.length === 0 && (
                  <div className="empty-section">No KPI connections identified in this transcript.</div>
                )}
                <div className="kpi-grid">
                  {er.kpiMapping?.map((k, i) => (
                    <div key={i} className={`kpi-card ${accepted[`kpi-${i}`] ? 'is-accepted' : ''}`}>
                      <div className="kpi-header">
                        <span className="kpi-name">{k.kpi}</span>
                        <Tag type={k.systemOrPersonal}>{k.systemOrPersonal === 'system' ? 'Systemic' : 'Personal'}</Tag>
                      </div>
                      <div className="kpi-evidence">{k.evidence}</div>
                      <button
                        className={`accept-btn small ${accepted[`kpi-${i}`] ? 'accepted' : ''}`}
                        onClick={() => toggleAccept(`kpi-${i}`)}
                      >
                        {accepted[`kpi-${i}`] ? '✓ Accepted' : 'Accept'}
                      </button>
                    </div>
                  ))}
                </div>
              </Section>

              {/* ── Gap Analysis ── */}
              <Section title="Gap Analysis" count={er.gaps?.length} accent="#f87171">
                {er.gaps?.length === 0 && (
                  <div className="empty-section">No significant gaps detected — transcript covers all 4 assessment dimensions.</div>
                )}
                {er.gaps?.map((g, i) => (
                  <div key={i} className="gap-card">
                    <div className="gap-dim">{g.dimensionLabel || g.dimension}</div>
                    <div className="gap-detail">{g.detail}</div>
                  </div>
                ))}
              </Section>

              {/* ── Follow-up Questions ── */}
              <Section title="Suggested Follow-up Questions" count={er.followUpQuestions?.length} accent="#fbbf24">
                <div className="fq-disclaimer">Ask these in the next call. They target the gaps identified above.</div>
                {er.followUpQuestions?.map((q, i) => (
                  <div key={i} className={`fq-card ${accepted[`fq-${i}`] ? 'is-accepted' : ''}`}>
                    <div className="fq-num">Q{i + 1}</div>
                    <div className="fq-body">
                      <div className="fq-question">"{q.question}"</div>
                      <div className="fq-meta">
                        <span className="fq-target">Targets: {q.targetGap}</span>
                        <span className="fq-looking">Looking for: {q.lookingFor}</span>
                      </div>
                      <button
                        className={`accept-btn small ${accepted[`fq-${i}`] ? 'accepted' : ''}`}
                        onClick={() => toggleAccept(`fq-${i}`)}
                      >
                        {accepted[`fq-${i}`] ? '✓ Added to call sheet' : 'Add to call sheet'}
                      </button>
                    </div>
                  </div>
                ))}
              </Section>

              {/* Acceptance summary */}
              <div className="summary-bar">
                <span>
                  {Object.values(accepted).filter(Boolean).length} / {
                    1 + (er.evidence?.length || 0) + (er.kpiMapping?.length || 0) + (er.followUpQuestions?.length || 0)
                  } findings accepted
                </span>
                <span className="summary-hint">Export to be added in a future version</span>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
