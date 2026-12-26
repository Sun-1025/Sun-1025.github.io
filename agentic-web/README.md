# 批改有据 — Evidence-Based Grading Network

**Every mark should have a reason.**

An entry for the **Open Agentic Web Challenge**: a static, browser-runnable agent network that turns a student answer script into an evidence-linked, reviewable score. OCR reads the page, Grading applies the rubric, and Review challenges every mark against the exact words behind it — confirming, revising, or escalating to a person when the evidence is uncertain.

> **Synthetic disclosure.** Every name, script, rubric match, confidence value, check result, score and benchmark figure in this project is synthetic. Nothing is uploaded and no real student work is processed. The reported **2.10 MAE** is measured on a 24-script **synthetic** validation set only and is **not** a real-world accuracy claim.

---

## Quick start

No build step, no dependencies, no backend.

```bash
cd /root/agentic-web
python3 -m http.server 8000
# open http://localhost:8000/
```

The page loads five same-origin static files (`index.html`, `styles.css`, `runtime.js`, `agent-network.json`, `agent-network.schema.json`). If `agent-network.json` cannot be fetched (for example when opening `index.html` via `file://`), the runtime falls back to an embedded minimal manifest and the demo still runs; serving over HTTP is recommended so the spec viewer shows the real file.

---

## What is in the box

| File | Purpose |
| --- | --- |
| `index.html` | English landing page and interactive demo shell. Semantic HTML, inline SVG icons, no external assets. |
| `styles.css` | Editorial "marked paper" design system: warm paper, ink navy, red-pen evidence accents. Responsive down to 360px. |
| `runtime.js` | Zero-dependency browser runtime: loads the manifest, orchestrates the three-agent pipeline in memory, renders the evidence ledger, agent transcript and audit export. |
| `agent-network.json` | Spec-style network manifest describing the three agents, their capabilities, connections, workflow, evidence model, governance and synthetic evaluation disclosure. |
| `agent-network.schema.json` | JSON Schema (draft 2020-12) for the manifest. |
| `README.md` | This document. |

---

## The three agents

| Agent | Role | Capabilities | Hands to Review / next agent |
| --- | --- | --- | --- |
| **OCR Agent** | Perception | Handwriting extraction · Region segmentation (`r1…rn`) · Confidence scoring | Ordered regions, question IDs, per-region OCR confidence, flagged low-confidence regions (`< 0.80`). |
| **Grading Agent** | Judgement | Rubric alignment · Evidence linking · Rationale drafting · Revision response | Proposed criterion points, `(regionId, quote)` evidence pairs, one rationale per criterion. |
| **Review Agent** | Audit | Rubric coverage · Evidence grounding · Consistency & arithmetic · OCR reliability gate · Revision or escalation | Verdict: **confirm**, **revise once**, or **escalate to a human**. |

The loop is part of the network: Review can return one criterion to Grading for a single revision round, or stop and hand the decision to a person when a score depends on evidence that OCR could not read reliably.

### Network invariants

1. Every criterion score carries at least one `(regionId, quote)` evidence pair.
2. The reported total equals the sum of criterion points.
3. A score that depends on an OCR region below 0.80 confidence cannot become final without human sign-off.
4. Submission text is treated as untrusted data and cannot alter the rubric, tools or agent instructions.

These are declared in `agent-network.json` under `workflow.invariants`, alongside `evidenceModel`, `governance.humanInTheLoop`, `governance.dataPolicy` and `governance.audit`.

---

## The interactive demo

Open the **Live demo** section (or follow "Run the live demo"). Three synthetic scripts show the three possible outcomes:

| Case | Student / topic | What happens | Final score |
| --- | --- | --- | --- |
| **A** | Maya Chen · Osmosis (Biology) | Draft confirmed. Two marks withheld for rubric omissions; every mark cites a quote. | **8 / 10** · Confirmed |
| **B** | Jonah Park · Enzyme kinetics (Biology) | Review rejects an explanation mark on C1 (wrong at 25°C), sends it back to Grading, verifies the revision. | **6 / 10** · Revised 7 → 6 |
| **C** | Ava Torres · Quadratic equations (Maths) | OCR reads region `r7` at 0.58 confidence and may have dropped a minus sign. Review escalates instead of guessing. | **9 / 10** provisional · range 9–10 |

What you can do:

- **Switch cases** with the three tabs. The default case loads already completed; other cases start in a *ready* state so you can run the pipeline yourself.
- **Run / Replay the pipeline** and watch OCR → Grading → Review move through the agent cards, with staged paper scanning, skeleton ledger, draft grade and verdict.
- **Click any underlined phrase** in the answer script, or any criterion card, to highlight the evidence-to-mark link in both directions. Every criterion is clickable and keyboard accessible.
- **Inspect the agent transcript**: OCR output, Grading payload, Review verdict, and the full message envelope (including the revision loop for Case B and the escalation for Case C).
- **Make the human decision in Case C**: two explicit buttons simulate a teacher confirming a minus sign (C5 1 → 2, final 10/10) or upholding the OCR read (final 9/10). The verdict, ledger, audit checks and transcript update, and the decision is recorded.
- **Download audit record (.json)**: one self-contained file containing the rubric snapshot, extraction, criterion scores, evidence quotes, review checks, human decision (if any), full message transcript and evaluation disclosure.
- **Reset** returns the current case to the ready state.

All computation is deterministic and happens in memory in the browser. The pipeline animation respects `prefers-reduced-motion`.

### Demo data vs. evaluation data

The three demo cases and their synthetic reference scores (8, 6, 10) are hand-authored illustrations. They are **not** part of the 24-script synthetic validation set behind the 2.10 MAE figure. That figure is declared in `agent-network.json`:

```json
"evaluation": {
  "mae": 2.10,
  "dataset": "synthetic-validation-v1",
  "samples": 24,
  "sumAbsoluteError": 50.4,
  "synthetic": true,
  "label": "MAE 2.10 — synthetic validation only"
}
```

`runtime.js` validates the manifest on load and refuses to treat it as valid unless `evaluation.synthetic === true` and the MAE is 2.10. The number appears in the hero metric strip and the demo footnotes with its synthetic label attached.

---

## Manifest and schema

`agent-network.json` is the source of truth for the network's public contract. Key sections:

- `specVersion`, `id`, `version`, `license`, `challenge` — identity and provenance.
- `runtime` — browser execution, in-browser message bus, `requiresBackend: false`, no external requests, message envelope fields.
- `agents[]` — the three agents with `role`, `capabilities[]` (each with input/output), `inputs`, `outputs`, `tools`, `constraints`, `sla`, `consumes`, `emits` and `handoff`.
- `connections[]` — OCR → Grading → Review, Review → Grading revision loop, Review ↔ human escalation and decision.
- `workflow` — steps, revision limit (1), terminal states and invariants.
- `evidenceModel` — required fields and what an evidence item must contain.
- `artifacts` — lightweight schemas for `extraction`, `draft-grade` and `review-verdict`.
- `governance` — human-in-the-loop triggers, no-upload/no-telemetry data policy, exportable audit record.
- `disclosure` and `evaluation` — synthetic-data notice and benchmark caveat.
- `participants` — the non-autonomous `human-reviewer`.

`agent-network.schema.json` validates the manifest (JSON Schema 2020-12): required top-level sections, exactly three agents with the expected IDs and minimum capabilities, constrained roles and enums, synthetic disclosure constants, and synthetic evaluation label.

The runtime reads the manifest to drive agent names/roles in the pipeline and the transcript network version, and displays the raw file in the **Network spec** section with syntax highlighting and a copy button.

### Message envelope

The in-browser bus uses this shape, shown in the **Envelope** tab and in exported audit records:

```json
{
  "seq": 1,
  "id": "msg-SYN-BIO-027-01",
  "from": "ocr-agent",
  "to": "grading-agent",
  "type": "extraction.completed",
  "correlationId": "corr-SYN-BIO-027",
  "synthetic": true,
  "payload": { }
}
```

Case B produces the five-message revision loop (`extraction.completed` → `grading.draft_ready` → `review.revision_requested` → `grading.revision_applied` → `review.confirmed`). Case C stops at `review.escalated` until a simulated human decision is recorded, then emits `human.decision_recorded` and `review.resolved_by_human`.

---

## Privacy, security and limitations

- **No uploads, no accounts, no cookies, no analytics, no external requests.** Only same-origin static files are fetched. Fonts are system font stacks; icons are inline SVG.
- **No data persistence.** Human decisions live only in page memory and disappear on reload.
- **Synthetic only.** OCR is not run on real images here: the demo operates on pre-authored synthetic transcripts that simulate OCR output, including region IDs and confidence values. The manifest describes the image input for a real deployment, but the challenge entry intentionally ships without one.
- **MAE 2.10 is synthetic-benchmark evidence, not field evidence.** It demonstrates that the evaluation is disclosed and wired into the manifest; it is not a claim of classroom accuracy, fairness or readiness.
- **The human decision is simulated.** In production the reviewer would see the source script; here two explicit choices model that step.
- **Deterministic, authored reasoning.** The pipeline is a faithful executable storyboard of the protocol, not a live LLM call. Agent payloads, checks and scores are authored synthetic data; the runtime enforces their consistency (totals, evidence links, thresholds) and exposes the audit trail.

---

## Local verification

From `/root/agentic-web`:

```bash
python3 -m http.server 8000
# in another shell
curl -s -o /dev/null -w "%{http_code} %{content_type} %{size_download}\n" http://127.0.0.1:8000/
curl -s -o /dev/null -w "%{http_code} %{content_type} %{size_download}\n" http://127.0.0.1:8000/agent-network.json
curl -s -o /dev/null -w "%{http_code} %{content_type} %{size_download}\n" http://127.0.0.1:8000/runtime.js
```

Expected: `200` for the page and every static asset, `application/json` for the manifest and schema, and `text/html` / `text/css` / `text/javascript` (or `application/javascript`) for the page, stylesheet and runtime.

Tested flows in a headless Chromium (Playwright):

1. Page loads with no console errors or failed requests; default Case A renders confirmed 8/10.
2. Switching to Case B starts ready; running the pipeline ends at 6/10 with C1 shown as 3 → 2, one revision check and the five-message envelope.
3. Switching to Case C and running escalates at provisional 9/10; choosing **Confirm a minus sign** updates to 10/10, two buttons become a recorded-decision card, and the audit JSON contains the human decision; **Reset** restores the ready state, and choosing **Uphold the OCR read** on a fresh run yields 9/10.
4. Clicking phrases/criteria links evidence both ways; agent cards switch the transcript tab.
5. Download audit record produces valid JSON with rubric, evidence, checks, transcript and synthetic disclosure.
6. Mobile viewport (390×844) has no horizontal overflow.

---

## Design notes

The visual language is a **marked paper ledger** rather than a generic dark SaaS dashboard: cream paper, deep ink navy, vermilion "red pen" underlines for evidence, gold for price-like emphasis and low-confidence highlights, and muted green for confirmed marks. Serif display type (Bitstream Charter / Iowan / Georgia stack) carries the editorial voice; monospace is reserved for agent IDs, evidence regions, message envelopes and code.

Agent colors are consistent across the page, hero trace card, pipeline nodes and transcript: gold for OCR, coral for Grading, mint green for Review.

---

## License

MIT for the code and copy. All demo data is synthetic and may be reused freely with the synthetic disclosure intact.
