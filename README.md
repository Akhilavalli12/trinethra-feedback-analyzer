# Trinethra — Supervisor Feedback Analyzer

> DeepThought PDGMS · Software Developer Internship Assignment

Trinethra ("Three Eyes" in Sanskrit) is an AI-assisted analysis tool for DeepThought's internal team. It takes a supervisor call transcript, runs it through a local LLM via Ollama, and produces a structured draft assessment that a psychology intern can review, edit, and finalize.

The tool assists the intern's judgment — it does not replace it. Every AI-suggested finding can be accepted, edited, or rejected.

---

## Setup Instructions

### Prerequisites
- Node.js 18+ installed
- [Ollama](https://ollama.com) installed and running

### Step 1 — Install Ollama and pull a model

```bash
# Download from https://ollama.com and install, then:
ollama pull llama3.2

# Verify it's working:
ollama run llama3.2 "Hello"
# You should see a response. Press Ctrl+C to exit.

# Keep Ollama running in background (it starts automatically after install on most systems)
# If not, run: ollama serve
```

### Step 2 — Backend

```bash
cd backend
npm install
npm start
# Backend runs on http://localhost:3001
```

### Step 3 — Frontend (new terminal)

```bash
cd frontend
npm install
npm start
# Frontend opens at http://localhost:3000
```

### Step 4 — Use the app

1. Open `http://localhost:3000`
2. The green "Ollama" indicator in the header confirms the connection
3. Click a sample transcript (Karthik, Meena, or Anil) to load it, or paste your own
4. Click **Run Analysis**
5. Review each section of the output — edit any finding, then accept it

---

## Ollama Model Choice

**Recommended: `llama3.2`** (default)

| Model | Size | Why |
|---|---|---|
| `llama3.2` | ~2GB | Best balance of reasoning quality and speed on most laptops. Handles structured JSON output reliably. |
| `mistral` | ~4GB | Stronger reasoning, better for ambiguous transcripts. Use if llama3.2 gives inconsistent scores. |
| `phi3` | ~2GB | Faster on CPU-only machines. |
| `gemma2` | ~5GB | Highest quality but requires more RAM. |

I chose `llama3.2` because the assignment target is a 10-minute workflow — latency matters as much as quality. The prompt engineering (low temperature, explicit JSON schema, scoring examples) compensates for the smaller model size.

---

## Architecture

```
Browser (React)
    │
    │  POST /api/analyze { transcript, model }
    ▼
Express Backend (Node.js, port 3001)
    │  buildAnalysisPrompt(transcript)
    │  POST /api/generate
    ▼
Ollama (local HTTP API, port 11434)
    │  llama3.2 (or selected model)
    ▼
JSON response → extractJSON() → normalizeResult()
    │
    ▼
Browser: Score + Evidence + KPI Map + Gaps + Follow-up Questions
```

**Frontend** (`/frontend`): React SPA. Single-page, two-column layout. Left: transcript input + sample loader. Right: structured analysis output with inline editing and accept/reject per finding.

**Backend** (`/backend`): Express. One primary endpoint (`POST /api/analyze`). Loads `rubric.json` at startup. Builds a domain-specific prompt, sends to Ollama, parses JSON response with 3-attempt retry and fallback extraction logic.

**Ollama**: Runs as a local background service. No API key. No internet. No cost.

---

## Design Challenges Tackled

### Challenge 1: One Prompt or Many?

**Decision: One prompt, low temperature.**

I evaluated splitting into 4 calls (evidence extraction → scoring → gap analysis → follow-up questions). The problem: coordinating 4 sequential LLM calls on a local 3B model added 60-90 seconds of latency and required handling partial failures mid-pipeline. For a tool targeting a 10-minute workflow, that's too slow.

Instead, I designed a single dense prompt that:
- Provides the full rubric inline (score descriptions + signals)
- Gives explicit scoring examples for the critical 6-vs-7 boundary
- Lists all 4 assessment dimensions and 8 KPIs
- Warns the model about the 5 supervisor biases by name
- Specifies the exact JSON schema with field-level instructions

Temperature is set to 0.1 (near-deterministic) to maximize JSON consistency. The tradeoff: less creative follow-up questions. Worth it for reliability.

### Challenge 2: Structured Output Reliability

LLMs don't always return clean JSON. My extraction pipeline:

1. Strip markdown code fences (` ```json `)
2. Try direct `JSON.parse()`
3. Find first `{` and last `}` and parse that substring
4. Fix common issues (trailing commas) and retry
5. If still unparseable after 3 full Ollama attempts → return 422 with raw response

The `normalizeResult()` function fills in missing fields with safe defaults so partial outputs still render rather than crashing the UI. In practice, llama3.2 at temperature 0.1 returns valid JSON >95% of the time with this prompt.

### Challenge 4: Showing Uncertainty

Every output section is explicitly framed as a draft. The UI:
- Shows a prominent "DRAFT ANALYSIS — REQUIRES HUMAN REVIEW" banner
- Displays a confidence indicator per score (low/medium/high) — derived from the LLM's self-assessment
- Makes every text field inline-editable (click to edit, unfocus to save)
- Requires the intern to explicitly click "Accept" per finding before it's considered finalized
- Shows a running count of accepted vs total findings

The accept/reject pattern is the key UX decision against automation bias. The intern can't just copy-paste the output — they must actively engage with each finding.

### Challenge 5: Gap Detection

Detecting what a transcript *doesn't* say is harder than extraction. My approach:

The prompt instructs the model to check each of the 4 assessment dimensions (Execution, Systems Building, KPI Impact, Change Management) and flag any with insufficient concrete evidence. "Vague praise" is explicitly defined as insufficient — the model must look for specific examples.

I also prompt the model to identify supervisor biases (helpfulness bias, presence bias, recency bias, halo effect) and list them separately, because a bias can make a transcript *appear* to cover a dimension when it doesn't.

The gap analysis feeds directly into the follow-up questions — each question is tagged to its target gap.

---

## What I'd Improve With More Time

1. **Side-by-side view**: Split the right panel so the intern sees the original transcript alongside the analysis. Currently they have to scroll up to re-read the transcript while reviewing findings.

2. **Evidence highlighting**: When the user hovers over an evidence card, highlight the corresponding quote in the transcript textarea. This requires positional tracking of quotes in the transcript string.

3. **Acceptance export**: A "Finalize" button that generates a structured assessment document (PDF/JSON) from only the accepted findings, ready to paste into Trinethra's internal notes system.

4. **Scoring calibration**: A mode where the intern can input their final score and the tool tracks AI suggestion vs human final score over time — to measure AI accuracy and detect systematic bias in the prompt.

5. **Multi-transcript comparison**: Side-by-side analysis of two Fellows for relative scoring during calibration sessions.

6. **Streaming responses**: Ollama supports streaming. Showing the analysis appear section-by-section would feel much faster than waiting for the full response.

---

## Project Structure

```
trinethra/
├── backend/
│   ├── server.js           # Express API + Ollama integration + JSON parsing
│   ├── promptBuilder.js    # Domain-specific prompt construction
│   ├── rubric.json         # Rubric + KPIs + assessment dimensions (loaded at runtime)
│   ├── sample-transcripts.json
│   └── package.json
├── frontend/
│   ├── public/index.html
│   ├── src/
│   │   ├── App.js          # Full UI: input, results, inline editing, accept/reject
│   │   ├── App.css         # Industrial dark theme
│   │   ├── index.js
│   │   └── index.css       # Design tokens + base styles
│   └── package.json
└── README.md
```

---

## Assumptions

- Transcripts are in English (or English-dominant with Hindi/regional words). The LLM handles transliterated Hindi phrases like "Haan" and "Sir" correctly.
- The psychology intern is the sole user of this tool — not the Fellow, not the supervisor. The UI is designed for someone who understands the rubric context.
- Ollama is running on localhost. In a production scenario, Ollama would run on a shared server and the `OLLAMA_URL` env variable would point to it.
- No authentication is needed for this MVP — it's an internal tool accessed over a local network.

---

## Known Limitations

- **Model size**: llama3.2 (3B) occasionally misreads nuanced transcripts. mistral or llama3.1 give better results with more RAM.
- **Long transcripts**: Transcripts over ~4000 words may exceed the context window of smaller models.
- **JSON reliability**: ~5% of runs still fail to produce parseable JSON. The retry mechanism handles most of these.
- **No persistence**: Analyses are not saved between sessions. Refreshing the page loses work.
