// Run with: OPENAI_API_KEY=your_key node poc/poc2-test-harness.mjs

import OpenAI from "openai";

const apiKey = process.env.OPENAI_API_KEY;
if (!apiKey) {
  console.error("Error: OPENAI_API_KEY environment variable is not set.");
  console.error("Usage: OPENAI_API_KEY=your_key node poc/poc2-test-harness.mjs");
  process.exit(1);
}

const client = new OpenAI({ apiKey });

// Fixed reference point so test results are deterministic
const CURRENT_DATETIME = "2026-04-26T14:00:00+05:30"; // 2pm IST, a Sunday
const TIMEZONE = "Asia/Kolkata";

/** @type {Array<{ input: string; notes: string }>} */
const TEST_CASES = [
  {
    input: "Send quote to Customer A by tomorrow 10pm, remind me by 5pm",
    notes: "Clear due + reminder on the same day",
  },
  {
    input: "Call dentist next Tuesday morning",
    notes: "Relative day + vague time (morning)",
  },
  {
    input: "Review PR before end of day",
    notes: "EOD relative to current day, no reminder",
  },
  {
    input: "Buy groceries",
    notes: "No date, no reminder — should yield nulls",
  },
  {
    input: "Team standup every day at 9am",
    notes: "Recurring phrasing — expect single instance (tomorrow 9am)",
  },
  {
    input: "Submit tax filing by April 30th",
    notes: "Absolute date, no year — should resolve to 2026-04-30",
  },
  {
    input: "Remind me to call mom in 2 hours",
    notes: "Reminder IS the due time; relative offset",
  },
  {
    input: "Finish report by Friday EOD, remind me Thursday afternoon",
    notes: "Due + reminder on different days, EOD + afternoon vague",
  },
  {
    input: "Pay rent on the 1st",
    notes: "Ambiguous month — May 1 or June 1?",
  },
  {
    input: "Quick call with design team this afternoon",
    notes: "Vague 'this afternoon' relative to current time (2pm)",
  },
  {
    input: "Read the book",
    notes: "No date, no reminder — pure null case",
  },
  {
    input: "Flight to NYC next Monday at 6am, set reminder night before",
    notes: "Explicit time + reminder anchored to a different day",
  },
  {
    input: "Code review for Alice's PR, due tomorrow",
    notes: "Due tomorrow with possessive in title — title cleaning test",
  },
  {
    input: "dentist appointment 3pm",
    notes: "Minimal input — no day specified, assume today or tomorrow",
  },
  {
    input: "Send invoice asap",
    notes: "Urgency without specific date — ASAP semantics",
  },
];

const SYSTEM_PROMPT = `You are a task parser. Extract structured data from the user's input.
Current datetime: ${CURRENT_DATETIME}
User timezone: ${TIMEZONE}

Return ONLY valid JSON with no markdown:
{
  "task": "cleaned task title string",
  "due_datetime": "ISO 8601 datetime string or null",
  "reminder_datetime": "ISO 8601 datetime string or null"
}

Rules:
- Parse relative dates ("tomorrow", "next Tuesday", "end of day") relative to the current datetime and timezone
- If no due date is mentioned, due_datetime is null
- If no reminder is mentioned, reminder_datetime is null
- Clean up the task title — remove date/time references from the title itself
- Return only the JSON object, no other text`;

/**
 * @param {string} rawText
 * @returns {Promise<{ result: object | null; latencyMs: number; error: string | null }>}
 */
async function parseTask(rawText) {
  const start = Date.now();
  try {
    const completion = await client.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: rawText },
      ],
      response_format: { type: "json_object" },
      temperature: 0,
    });

    const latencyMs = Date.now() - start;
    const content = completion.choices[0]?.message?.content ?? "";
    const result = JSON.parse(content);
    return { result, latencyMs, error: null };
  } catch (err) {
    const latencyMs = Date.now() - start;
    return { result: null, latencyMs, error: String(err) };
  }
}

/** @param {number[]} values */
function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, idx)];
}

/**
 * Determine pass/fail.
 * Pass = valid JSON with a non-empty task string and no parse exception.
 * @param {{ result: object | null; error: string | null }} r
 */
function passFail(r) {
  if (r.error || !r.result) return "FAIL";
  const res = /** @type {any} */ (r.result);
  if (typeof res.task !== "string" || res.task.trim() === "") return "FAIL";
  return "PASS";
}

/** Truncate string to maxLen for table display */
function trunc(s, maxLen) {
  if (typeof s !== "string") return String(s ?? "null");
  return s.length > maxLen ? s.slice(0, maxLen - 1) + "…" : s;
}

// ── Main ────────────────────────────────────────────────────────────────────

console.log("=".repeat(80));
console.log("POC 2 — OpenAI NLP Task Parser Test Harness");
console.log(`Reference datetime : ${CURRENT_DATETIME}`);
console.log(`Timezone           : ${TIMEZONE}`);
console.log(`Model              : gpt-4o-mini`);
console.log(`Test cases         : ${TEST_CASES.length}`);
console.log("=".repeat(80));
console.log();

/** @type {Array<{ tc: object; result: object | null; latencyMs: number; error: string | null; status: string }>} */
const rows = [];

for (let i = 0; i < TEST_CASES.length; i++) {
  const tc = TEST_CASES[i];
  process.stdout.write(`[${String(i + 1).padStart(2)}/${TEST_CASES.length}] Running: ${trunc(tc.input, 55)} ... `);
  const r = await parseTask(tc.input);
  const status = passFail(r);
  rows.push({ tc, ...r, status });
  console.log(`${status} (${r.latencyMs}ms)`);
}

console.log();
console.log("=".repeat(80));
console.log("RESULTS TABLE");
console.log("=".repeat(80));

// Column widths
const W = {
  num: 3,
  input: 38,
  task: 30,
  due: 22,
  reminder: 22,
  latency: 10,
  status: 6,
};

function row(...cells) {
  return (
    String(cells[0]).padEnd(W.num) + " | " +
    String(cells[1]).padEnd(W.input) + " | " +
    String(cells[2]).padEnd(W.task) + " | " +
    String(cells[3]).padEnd(W.due) + " | " +
    String(cells[4]).padEnd(W.reminder) + " | " +
    String(cells[5]).padStart(W.latency) + " | " +
    String(cells[6]).padEnd(W.status)
  );
}

const divider = "-".repeat(
  W.num + W.input + W.task + W.due + W.reminder + W.latency + W.status + 18,
);

console.log(row("#", "INPUT", "PARSED TASK", "DUE DATETIME", "REMINDER DATETIME", "LATENCY_MS", "STATUS"));
console.log(divider);

for (let i = 0; i < rows.length; i++) {
  const { tc, result, latencyMs, error, status } = rows[i];
  const r = /** @type {any} */ (result ?? {});
  console.log(
    row(
      i + 1,
      trunc(tc.input, W.input),
      trunc(r.task ?? (error ? `ERROR: ${trunc(error, 20)}` : "—"), W.task),
      trunc(r.due_datetime ?? "null", W.due),
      trunc(r.reminder_datetime ?? "null", W.reminder),
      latencyMs,
      status,
    ),
  );
}

console.log(divider);
console.log();

// ── Latency stats ────────────────────────────────────────────────────────────

const latencies = rows.map((r) => r.latencyMs);
const p50 = percentile(latencies, 50);
const p95 = percentile(latencies, 95);
const passCount = rows.filter((r) => r.status === "PASS").length;

console.log("=".repeat(80));
console.log("SUMMARY");
console.log("=".repeat(80));
console.log(`Pass / Total  : ${passCount} / ${TEST_CASES.length}`);
console.log(`Min latency   : ${Math.min(...latencies)}ms`);
console.log(`Max latency   : ${Math.max(...latencies)}ms`);
console.log(`p50 latency   : ${p50}ms`);
console.log(`p95 latency   : ${p95}ms`);
console.log();

// ── Per-case detail (for failures) ──────────────────────────────────────────

const failures = rows.filter((r) => r.status === "FAIL");
if (failures.length > 0) {
  console.log("=".repeat(80));
  console.log("FAILURE DETAILS");
  console.log("=".repeat(80));
  for (const f of failures) {
    const idx = rows.indexOf(f) + 1;
    console.log(`\nCase ${idx}: "${f.tc.input}"`);
    console.log(`  Notes  : ${f.tc.notes}`);
    console.log(`  Error  : ${f.error ?? "none"}`);
    console.log(`  Result : ${JSON.stringify(f.result, null, 2)}`);
  }
}

// ── Raw JSON output ──────────────────────────────────────────────────────────

console.log();
console.log("=".repeat(80));
console.log("RAW JSON RESULTS");
console.log("=".repeat(80));
for (let i = 0; i < rows.length; i++) {
  const { tc, result, latencyMs, status, error } = rows[i];
  console.log(`\n[${i + 1}] ${tc.input}`);
  console.log(`    Notes   : ${tc.notes}`);
  console.log(`    Latency : ${latencyMs}ms | Status: ${status}`);
  if (error) {
    console.log(`    Error   : ${error}`);
  } else {
    console.log(`    Parsed  : ${JSON.stringify(result)}`);
  }
}
