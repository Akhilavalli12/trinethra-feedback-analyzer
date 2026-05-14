const rubric = require('./rubric.json');

function buildAnalysisPrompt(transcript) {
  const rubricLevels = rubric.rubric.bands
    .flatMap(b => b.levels)
    .map(l => `  Score ${l.score} — ${l.label}: ${l.description} Signals: ${l.signals.join(', ')}.`)
    .join('\n');

  const kpiList = rubric.kpis
    .map(k => `  - ${k.label} (${k.id}): ${k.description}`)
    .join('\n');

  const dimensions = rubric.assessmentDimensions
    .map(d => `  - ${d.label} (${d.id}): ${d.description}`)
    .join('\n');

  return `You are a senior assessment analyst at DeepThought, a B2B consulting company that places early-career Fellows inside Indian manufacturing MSMEs. Your job is to analyze supervisor call transcripts and produce a structured draft assessment for a psychology intern to review.

CRITICAL CONTEXT — TWO LAYERS OF FELLOW WORK:
- Layer 1 (Execution): Attending meetings, tracking output, coordinating, handling tasks. NECESSARY but not the core mandate.
- Layer 2 (Systems Building): Creating SOPs, trackers, dashboards, workflows, accountability structures that CONTINUE WORKING AFTER THE FELLOW LEAVES. THIS IS THE ACTUAL JOB.
The Survivability Test: If the Fellow left tomorrow, would any system they built continue running? If no → Layer 1 only.

CRITICAL SCORING BOUNDARY (6 vs 7):
- Score 6: Executes tasks defined by others with high reliability. Initiative is within assigned scope.
- Score 7: Identifies problems the supervisor had NOT articulated. Expands the scope independently.
This is the MOST IMPORTANT distinction. Do not score 7+ unless there is explicit evidence of unsolicited problem identification.

SUPERVISOR BIAS WARNINGS — watch for these and flag them:
- Helpfulness bias: "She handles all my calls now" sounds like an 8 but is actually a 5-6 (task absorption, not systems building)
- Presence bias: "Always on the floor" scored higher than "builds trackers" — presence ≠ systems
- Halo effect: One great story coloring the whole assessment
- Recency bias: Last 2 weeks dominating the narrative
- Dependency trap: Fellow absorbing founder's workload → if Fellow leaves, everything stops → score lower, not higher

THE 1-10 RUBRIC:
${rubricLevels}

THE 8 BUSINESS KPIs (supervisors never use these terms — map their plain language to these):
${kpiList}

THE 4 ASSESSMENT DIMENSIONS (check if each is covered in the transcript):
${dimensions}

---

TRANSCRIPT TO ANALYZE:
"""
${transcript}
"""

---

INSTRUCTIONS:
Analyze the transcript carefully. Identify supervisor biases. Apply the Survivability Test. Make the 6-vs-7 distinction carefully.

Respond with ONLY a valid JSON object. No markdown, no backticks, no explanation outside the JSON.

The JSON must have exactly this structure:
{
  "score": {
    "value": <integer 1-10>,
    "label": "<score label from rubric>",
    "band": "<Need Attention | Productivity | Performance>",
    "justification": "<2-3 sentences citing specific evidence from the transcript. Must explain why this score and not the adjacent one.>",
    "confidence": "<low | medium | high>",
    "biasesDetected": ["<list any supervisor biases you identified, empty array if none>"]
  },
  "evidence": [
    {
      "quote": "<exact quote from transcript, verbatim>",
      "signal": "<positive | negative | neutral>",
      "dimension": "<execution | systems_building | kpi_impact | change_management>",
      "layer": "<layer1 | layer2>",
      "interpretation": "<1-2 sentences: what this quote reveals about the Fellow's performance and why it matters for scoring>"
    }
  ],
  "kpiMapping": [
    {
      "kpi": "<kpi label>",
      "kpiId": "<kpi id>",
      "evidence": "<what the supervisor said that maps to this KPI>",
      "systemOrPersonal": "<system | personal — is this work embedded in a system, or does it depend on the Fellow personally?>"
    }
  ],
  "gaps": [
    {
      "dimension": "<execution | systems_building | kpi_impact | change_management>",
      "dimensionLabel": "<human-readable label>",
      "detail": "<specific explanation of what information is missing and why it matters for a complete assessment>"
    }
  ],
  "followUpQuestions": [
    {
      "question": "<exact question the intern should ask in the next call>",
      "targetGap": "<which dimension this targets>",
      "lookingFor": "<what a good answer would reveal>"
    }
  ]
}

Requirements:
- evidence: extract 3-6 quotes. Cover both positive and negative signals. Include at least one quote that reveals what the Fellow does NOT do or where they fall short.
- kpiMapping: only include KPIs with actual evidence from the transcript. If none, return empty array.
- gaps: identify which of the 4 dimensions have insufficient evidence. A dimension is "covered" only if there is specific, concrete evidence — not just vague praise.
- followUpQuestions: provide exactly 3-5 questions, each targeting a specific gap. Make them conversational — the intern will ask these on a phone call with a factory supervisor.
- Do NOT give the lazy score. If the supervisor is glowing, check for helpfulness bias and the dependency trap. If the supervisor is critical, check for presence bias masking real systems work.`;
}

module.exports = { buildAnalysisPrompt };
