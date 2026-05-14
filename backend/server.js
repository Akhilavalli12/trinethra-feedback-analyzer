const express = require('express');
const cors = require('cors');
const { buildAnalysisPrompt } = require('./promptBuilder');
const rubric = require('./rubric.json');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3.2';

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', model: OLLAMA_MODEL });
});

// Check Ollama connection
app.get('/api/ollama-status', async (req, res) => {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/tags`);
    if (!response.ok) throw new Error('Ollama not responding');
    const data = await response.json();
    const models = data.models?.map(m => m.name) || [];
    res.json({ connected: true, models });
  } catch (err) {
    res.json({ connected: false, error: err.message });
  }
});

// Get rubric data for frontend
app.get('/api/rubric', (req, res) => {
  res.json(rubric);
});

// Get sample transcripts
app.get('/api/samples', (req, res) => {
  const samples = require('./sample-transcripts.json');
  res.json(samples);
});

// Main analysis endpoint
app.post('/api/analyze', async (req, res) => {
  const { transcript, model } = req.body;

  if (!transcript || transcript.trim().length < 50) {
    return res.status(400).json({ error: 'Transcript too short. Please paste a full supervisor call transcript.' });
  }

  const selectedModel = model || OLLAMA_MODEL;
  const prompt = buildAnalysisPrompt(transcript.trim());

  console.log(`[${new Date().toISOString()}] Analyzing transcript (${transcript.length} chars) with model: ${selectedModel}`);

  // First attempt
  let rawResponse = null;
  let parsed = null;
  let attempts = 0;
  const MAX_ATTEMPTS = 3;

  while (attempts < MAX_ATTEMPTS && !parsed) {
    attempts++;
    try {
      console.log(`Attempt ${attempts}/${MAX_ATTEMPTS}...`);

      const ollamaRes = await fetch(`${OLLAMA_URL}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: selectedModel,
          prompt,
          stream: false,
          options: {
            temperature: 0.1,  // Low temp for consistent structured output
            num_predict: 4096
          }
        })
      });

      if (!ollamaRes.ok) {
        const errText = await ollamaRes.text();
        throw new Error(`Ollama error ${ollamaRes.status}: ${errText}`);
      }

      const ollamaData = await ollamaRes.json();
      rawResponse = ollamaData.response;

      console.log(`Got response (${rawResponse.length} chars)`);

      parsed = extractJSON(rawResponse);

      if (!parsed) {
        console.warn(`Attempt ${attempts}: Could not parse JSON, retrying...`);
      }

    } catch (err) {
      console.error(`Attempt ${attempts} failed:`, err.message);
      if (attempts === MAX_ATTEMPTS) {
        return res.status(503).json({
          error: 'Could not connect to Ollama or model failed to respond.',
          details: err.message,
          hint: 'Make sure Ollama is running: ollama serve'
        });
      }
    }
  }

  if (!parsed) {
    // Return partial result with raw response so frontend can show something
    return res.status(422).json({
      error: 'LLM returned unparseable output after 3 attempts.',
      rawResponse: rawResponse?.substring(0, 2000),
      hint: 'Try a different model or check if the model is fully loaded.'
    });
  }

  // Validate and fill missing fields
  const result = normalizeResult(parsed, transcript);
  console.log(`Analysis complete. Score: ${result.score?.value} (${result.score?.label})`);

  res.json({
    success: true,
    result,
    meta: {
      model: selectedModel,
      transcriptLength: transcript.length,
      attempts,
      timestamp: new Date().toISOString()
    }
  });
});

/**
 * Try to extract valid JSON from LLM output.
 * Handles: pure JSON, JSON in markdown blocks, JSON embedded in text.
 */
function extractJSON(text) {
  if (!text) return null;

  // Strip markdown code fences
  let cleaned = text
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();

  // Try direct parse
  try {
    return JSON.parse(cleaned);
  } catch {}

  // Find first { and last }
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start !== -1 && end !== -1 && end > start) {
    try {
      return JSON.parse(cleaned.substring(start, end + 1));
    } catch {}
  }

  // Try to fix common issues: trailing commas
  try {
    const fixed = cleaned
      .replace(/,\s*}/g, '}')
      .replace(/,\s*]/g, ']');
    const s2 = fixed.indexOf('{');
    const e2 = fixed.lastIndexOf('}');
    if (s2 !== -1 && e2 !== -1) {
      return JSON.parse(fixed.substring(s2, e2 + 1));
    }
  } catch {}

  return null;
}

/**
 * Normalize the parsed result — ensure all required fields exist,
 * fill defaults for anything missing.
 */
function normalizeResult(parsed, transcript) {
  const result = {
    score: {
      value: parsed.score?.value ?? null,
      label: parsed.score?.label ?? 'Unknown',
      band: parsed.score?.band ?? 'Unknown',
      justification: parsed.score?.justification ?? 'No justification provided.',
      confidence: parsed.score?.confidence ?? 'medium',
      biasesDetected: parsed.score?.biasesDetected ?? []
    },
    evidence: Array.isArray(parsed.evidence) ? parsed.evidence : [],
    kpiMapping: Array.isArray(parsed.kpiMapping) ? parsed.kpiMapping : [],
    gaps: Array.isArray(parsed.gaps) ? parsed.gaps : [],
    followUpQuestions: Array.isArray(parsed.followUpQuestions) ? parsed.followUpQuestions : []
  };

  // If score value is missing but label exists, try to derive
  if (!result.score.value && result.score.label) {
    const allLevels = rubric.rubric.bands.flatMap(b => b.levels);
    const match = allLevels.find(l => l.label.toLowerCase() === result.score.label.toLowerCase());
    if (match) result.score.value = match.score;
  }

  return result;
}

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════════╗
║     Trinethra Backend — Port ${PORT}        ║
║     Ollama: ${OLLAMA_URL}  ║
║     Model:  ${selectedModel.padEnd(28)}║
╚══════════════════════════════════════════╝
  `);
});

const selectedModel = OLLAMA_MODEL;
