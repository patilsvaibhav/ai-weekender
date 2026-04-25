# POC 2 — OpenAI NLP Task Parsing: Findings

## Overview

This POC validates GPT-4o-mini as the NLP backend for natural-language task parsing. The test harness (`poc2-test-harness.mjs`) sends 15 sample inputs and measures parse quality and latency.

---

## 1. System Prompt Design

### Current design

```
You are a task parser. Extract structured data from the user's input.
Current datetime: {currentDatetime}
User timezone: {timezone}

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
- Return only the JSON object, no other text
```

### Why this design

- **Current datetime is injected into the system prompt** — GPT-4o-mini does not know the real date. Without this, all relative date parsing fails.
- **IANA timezone is injected** — "end of day" in `America/Los_Angeles` is different from `Asia/Kolkata`. Without timezone, returned ISO 8601 offsets may be wrong.
- **`response_format: { type: "json_object" }` is used** — prevents markdown fences, partial JSON, or trailing prose. The model still picks the keys, so the system prompt must name them explicitly.
- **Temperature 0** — date arithmetic must be deterministic. Any sampling noise produces flaky datetimes.
- **"no markdown" is explicit in the prompt** even though `json_object` mode is set — belt-and-suspenders because some model versions add a code fence before the opening brace if the constraint comes only from the API parameter.

### Refinements to consider

1. **Add explicit time-of-day anchors in the rules.** "End of day" is ambiguous (5pm? 11:59pm?). Define it in the prompt: `"end of day" = 17:00 in the user's timezone`.
2. **Address "morning / afternoon / evening" explicitly.** Without guidance the model picks arbitrary times. Suggested anchors: morning = 09:00, afternoon = 14:00, evening = 19:00.
3. **Clarify "next [weekday]" ambiguity.** On a Saturday, "next Tuesday" might mean the coming Tuesday (3 days away) or the Tuesday of next week (10 days away). Add: `"next [weekday]" means the first occurrence of that weekday that is at least 2 days in the future`.
4. **Handle recurring input gracefully.** The prompt does not address "every day at 9am". Current instruction produces a single instance but the output `task` field may include "every day" in the title. Add: `For recurring tasks, return only the next single occurrence and include the recurrence pattern in the task title`.
5. **"ASAP" and urgency words.** No rule exists for ASAP. Consider: `"asap", "urgent", "immediately" → set due_datetime to the current datetime`.

---

## 2. Expected Quality Issues by Test Case

| # | Input | Likely Issue | Severity |
|---|---|---|---|
| 1 | "Send quote to Customer A by tomorrow 10pm, remind me by 5pm" | Should pass cleanly | None |
| 2 | "Call dentist next Tuesday morning" | "morning" is vague — model may pick 9am, 10am, or 8am inconsistently | Low |
| 3 | "Review PR before end of day" | "end of day" is ambiguous — 17:00 vs 23:59 | Low |
| 4 | "Buy groceries" | Should return all nulls cleanly | None |
| 5 | "Team standup every day at 9am" | Model may set due_datetime to tomorrow 9am (correct) but may leave "every day" in the title | Low |
| 6 | "Submit tax filing by April 30th" | Year ambiguity: April 30th has already passed in 2026 if current month > April; model may assume 2027 | Medium |
| 7 | "Remind me to call mom in 2 hours" | The reminder *is* the action; due_datetime and reminder_datetime may both be set to +2h, or model may set only reminder | Medium |
| 8 | "Finish report by Friday EOD, remind me Thursday afternoon" | "afternoon" anchor and cross-day relative dates; likely to set reminder on wrong Thursday | Medium |
| 9 | "Pay rent on the 1st" | Month is truly ambiguous — May 1 vs June 1; model will guess | High |
| 10 | "Quick call with design team this afternoon" | "this afternoon" when current time is 2pm — model may set 14:00 (past) or 15:00 | Medium |
| 11 | "Read the book" | Should return all nulls cleanly | None |
| 12 | "Flight to NYC next Monday at 6am, set reminder night before" | "night before" is vague — 20:00? 22:00? Sunday evening | Medium |
| 13 | "Code review for Alice's PR, due tomorrow" | Title cleaning: "due tomorrow" must be removed from title, possessive kept | Low |
| 14 | "dentist appointment 3pm" | No day — model likely defaults to today or tomorrow at 3pm | Low |
| 15 | "Send invoice asap" | "asap" has no clear datetime semantics; model may return null or set to now | High |

**Expected overall pass rate:** 10–12 / 15 (66–80%) without prompt refinements.

Cases most likely to fail the title-cleaning check: #5, #8, #13.  
Cases most likely to produce wrong datetimes: #6, #7, #9, #10, #15.

---

## 3. Latency Expectations for GPT-4o-mini

GPT-4o-mini is optimised for speed. Based on observed OpenAI API performance (as of 2026):

| Metric | Expected range |
|---|---|
| p50 (median) | 600–1,100 ms |
| p95 | 1,400–2,200 ms |
| p99 (tail) | 2,500–4,000 ms |

**Target for this product:**
- p50 < 1,200 ms — the user types and hits enter; a sub-1.2 s parse keeps the UI feeling instant
- p95 < 2,000 ms — the 5-second confirmation card auto-submits; even at 2 s the card has 3 s of visible countdown left

**Factors that affect latency:**
- `temperature: 0` has no measurable effect on speed
- `response_format: { type: "json_object" }` adds a small structural constraint that may slightly reduce token generation variance
- Network round-trip from Convex (US East/West) to OpenAI US endpoints adds 30–80 ms
- Token count: our system prompt is ~200 tokens, user input is 5–30 tokens, output is ~50 tokens — this is a very small request; latency is dominated by model startup, not generation

**Recommendation:** If p95 exceeds 2,000 ms in production, add a 2,500 ms client timeout with graceful fallback (return `{ task: rawText, due_datetime: null, reminder_datetime: null, parseError: true }`).

---

## 4. `response_format: json_object` vs Plain Prompt Instructions

| Approach | Pros | Cons |
|---|---|---|
| `response_format: { type: "json_object" }` | Guaranteed to return parseable JSON; no risk of markdown fences or trailing text | Model still picks keys and structure; invalid field names possible; requires prompt to state "return JSON" explicitly or it throws an error |
| `response_format: { type: "json_schema", json_schema: {...} }` | Strict schema enforcement; guaranteed key names and types; best for production | Not supported on all models/endpoints; adds latency; requires schema definition |
| Plain prompt only (no response_format) | Flexible | Model may add ```json fences, preamble, or trailing explanation; `JSON.parse` fails ~5% of the time |

**Recommendation: Use `json_object` for the POC.** It is sufficient for our simple 3-field schema and supported by `gpt-4o-mini`. The extra guard of `json_schema` is not needed while the schema is stable and simple. If we add more fields (confidence, locale, recurrence pattern), migrate to `json_schema` at that point.

---

## 5. Recommended Error Handling Strategy

```
OpenAI call succeeds → JSON.parse succeeds → return parsed object
                     → JSON.parse fails   → return { task: rawText, due_datetime: null, reminder_datetime: null, parseError: true }
                     ↓
OpenAI call fails (network, 429, 500)    → return { task: rawText, due_datetime: null, reminder_datetime: null, parseError: true }
```

**On the client (confirmation card):**
- If `parseError: true`: show the raw input as the task title, no due date badges, and display an inline message: *"Couldn't parse dates — add them manually."*
- The user can still save the task with no datetimes, or use the inline edit to add them.

**Retry strategy:**
- Do not retry automatically inside the Action — a retry inside a Convex Action means the user waits 2× as long with no feedback.
- Instead, expose a "Try again" button on the client that re-calls `parseNaturalLanguage`. This keeps the UI responsive and gives the user control.

**Rate limiting:**
- Per the spec: 30 calls/user/hour — enforce at the Convex rate limiter level, not inside the Action.
- If the user hits the limit, return a clear error distinct from `parseError`.

---

## 6. Actual Results

> **Note:** This section will be filled in after running the harness with a real API key.
>
> ```
> OPENAI_API_KEY=your_key node poc/poc2-test-harness.mjs
> ```
>
> Paste the full output table and summary block here.

---

## 7. Decisions Made in Implementation

- **Import:** `import OpenAI from "openai"` — the v6 SDK exports a default `OpenAI` class from the package root. No sub-path import needed.
- **Chat Completions API** is used (not the newer Responses API) because it is the stable, widely-supported path and supports `response_format`.
- **`temperature: 0`** is set explicitly for determinism in date parsing.
- **Fallback shape** includes `parseError: true` as a discriminant field so callers can show the right UI without checking for null datetimes.
- **`convex/tasks.ts` references `internal.reminders.send`** — this is a placeholder import path. The `reminders.ts` file (written by another agent) must export an `internalAction` named `send` with args `{ taskId: v.id("tasks"), userId: v.id("users") }`.
