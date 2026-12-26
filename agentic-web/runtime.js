/* ==========================================================================
   批改有据 — Evidence-Based Grading Network
   Browser-side runtime: loads agent-network.json, runs a deterministic
   synthetic OCR → Grading → Review demonstration, and renders an auditable
   evidence ledger. No backend, no uploads, no external requests.
   ========================================================================== */
(function () {
  "use strict";

  /* ---------------------------------------------------------------------
     Helpers
     --------------------------------------------------------------------- */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const esc = (value) =>
    String(value).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[ch]));

  const fmt2 = (n) => Number(n).toFixed(2);
  const sum = (arr) => arr.reduce((a, b) => a + b, 0);
  const prefersReducedMotion = () =>
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function highlightJson(json) {
    const safe = esc(json);
    return safe.replace(
      /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g,
      (match) => {
        let cls = "num";
        if (/^"/.test(match)) {
          cls = /:\s*$/.test(match) ? "key" : "str";
        } else if (/^(true|false)$/.test(match)) {
          cls = "bool";
        } else if (match === "null") {
          cls = "null";
        }
        return '<span class="j-' + cls + '">' + match + "</span>";
      }
    );
  }

  const ICON_SCAN =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M7 9h10M7 12.5h10M7 16h6"/></svg>';
  const ICON_RUBRIC =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M8.5 13l2.2 2.2 4.6-5"/><path d="M15 17h2"/></svg>';
  const ICON_SHIELD =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 4.4-2.9 8.3-7 9.5C7.9 19.3 5 15.4 5 11V6l7-3z"/><path d="M8.8 12.2l2.2 2.2 4.4-4.6"/></svg>';
  const ICON_DOWNLOAD =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 11l5 5 5-5M4 20h16"/></svg>';
  const ICON_WARN =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4l9 16H3L12 4z"/><path d="M12 10v4M12 17.2v.2"/></svg>';

  /* ---------------------------------------------------------------------
     Manifest fallback (only used if fetch fails, e.g. opened via file://)
     --------------------------------------------------------------------- */
  const FALLBACK_MANIFEST = {
    specVersion: "1.0.0",
    slug: "pigaijuyou-evidence-grading",
    version: "0.1.0",
    evaluation: { mae: 2.1, samples: 24, synthetic: true },
    agents: [
      { id: "ocr-agent", name: "OCR Agent", role: "perception" },
      { id: "grading-agent", name: "Grading Agent", role: "judgement" },
      { id: "review-agent", name: "Review Agent", role: "audit" },
    ],
  };

  /* ---------------------------------------------------------------------
     Synthetic demo cases
     All names, scripts, rubric matches, confidences and scores are invented.
     --------------------------------------------------------------------- */
  const CASES = {
    maya: {
      id: "maya",
      tabCode: "CASE A",
      name: "Maya Chen",
      initials: "MC",
      topic: "Osmosis · Biology · 10 marks",
      meta: "Year 10 · Biology · Script SYN-BIO-014",
      scriptId: "SYN-BIO-014",
      totalMax: 10,
      referenceScore: 8,
      outcomeShort: "Confirmed · 8/10",
      outcomeTone: "confirm",
      questions: [
        { id: "Q1", prompt: "Define osmosis.", marks: 2, regionIds: ["r1"], lines: false },
        {
          id: "Q2",
          prompt: "A plant cell is placed in a concentrated salt solution. Explain what happens to the cell.",
          marks: 4,
          regionIds: ["r2", "r3"],
          lines: false,
        },
        {
          id: "Q3",
          prompt: "A plasmolysed cell is then placed in pure water. Describe and explain what happens.",
          marks: 4,
          regionIds: ["r4", "r5", "r6"],
          lines: false,
        },
      ],
      regions: {
        r1: {
          id: "r1", q: "Q1", confidence: 0.98,
          text: "Osmosis is the movement of water molecules across a partially permeable membrane from a region of higher water potential to a region of lower water potential.",
        },
        r2: {
          id: "r2", q: "Q2", confidence: 0.96,
          text: "Water leaves the cell by osmosis because the salt solution has a lower water potential than the cell.",
        },
        r3: {
          id: "r3", q: "Q2", confidence: 0.97,
          text: "The vacuole shrinks and the cell membrane pulls away from the cell wall, so the cell becomes plasmolysed.",
        },
        r4: {
          id: "r4", q: "Q3", confidence: 0.95,
          text: "Water enters the cell by osmosis because the pure water has a higher water potential than the cell sap.",
        },
        r5: {
          id: "r5", q: "Q3", confidence: 0.94,
          text: "The vacuole fills and pushes the cell membrane against the cell wall, so the cell becomes turgid.",
        },
        r6: {
          id: "r6", q: "Q3", confidence: 0.93,
          text: "The cell wall stops the cell from bursting.",
        },
      },
      criteria: [
        {
          id: "C1", q: "Q1", tag: "Definition", title: "Definition of osmosis", max: 2,
          rubric: "2 marks: net movement of water, through a partially permeable membrane, down a water-potential gradient. 1 mark: two elements only.",
          draft: 1, final: 1, confidence: 0.96,
          rationale: "The definition gives the membrane and the gradient (two elements) but does not state that the movement is net. One mark is deducted against the rubric's first element.",
          evidence: [
            {
              regionId: "r1",
              quote: "movement of water molecules across a partially permeable membrane from a region of higher water potential to a region of lower water potential",
              role: "deduction",
              note: "Names the membrane and the gradient, but the definition does not say the movement is net.",
            },
          ],
          flag: null,
        },
        {
          id: "C2", q: "Q2", tag: "Application", title: "Water loss in a salt solution", max: 2,
          rubric: "2 marks: net water loss down a water-potential gradient, by osmosis, through the partially permeable membrane. 1 mark: gradient or osmosis named, but the membrane route is omitted.",
          draft: 1, final: 1, confidence: 0.93,
          rationale: "Correct direction and gradient, and osmosis is named. Full marks need the membrane route to be made explicit in the application, so one mark is withheld.",
          evidence: [
            {
              regionId: "r2",
              quote: "Water leaves the cell by osmosis because the salt solution has a lower water potential than the cell.",
              role: "deduction",
              note: "Osmosis and the water-potential gradient are explicit; the membrane route is not restated here.",
            },
          ],
          flag: null,
        },
        {
          id: "C3", q: "Q2", tag: "Explanation", title: "Describing plasmolysis", max: 2,
          rubric: "2 marks: the vacuole shrinks AND the cell membrane (protoplast) pulls away from the cell wall. 1 mark: one feature only.",
          draft: 2, final: 2, confidence: 0.97,
          rationale: "Both features of plasmolysis are described in the correct sequence, and the term is applied correctly.",
          evidence: [
            {
              regionId: "r3",
              quote: "The vacuole shrinks and the cell membrane pulls away from the cell wall, so the cell becomes plasmolysed.",
              role: "award",
              note: "Both required features are present: the vacuole shrinks and the membrane pulls away from the wall.",
            },
          ],
          flag: null,
        },
        {
          id: "C4", q: "Q3", tag: "Explanation", title: "Water entry in pure water", max: 2,
          rubric: "2 marks: water enters by osmosis, down a water-potential gradient (higher in pure water). 1 mark: direction only.",
          draft: 2, final: 2, confidence: 0.95,
          rationale: "Water entry, the process and the gradient direction are all explicit.",
          evidence: [
            {
              regionId: "r4",
              quote: "Water enters the cell by osmosis because the pure water has a higher water potential than the cell sap.",
              role: "award",
              note: "States water entry, osmosis and the direction of the water-potential gradient.",
            },
          ],
          flag: null,
        },
        {
          id: "C5", q: "Q3", tag: "Explanation", title: "Turgid state and the cell wall", max: 2,
          rubric: "2 marks: describes the turgid state (membrane pushed against the wall) AND explains that the cell wall prevents lysis. 1 mark: one feature only.",
          draft: 2, final: 2, confidence: 0.92,
          rationale: "The turgid state is explained and the cell wall's role in preventing bursting is stated separately. Both marks are supported.",
          evidence: [
            {
              regionId: "r5",
              quote: "The vacuole fills and pushes the cell membrane against the cell wall, so the cell becomes turgid.",
              role: "award",
              note: "Describes the turgid state with the membrane pressed against the wall.",
            },
            {
              regionId: "r6",
              quote: "The cell wall stops the cell from bursting.",
              role: "award",
              note: "Explains the protective role of the cell wall.",
            },
          ],
          flag: null,
        },
      ],
      review: {
        status: "confirmed",
        badge: "Confirmed",
        tone: "green",
        icon: "✓",
        delta: "Draft 8 → Final 8 · no changes",
        scoreLabel: "Final score<br>confirmed",
        summary:
          "Review confirmed the draft without changes. All 8 awarded marks trace to quoted spans, and the 2 withheld marks are each explained against the rubric. Lowest OCR confidence is 0.93, so no human check is required.",
        checks: [
          { id: "coverage", label: "Rubric coverage", status: "pass", detail: "All 5 criteria addressed; 10 of 10 marks accounted for." },
          { id: "grounding", label: "Evidence grounding", status: "pass", detail: "Every award and deduction cites a region and a quote that appears verbatim in the OCR text." },
          { id: "arithmetic", label: "Arithmetic", status: "pass", detail: "Draft total 8 = 1 + 1 + 2 + 2 + 2." },
          { id: "reliability", label: "OCR reliability gate", status: "pass", detail: "Lowest contributing region confidence is 0.93 (r6), above the 0.80 threshold." },
          { id: "fidelity", label: "Rubric fidelity", status: "pass", detail: "Deductions on C1 and C2 apply the rubric wording literally; no criterion is credited twice." },
        ],
        revision: null,
        humanReview: null,
      },
    },

    jonah: {
      id: "jonah",
      tabCode: "CASE B",
      name: "Jonah Park",
      initials: "JP",
      topic: "Enzyme kinetics · Biology · 10 marks",
      meta: "Year 11 · Biology · Script SYN-BIO-027",
      scriptId: "SYN-BIO-027",
      totalMax: 10,
      referenceScore: 6,
      outcomeShort: "Revised 7 → 6",
      outcomeTone: "revise",
      questions: [
        {
          id: "Q1",
          prompt: "The graph shows product formed against time at 25°C. Describe the shape of the curve.",
          marks: 3,
          regionIds: ["r1", "r2"],
          lines: false,
        },
        { id: "Q2", prompt: "Explain why the initial rate is higher at 45°C.", marks: 2, regionIds: ["r3"], lines: false },
        {
          id: "Q3",
          prompt: "Predict and explain the effect of raising the temperature to 70°C.",
          marks: 5,
          regionIds: ["r4", "r5", "r6"],
          lines: false,
        },
      ],
      regions: {
        r1: { id: "r1", q: "Q1", confidence: 0.97, text: "The curve rises steeply at first, then levels off." },
        r2: { id: "r2", q: "Q1", confidence: 0.95, text: "It levels off because the enzyme is becoming denatured." },
        r3: { id: "r3", q: "Q2", confidence: 0.94, text: "The particles have more kinetic energy at 45°C, so they move faster." },
        r4: { id: "r4", q: "Q3", confidence: 0.96, text: "At 70°C the enzyme is denatured." },
        r5: { id: "r5", q: "Q3", confidence: 0.95, text: "The active site changes shape, so the substrate no longer fits." },
        r6: { id: "r6", q: "Q3", confidence: 0.96, text: "The reaction stops completely." },
      },
      criteria: [
        {
          id: "C1", q: "Q1", tag: "Graph shape", title: "Describing the 25°C curve", max: 3,
          rubric: "3 marks: steep initial rise (1); rate slows as substrate is used up (1); plateau because substrate is depleted or active sites are saturated (1).",
          draft: 3, final: 2, confidence: 0.94,
          draftRationale: "Steep rise, plateau and an explanation for the plateau are all present.",
          rationale: "The steep rise and plateau are described, but the slowing of the rate is not mentioned. Levelling off is attributed to denaturation, which is incorrect at 25°C and earns no explanation mark.",
          evidence: [
            {
              regionId: "r1",
              quote: "The curve rises steeply at first, then levels off.",
              role: "award",
              note: "Initial steep rise and the plateau are described.",
            },
            {
              regionId: "r2",
              quote: "It levels off because the enzyme is becoming denatured.",
              role: "deduction",
              draftRole: "award",
              draftNote: "Accepted as the explanation for why the curve levels off.",
              note: "The explanation given is incorrect at 25°C and does not match the mark scheme; it cannot earn the explanation mark.",
            },
          ],
          flag: { type: "revised", text: "Revised by Review · was 3" },
        },
        {
          id: "C2", q: "Q2", tag: "Kinetics", title: "Initial rate at 45°C", max: 2,
          rubric: "2 marks: more kinetic energy (1) AND more frequent enzyme–substrate collisions or more enzyme–substrate complexes (1).",
          draft: 1, final: 1, confidence: 0.91,
          rationale: "More kinetic energy is stated correctly. The answer stops at 'move faster' and never links this to more frequent enzyme–substrate collisions, so the second mark is withheld.",
          evidence: [
            {
              regionId: "r3",
              quote: "The particles have more kinetic energy at 45°C, so they move faster.",
              role: "deduction",
              note: "Kinetic energy is stated, but the link to more frequent collisions or complexes is missing.",
            },
          ],
          flag: null,
        },
        {
          id: "C3", q: "Q3", tag: "Denaturation", title: "Effect of 70°C on the enzyme", max: 2,
          rubric: "2 marks: enzyme denatured (1) AND active site changes shape so the substrate is no longer complementary (1).",
          draft: 2, final: 2, confidence: 0.96,
          rationale: "Denaturation is named and the active-site change is explained in terms of the substrate no longer fitting.",
          evidence: [
            {
              regionId: "r4",
              quote: "At 70°C the enzyme is denatured.",
              role: "award",
              note: "Correctly identifies denaturation at 70°C.",
            },
            {
              regionId: "r5",
              quote: "The active site changes shape, so the substrate no longer fits.",
              role: "award",
              note: "Explains the shape change and loss of complementarity.",
            },
          ],
          flag: null,
        },
        {
          id: "C4", q: "Q3", tag: "Consequence", title: "Effect on reaction rate", max: 3,
          rubric: "3 marks: rate falls to zero (1); no enzyme–substrate complexes form (1); explicit link from lost active-site shape to the absence of complexes (1).",
          draft: 1, final: 1, confidence: 0.88,
          rationale: "'The reaction stops completely' supports only the first mark. The answer never states that no enzyme–substrate complexes can form, so the remaining two marks are withheld.",
          evidence: [
            {
              regionId: "r6",
              quote: "The reaction stops completely.",
              role: "award",
              note: "Supports the first mark only: the rate falls to zero. Enzyme–substrate complexes are not mentioned.",
            },
          ],
          flag: null,
        },
      ],
      review: {
        status: "revised_and_confirmed",
        badge: "Revised & verified",
        tone: "amber",
        icon: "↻",
        delta: "Draft 7 → Final 6 · C1 returned to Grading",
        scoreLabel: "Final score<br>revised &amp; verified",
        summary:
          "Review accepted three criteria but returned C1. The draft credited an explanation that is scientifically wrong at 25°C and unsupported by the mark scheme. Grading re-marked C1 from 3 to 2, and Review verified the revision. The final score is 6/10.",
        checks: [
          { id: "coverage", label: "Rubric coverage", status: "pass", detail: "All 4 criteria addressed; 10 of 10 marks accounted for." },
          { id: "grounding", label: "Evidence & consistency", status: "revise", detail: "C1 credited r2 ('enzyme is becoming denatured') as the explanation mark. That contradicts the 25°C condition and the mark scheme." },
          { id: "arithmetic", label: "Arithmetic", status: "pass", detail: "Draft total 7 = 3 + 1 + 2 + 1; revised total 6 = 2 + 1 + 2 + 1." },
          { id: "reliability", label: "OCR reliability gate", status: "pass", detail: "Lowest region confidence is 0.94 (r3), above the 0.80 threshold." },
          { id: "revision", label: "Revision loop", status: "pass", detail: "C1 returned to Grading, re-marked to 2/3 and re-verified in one round (max 1)." },
        ],
        revision: {
          criterionId: "C1",
          from: 3,
          to: 2,
          draftTotal: 7,
          finalTotal: 6,
          maxSupportedPoints: 2,
          finding:
            "The explanation mark on C1 is credited to r2 ('the enzyme is becoming denatured'), which is incorrect at 25°C and unsupported by the mark scheme. r1 describes a rise and plateau but not the slowing of rate.",
          reason: "The explanation mark was credited to an incorrect claim; only the steep rise and plateau are supported.",
        },
        humanReview: null,
      },
    },

    ava: {
      id: "ava",
      tabCode: "CASE C",
      name: "Ava Torres",
      initials: "AT",
      topic: "Quadratic equations · Maths · 10 marks",
      meta: "Year 11 · Mathematics · Script SYN-MAT-041",
      scriptId: "SYN-MAT-041",
      totalMax: 10,
      referenceScore: 10,
      outcomeShort: "Human review · 9/10",
      outcomeTone: "escalate",
      questions: [
        { id: "Q1", prompt: "Solve x² − 5x + 6 = 0 by factorising.", marks: 4, regionIds: ["r1", "r2"], lines: true },
        {
          id: "Q2",
          prompt: "Solve 2x² + 7x − 4 = 0 using the quadratic formula. Give your answers exactly.",
          marks: 4,
          regionIds: ["r3", "r4", "r5"],
          lines: true,
        },
        {
          id: "Q3",
          prompt: "x² + kx + 9 = 0 has exactly one real root. Find the possible values of k.",
          marks: 2,
          regionIds: ["r6", "r7"],
          lines: true,
        },
      ],
      regions: {
        r1: { id: "r1", q: "Q1", confidence: 0.99, text: "(x − 2)(x − 3) = 0" },
        r2: { id: "r2", q: "Q1", confidence: 0.98, text: "x = 2 or x = 3" },
        r3: { id: "r3", q: "Q2", confidence: 0.97, text: "a = 2, b = 7, c = −4" },
        r4: { id: "r4", q: "Q2", confidence: 0.94, text: "x = (−7 ± √(7² − 4 × 2 × (−4))) / (2 × 2)" },
        r5: { id: "r5", q: "Q2", confidence: 0.95, text: "x = (−7 ± 9) / 4, so x = 0.5 or x = −4" },
        r6: { id: "r6", q: "Q3", confidence: 0.93, text: "b² − 4ac = 0, so k² − 36 = 0" },
        r7: { id: "r7", q: "Q3", confidence: 0.58, text: "k = 6 or k = 6" },
      },
      criteria: [
        {
          id: "C1", q: "Q1", tag: "Factorisation", title: "Correct factorised form", max: 2,
          rubric: "2 marks: correct factorised form (x − 2)(x − 3) = 0. 1 mark: correct pair with a sign error.",
          draft: 2, final: 2, confidence: 0.98,
          rationale: "The expression is factorised correctly; expanding gives x² − 5x + 6.",
          evidence: [
            {
              regionId: "r1",
              quote: "(x − 2)(x − 3) = 0",
              role: "award",
              note: "Correct factor pair for a product of +6 and a sum of −5.",
            },
          ],
          flag: null,
        },
        {
          id: "C2", q: "Q1", tag: "Roots", title: "Both roots stated", max: 2,
          rubric: "2 marks: both x = 2 and x = 3 stated. 1 mark: one root only.",
          draft: 2, final: 2, confidence: 0.97,
          rationale: "Both solutions follow directly from the factorised equation and are stated clearly.",
          evidence: [
            {
              regionId: "r2",
              quote: "x = 2 or x = 3",
              role: "award",
              note: "Both roots are stated.",
            },
          ],
          flag: null,
        },
        {
          id: "C3", q: "Q2", tag: "Formula", title: "Quadratic formula set-up", max: 2,
          rubric: "2 marks: correct coefficients and correct substitution into the quadratic formula.",
          draft: 2, final: 2, confidence: 0.95,
          rationale: "The coefficients are stated and substituted correctly; the discriminant simplifies to 81.",
          evidence: [
            {
              regionId: "r3",
              quote: "a = 2, b = 7, c = −4",
              role: "award",
              note: "Identifies a, b and c with the correct signs.",
            },
            {
              regionId: "r4",
              quote: "x = (−7 ± √(7² − 4 × 2 × (−4))) / (2 × 2)",
              role: "award",
              note: "Substitutes correctly under the radical and in the denominator.",
            },
          ],
          flag: null,
        },
        {
          id: "C4", q: "Q2", tag: "Roots", title: "Exact roots", max: 2,
          rubric: "2 marks: both roots correct: x = 0.5 and x = −4. 1 mark: one root only.",
          draft: 2, final: 2, confidence: 0.94,
          rationale: "Simplification and both final values are correct.",
          evidence: [
            {
              regionId: "r5",
              quote: "x = (−7 ± 9) / 4, so x = 0.5 or x = −4",
              role: "award",
              note: "Simplifies to (−7 ± 9) / 4 and gives both roots correctly.",
            },
          ],
          flag: null,
        },
        {
          id: "C5", q: "Q3", tag: "Discriminant", title: "Both values of k", max: 2,
          rubric: "2 marks: k = 6 AND k = −6. 1 mark: one value only or an uncertain read that changes the answer.",
          draft: 1, final: 1, confidence: 0.58,
          rationale: "The discriminant condition and k² = 36 are correct. The transcript shows only k = 6, so one mark is awarded; the second value depends on the uncertain glyph in r7.",
          evidence: [
            {
              regionId: "r6",
              quote: "b² − 4ac = 0, so k² − 36 = 0",
              role: "award",
              note: "Correct discriminant condition and simplification to k² = 36.",
            },
            {
              regionId: "r7",
              quote: "k = 6 or k = 6",
              role: "context",
              note: "OCR confidence 0.58. A faint stroke before the second 6 in the source may be a minus sign that was dropped; the score depends on this token.",
            },
          ],
          flag: { type: "held", text: "Held · OCR 0.58" },
        },
      ],
      review: {
        status: "escalated_pending_human",
        badge: "Human review requested",
        tone: "red",
        icon: "!",
        delta: "Draft 9 → Provisional 9 · range 9–10",
        scoreLabel: "Provisional score<br>human review",
        summary:
          "C1–C4 are fully grounded. C5 turns on r7, where OCR confidence is 0.58 and a stroke before the second 6 may be a dropped minus sign. If confirmed, C5 rises from 1/2 to 2/2 and the total moves from 9 to 10. Review will not guess: a person decides.",
        checks: [
          { id: "coverage", label: "Rubric coverage", status: "pass", detail: "All 5 criteria addressed; 10 of 10 marks accounted for." },
          { id: "grounding", label: "Evidence grounding", status: "pass", detail: "C1–C4 quotes appear verbatim in the OCR text and support the marks awarded." },
          { id: "arithmetic", label: "Arithmetic", status: "pass", detail: "Draft total 9 = 2 + 2 + 2 + 2 + 1." },
          { id: "reliability", label: "OCR reliability gate", status: "escalate", detail: "r7 has OCR confidence 0.58, below the 0.80 gate; C5 depends on it." },
          { id: "sensitivity", label: "Score sensitivity", status: "escalate", detail: "A minus sign before the second 6 would add 1 mark on C5 (9 → 10)." },
        ],
        revision: null,
        humanReview: {
          criterionId: "C5",
          initialTotal: 9,
          prompt: "Does a minus sign precede the second 6 in region r7?",
          detail:
            "The OCR read 'k = 6 or k = 6' at 0.58 confidence. Inspect the source glyph before the second 6: if a minus sign is present, C5 earns 2/2 and the total becomes 10/10.",
          options: [
            {
              id: "confirm-minus",
              label: "Confirm a minus sign",
              detail: "Award +1 on C5 · final 10/10",
              shortPill: "+1 mark",
              points: 2,
              total: 10,
              short: "Confirmed a minus sign",
              flagText: "Human confirmed · +1",
              delta: "Human confirmed the minus sign · C5 1 → 2 · +1 mark",
              ledgerLabel: "Final score · human confirmed",
              ledgerSub: "C5 raised to 2 / 2 · +1 applied after human check",
              summary:
                "Review accepted the human decision. C5 is raised to 2/2 and the final score is 10/10. The escalation and the decision are both recorded in the audit trail.",
            },
            {
              id: "uphold",
              label: "Uphold the OCR read",
              detail: "Keep C5 at 1/2 · final 9/10",
              shortPill: "no change",
              points: 1,
              total: 9,
              short: "Upheld the OCR read",
              flagText: "Human upheld OCR read",
              delta: "Human upheld the OCR read · C5 unchanged · 0 marks",
              ledgerLabel: "Final score · human upheld",
              ledgerSub: "C5 stays at 1 / 2 · no change after human check",
              summary:
                "Review accepted the human decision. C5 stays at 1/2 and the final score is 9/10. The escalation and the decision are both recorded in the audit trail.",
            },
          ],
        },
      },
    },
  };

  const CASE_ORDER = ["maya", "jonah", "ava"];

  /* ---------------------------------------------------------------------
     Runtime state
     --------------------------------------------------------------------- */
  const state = {
    manifest: null,
    manifestRaw: "",
    manifestError: null,
    caseId: "maya",
    phase: "done", // ready | ocr | grading | review | done
    selectedCriterion: null,
    selectedRegion: null,
    traceTab: "review", // ocr | grading | review | envelope
    humanDecisions: {},
    timers: [],
  };

  const AGENT_ORDER = ["ocr-agent", "grading-agent", "review-agent"];
  const AGENT_META = {
    "ocr-agent": { num: "01", tab: "ocr", color: "#E8B759", icon: ICON_SCAN, role: "Perception · reads the page", link: "regions", working: "Reading the page" },
    "grading-agent": { num: "02", tab: "grading", color: "#F08D6C", icon: ICON_RUBRIC, role: "Judgement · applies the rubric", link: "draft", working: "Matching rubric to quotes" },
    "review-agent": { num: "03", tab: "review", color: "#86D3B6", icon: ICON_SHIELD, role: "Audit · challenges the marks", link: "verdict", working: "Auditing the draft" },
  };

  const IS_RUNNING = (p) => p === "ocr" || p === "grading" || p === "review";

  function agentFromManifest(id) {
    const m = state.manifest || FALLBACK_MANIFEST;
    const found = (m.agents || []).find((a) => a.id === id);
    return found || { id: id, name: id, role: "" };
  }

  function clearTimers() {
    state.timers.forEach((t) => clearTimeout(t));
    state.timers = [];
  }

  function announce(message) {
    const el = $("#sr-announcer");
    if (el) el.textContent = message;
  }

  /* ---------------------------------------------------------------------
     View model (current case + optional human decision)
     --------------------------------------------------------------------- */
  function getView(c) {
    const decisionId = state.humanDecisions[c.id] || null;
    const hr = c.review.humanReview;
    let option = null;
    if (hr && decisionId) {
      option = hr.options.find((o) => o.id === decisionId) || null;
    }

    const criteria = c.criteria.map((cr) => {
      let finalPoints = cr.final;
      let flag = cr.flag ? { ...cr.flag } : null;
      if (option && hr.criterionId === cr.id) {
        finalPoints = option.points;
        flag = { type: "human", text: option.flagText };
      }
      return Object.assign({}, cr, { finalPoints: finalPoints, flag: flag });
    });

    const totalDraft = sum(criteria.map((cr) => cr.draft));
    const totalFinal = sum(criteria.map((cr) => cr.finalPoints));

    let review = c.review;
    let human = { resolved: false, option: null, decisionId: null };

    if (option) {
      human = { resolved: true, option: option, decisionId: option.id };
      review = Object.assign({}, c.review, {
        status: "resolved_by_human",
        badge: "Resolved by human",
        tone: "green",
        icon: "✓",
        delta: option.delta,
        scoreLabel: "Final score<br>human decision",
        summary: option.summary,
        checks: c.review.checks.map((ch) => {
          if (ch.status !== "escalate") return ch;
          if (ch.id === "reliability") {
            return Object.assign({}, ch, {
              status: "pass",
              detail: "Human decision recorded for r7 (OCR 0.58): " + option.short + ".",
            });
          }
          if (ch.id === "sensitivity") {
            return Object.assign({}, ch, {
              status: "pass",
              detail:
                option.id === "confirm-minus"
                  ? "Minus sign confirmed; +1 applied on C5 (9 → 10)."
                  : "OCR read upheld; no adjustment on C5 (final 9/10).",
            });
          }
          return ch;
        }),
      });
    }

    return {
      criteria: criteria,
      totalDraft: totalDraft,
      totalFinal: totalFinal,
      review: review,
      human: human,
      humanOption: option,
    };
  }

  /* ---------------------------------------------------------------------
     Agent message payloads
     --------------------------------------------------------------------- */
  function ocrPayload(c) {
    const regions = Object.values(c.regions);
    const minConf = Math.min.apply(null, regions.map((r) => r.confidence));
    const flagged = regions.filter((r) => r.confidence < 0.8).map((r) => r.id);
    return {
      message: "extraction.completed",
      scriptId: c.scriptId,
      synthetic: true,
      regions: regions.map((r) => ({
        id: r.id,
        questionId: r.q,
        text: r.text,
        confidence: r.confidence,
      })),
      minConfidence: minConf,
      flaggedRegions: flagged,
      reviewThreshold: 0.8,
    };
  }

  function gradePayload(c, view, useFinal) {
    const revised = Boolean(useFinal && c.review.revision);
    const crits = view.criteria.map((cr) => ({
      criterionId: cr.id,
      maxPoints: cr.max,
      points: useFinal ? cr.finalPoints : cr.draft,
      evidence: cr.evidence.map((ev) => ({
        regionId: ev.regionId,
        quote: ev.quote,
        role: !useFinal && ev.draftRole ? ev.draftRole : ev.role,
        note: !useFinal && ev.draftNote ? ev.draftNote : ev.note,
      })),
      rationale: !useFinal && cr.draftRationale ? cr.draftRationale : cr.rationale,
      confidence: cr.confidence,
    }));
    const payload = {
      message: revised ? "grading.revision_applied" : "grading.draft_ready",
      scriptId: c.scriptId,
      synthetic: true,
      criteria: crits,
      total: sum(crits.map((x) => x.points)),
      scaleMax: c.totalMax,
      revisionRounds: revised ? 1 : 0,
    };
    if (revised) {
      payload.supersedes = [
        {
          criterionId: c.review.revision.criterionId,
          previousPoints: c.review.revision.from,
          points: c.review.revision.to,
          reason: c.review.revision.reason,
        },
      ];
    }
    return payload;
  }

  function revisionRequestPayload(c) {
    const r = c.review.revision;
    return {
      scriptId: c.scriptId,
      criterionId: r.criterionId,
      finding: r.finding,
      maxSupportedPoints: r.maxSupportedPoints,
      action: "Re-mark this criterion only; leave other criteria unchanged.",
    };
  }

  function humanDecisionPayload(c, view) {
    const opt = view.human.option;
    return {
      scriptId: c.scriptId,
      decidedBy: "human-reviewer",
      simulated: true,
      criterionId: c.review.humanReview.criterionId,
      choice: opt.id,
      label: opt.label,
      awardedPoints: opt.points,
      total: opt.total,
      note: opt.summary,
    };
  }

  function reviewPayload(c, view, asEscalated) {
    const r = c.review;
    const rev = r.revision;
    const initialEscalation = Boolean(asEscalated && r.humanReview);
    let verdict, totalFinal, checks, humanDecision, message, humanRequired, summary;

    if (initialEscalation) {
      verdict = "escalated_pending_human";
      totalFinal = r.humanReview.initialTotal;
      checks = r.checks;
      humanDecision = null;
      message = "review.escalated";
      humanRequired = true;
      summary = r.summary;
    } else {
      verdict = view.review.status;
      totalFinal = view.totalFinal;
      checks = view.review.checks;
      humanDecision = view.human.resolved ? humanDecisionPayload(c, view) : null;
      message =
        verdict === "confirmed"
          ? "review.confirmed"
          : verdict === "revised_and_confirmed"
          ? "review.confirmed"
          : verdict === "resolved_by_human"
          ? "review.resolved_by_human"
          : "review.escalated";
      humanRequired = verdict === "escalated_pending_human";
      summary = view.review.summary;
    }

    const payload = {
      message: message,
      scriptId: c.scriptId,
      synthetic: true,
      verdict: verdict,
      draftTotal: view.totalDraft,
      finalTotal: totalFinal,
      scaleMax: c.totalMax,
      humanReviewRequired: humanRequired,
      revisionRounds: rev ? 1 : 0,
      adjustments: rev
        ? [{ criterionId: rev.criterionId, from: rev.from, to: rev.to, reason: rev.reason }]
        : [],
      checks: checks,
      humanDecision: humanDecision,
      summary: summary,
    };
    return payload;
  }

  function envelopePayload(c, view, phase) {
    const ocrShown = phase === "grading" || phase === "review" || phase === "done";
    const gradingShown = phase === "review" || phase === "done";
    const done = phase === "done";
    const corr = "corr-" + c.scriptId;
    const msgs = [];
    const push = (from, to, type, payload) => {
      const seq = msgs.length + 1;
      msgs.push({
        seq: seq,
        id: "msg-" + c.scriptId + "-" + String(seq).padStart(2, "0"),
        from: from,
        to: to,
        type: type,
        correlationId: corr,
        synthetic: true,
        payload: payload,
      });
    };
    const ocr = ocrPayload(c);

    if (ocrShown) push("ocr-agent", "grading-agent", "extraction.completed", ocr);

    if (phase === "grading") {
      // OCR is done; Grading is still working. No grading artifact yet.
    } else if (phase === "review") {
      push("grading-agent", "review-agent", "grading.draft_ready", gradePayload(c, view, false));
    } else if (done) {
      const rev = c.review.revision;
      const hr = c.review.humanReview;
      if (rev) {
        push("grading-agent", "review-agent", "grading.draft_ready", gradePayload(c, view, false));
        push("review-agent", "grading-agent", "review.revision_requested", revisionRequestPayload(c));
        push("grading-agent", "review-agent", "grading.revision_applied", gradePayload(c, view, true));
        push("review-agent", "result", "review.confirmed", reviewPayload(c, view, false));
      } else if (hr) {
        push("grading-agent", "review-agent", "grading.draft_ready", gradePayload(c, view, true));
        push("review-agent", "human-reviewer", "review.escalated", reviewPayload(c, view, true));
        if (view.human.resolved) {
          push("human-reviewer", "review-agent", "human.decision_recorded", humanDecisionPayload(c, view));
          push("review-agent", "result", "review.resolved_by_human", reviewPayload(c, view, false));
        }
      } else {
        push("grading-agent", "review-agent", "grading.draft_ready", gradePayload(c, view, true));
        push("review-agent", "result", "review.confirmed", reviewPayload(c, view, false));
      }
    }

    return {
      protocol: "agent-message/1.0",
      network: "pigaijuyou-evidence-grading@" + (state.manifest ? state.manifest.version : "0.1.0"),
      synthetic: true,
      caseId: c.id,
      messages: msgs,
    };
  }

  /* ---------------------------------------------------------------------
     Render: scenario tabs
     --------------------------------------------------------------------- */
  function renderScenarioTabs() {
    const wrap = $("#scenario-tabs");
    if (!wrap) return;
    if (wrap.dataset.built !== "1") {
      wrap.innerHTML = CASE_ORDER.map((id) => {
        const c = CASES[id];
        return (
          '<button type="button" class="case-tab" data-case="' + c.id + '" aria-pressed="false">' +
          '<span class="case-code">' + esc(c.tabCode) + "</span>" +
          '<span class="case-outcome out-' + c.outcomeTone + '">' + esc(c.outcomeShort) + "</span>" +
          '<span class="case-name">' + esc(c.name) + "</span>" +
          '<span class="case-topic">' + esc(c.topic) + "</span>" +
          "</button>"
        );
      }).join("");
      wrap.dataset.built = "1";
    }
    $$(".case-tab", wrap).forEach((btn) => {
      btn.setAttribute("aria-pressed", btn.dataset.case === state.caseId ? "true" : "false");
    });
  }

  /* ---------------------------------------------------------------------
     Render: pipeline
     --------------------------------------------------------------------- */
  function nodeStatesFor(phase) {
    if (phase === "done") return ["done", "done", "done"];
    if (phase === "ready") return ["idle", "idle", "idle"];
    if (phase === "ocr") return ["active", "idle", "idle"];
    if (phase === "grading") return ["done", "active", "idle"];
    if (phase === "review") return ["done", "done", "active"];
    return ["idle", "idle", "idle"];
  }

  function traceAvailable(c, view, phase) {
    const done = phase === "done";
    return {
      ocr: phase === "grading" || phase === "review" || done,
      grading: phase === "review" || done,
      review: done,
      envelope: phase === "grading" || phase === "review" || done,
    };
  }

  function reviewShortStatus(c, view) {
    const s = view.review.status;
    if (s === "confirmed") return "confirmed";
    if (s === "revised_and_confirmed") return "1 revision";
    if (s === "escalated_pending_human") return "1 escalation";
    if (s === "resolved_by_human") return "human resolved";
    return s;
  }

  function renderPipeline(c, view) {
    const track = $("#pipeline-track");
    if (!track) return;
    const phase = state.phase;
    const states = nodeStatesFor(phase);
    const avail = traceAvailable(c, view, phase);
    const regions = Object.values(c.regions);
    const minConf = Math.min.apply(null, regions.map((r) => r.confidence));
    const flaggedN = regions.filter((r) => r.confidence < 0.8).length;

    function metricFor(id, idx) {
      const st = states[idx];
      const meta = AGENT_META[id];
      if (st === "idle") return { text: "Standing by", time: "—" };
      if (st === "active") {
        if (id === "ocr-agent") return { text: "Reading " + regions.length + " regions…", time: "working" };
        if (id === "grading-agent") return { text: "Matching " + c.criteria.length + " criteria to quotes…", time: "working" };
        return { text: "Running " + c.review.checks.length + " audit checks…", time: "working" };
      }
      if (id === "ocr-agent") {
        return {
          text: regions.length + " regions · min conf " + fmt2(minConf) + (flaggedN ? " · " + flaggedN + " flagged" : ""),
          time: "0.8 s",
        };
      }
      if (id === "grading-agent") {
        if (phase === "review") {
          return { text: "draft " + view.totalDraft + " / " + c.totalMax + " · " + c.criteria.length + " criteria cited", time: "0.9 s" };
        }
        if (c.review.revision) {
          return { text: "revised to " + view.totalFinal + " / " + c.totalMax + " · C1 re-marked", time: "0.4 s" };
        }
        return { text: "draft " + view.totalFinal + " / " + c.totalMax + " · " + c.criteria.length + " criteria cited", time: "0.9 s" };
      }
      return {
        text: c.review.checks.length + " checks · " + reviewShortStatus(c, view),
        time: "1.0 s",
      };
    }

    const parts = [];
    AGENT_ORDER.forEach((id, idx) => {
      const meta = AGENT_META[id];
      const ag = agentFromManifest(id);
      const st = states[idx];
      const viewing = state.traceTab === meta.tab && avail[meta.tab];
      const m = metricFor(id, idx);
      const statusLabel = st === "active" ? "Working" : st === "done" ? "Done" : "Idle";
      const dot = st === "active" ? '<span class="spin" aria-hidden="true"></span>' : "";
      const progress = st === "active" ? '<span class="an-progress" aria-hidden="true"><i></i></span>' : "";
      const aria =
        (ag.name || meta.role) + ", " + statusLabel + ". " + m.text +
        (avail[meta.tab] ? ". Select to view " + meta.tab + " message." : ".");
      parts.push(
        '<button type="button" class="agent-node" data-agent="' + id + '" data-state="' + st + '" data-viewing="' + (viewing ? "true" : "false") + '" style="--node:' + meta.color + '" aria-label="' + esc(aria) + '">' +
          '<span class="an-head"><span class="an-id"><i class="an-dot" aria-hidden="true"></i>' + meta.num + " · " + esc(ag.role || "") + "</span>" +
          '<span class="an-status">' + dot + esc(statusLabel) + "</span></span>" +
          '<span class="an-main"><span class="an-icon">' + meta.icon + "</span>" +
          '<span class="an-titles"><span class="an-name">' + esc(ag.name || id) + '</span><span class="an-role">' + esc(meta.role) + "</span></span></span>" +
          '<span class="an-metric"><span>' + esc(m.text) + '</span><span class="an-time">' + esc(m.time) + "</span></span>" +
          progress +
        "</button>"
      );
      if (idx < AGENT_ORDER.length - 1) {
        const nextMeta = AGENT_META[AGENT_ORDER[idx + 1]];
        const linkState = st === "done" ? "done" : st === "active" ? "active" : "idle";
        parts.push(
          '<div class="node-link" data-state="' + linkState + '" aria-hidden="true">' +
            '<span class="nl-label">' + esc(meta.link) + "</span>" +
            '<div class="nl-line"><i></i></div>' +
          "</div>"
        );
      }
    });
    track.innerHTML = parts.join("");
  }

  /* ---------------------------------------------------------------------
     Render: paper
     --------------------------------------------------------------------- */
  function regionInnerHTML(c, region, showMarks, useDraftRoles) {
    const text = region.text;
    if (!showMarks) return esc(text);
    const found = [];
    c.criteria.forEach((cr) => {
      cr.evidence.forEach((ev) => {
        if (ev.regionId !== region.id) return;
        const start = text.indexOf(ev.quote);
        if (start < 0) return;
        const end = start + ev.quote.length;
        if (found.some((f) => start < f.end && end > f.start)) return;
        found.push({ start: start, end: end, ev: ev, criterionId: cr.id });
      });
    });
    found.sort((a, b) => a.start - b.start);
    let out = "";
    let pos = 0;
    found.forEach((f) => {
      out += esc(text.slice(pos, f.start));
      const ev = f.ev;
      const role = useDraftRoles && ev.draftRole ? ev.draftRole : ev.role;
      const active =
        state.selectedCriterion === f.criterionId ||
        (state.selectedRegion && state.selectedRegion === region.id);
      out +=
        '<mark class="ev-mark is-' + esc(role) + (active ? " is-active" : "") + '"' +
        ' data-criterion="' + esc(f.criterionId) + '" data-region="' + esc(region.id) + '" data-role="' + esc(role) + '"' +
        ' role="button" tabindex="0" aria-pressed="' + (active ? "true" : "false") + '"' +
        ' aria-label="Evidence for ' + esc(f.criterionId) + " in region " + esc(region.id) + ": " + esc(ev.quote) + '">' +
        esc(text.slice(f.start, f.end)) +
        "</mark>";
      pos = f.end;
    });
    out += esc(text.slice(pos));
    return out;
  }

  function regionSpanHTML(c, region, opts) {
    const showMarks = opts.showMarks;
    const useDraftRoles = opts.useDraftRoles;
    const ocrShown = opts.ocrShown;
    const low = region.confidence < 0.8;
    const active = state.selectedRegion === region.id;
    const inner = regionInnerHTML(c, region, showMarks, useDraftRoles);
    // light a region when the selected criterion depends on it
    let criterionRegion = false;
    if (showMarks && state.selectedCriterion) {
      criterionRegion = c.criteria.some(
        (cr) => cr.id === state.selectedCriterion && cr.evidence.some((ev) => ev.regionId === region.id)
      );
    }
    const cls =
      "region" +
      (low && showMarks ? " is-low" : "") +
      (active || criterionRegion ? " is-region-active" : "");
    const label =
      "Region " + region.id + ", OCR confidence " + fmt2(region.confidence) +
      (low ? ", below the 0.80 review threshold" : "") + ". Select to see linked criteria.";
    let html =
      '<span class="' + cls + '" data-region="' + esc(region.id) + '" tabindex="0" aria-label="' + esc(label) + '">' +
      inner +
      "</span>";
    if (low && ocrShown) {
      html +=
        '<span class="ocr-flag" title="OCR confidence ' + fmt2(region.confidence) + ' — below the 0.80 review threshold">' +
        esc(region.id) + " · OCR " + fmt2(region.confidence) +
        "</span>";
    }
    return html;
  }

  function renderPaper(c, view) {
    const phase = state.phase;
    const done = phase === "done";
    const ocrShown = phase === "grading" || phase === "review" || done;
    const showMarks = phase === "review" || done;
    const useDraftRoles = phase === "review";
    const scanning = phase === "ocr";

    const meta = $("#paper-meta");
    if (meta) {
      meta.innerHTML =
        '<div class="student-row">' +
          '<span class="avatar" aria-hidden="true">' + esc(c.initials) + "</span>" +
          '<div class="student-info"><b>' + esc(c.name) + " · synthetic script</b><small>" + esc(c.meta) + "</small></div>" +
        "</div>";
    }

    const sheet = $("#paper-sheet");
    if (sheet) {
      const qHtml = c.questions.map((q) => {
        const regionsHtml = q.regionIds.map((rid) =>
          regionSpanHTML(c, c.regions[rid], { showMarks: showMarks, useDraftRoles: useDraftRoles, ocrShown: ocrShown })
        );
        const answerBody = q.lines
          ? regionsHtml.map((h) => '<span class="answer-line">' + h + "</span>").join("")
          : regionsHtml.join(" ");
        return (
          '<div class="q-block">' +
            '<div class="q-head"><span class="q-id">' + esc(q.id) + '</span><p class="q-prompt">' + esc(q.prompt) + '</p><span class="q-marks">' + q.marks + (q.marks === 1 ? " mark" : " marks") + "</span></div>" +
            '<p class="answer">' + answerBody + "</p>" +
          "</div>"
        );
      }).join("");

      const flagged = Object.values(c.regions).filter((r) => r.confidence < 0.8);
      let alertHtml = "";
      if (ocrShown && flagged.length) {
        alertHtml =
          '<div class="ocr-alert">' + ICON_WARN +
            "<span><b>" + flagged.length + (flagged.length === 1 ? " region" : " regions") + " flagged</b> · " +
            flagged.map((r) => esc(r.id) + " at OCR " + fmt2(r.confidence)).join(", ") +
            " is below the 0.80 gate. Review will check whether a person is needed.</span>" +
          "</div>";
      }
      sheet.innerHTML =
        '<div class="sheet-head"><span>OCR transcript · synthetic</span><span>' + esc(c.scriptId) + "</span></div>" +
        '<div class="sheet-body">' + qHtml + alertHtml + "</div>";
    }

    const wrap = sheet ? sheet.closest(".sheet-wrap") : null;
    if (wrap) wrap.classList.toggle("is-scanning", scanning);

    const legend = $("#paper-legend");
    if (legend) {
      let items = "";
      if (phase === "ready") {
        items = '<span class="legend-item"><span class="lg-swatch lg-soft"></span>Run the network to link marks to words</span>';
      } else if (phase === "ocr") {
        items = '<span class="legend-item"><span class="lg-swatch lg-soft"></span>OCR Agent is reading the page — wording and confidence are preserved</span>';
      } else if (phase === "grading") {
        items =
          '<span class="legend-item"><span class="lg-swatch lg-soft"></span>OCR readout ready · Grading Agent is matching criteria to spans</span>';
      } else {
        items += '<span class="legend-item"><span class="lg-swatch"></span>Red underline = evidence</span>';
        const hasDeduction = c.criteria.some((cr) => cr.evidence.some((ev) => ev.role === "deduction"));
        if (hasDeduction) items += '<span class="legend-item"><span class="lg-swatch lg-dash"></span>Dashed = supports a deduction</span>';
        const hasLow = Object.values(c.regions).some((r) => r.confidence < 0.8);
        if (hasLow) items += '<span class="legend-item"><span class="lg-swatch lg-amber"></span>Dotted = low OCR confidence</span>';
        items += '<span class="legend-item">Click a phrase or card to trace it</span>';
      }
      legend.innerHTML = '<div class="paper-legend">' + items + "</div>";
    }
  }

  /* ---------------------------------------------------------------------
     Render: ledger
     --------------------------------------------------------------------- */
  function criteriaForDisplay(c, view, done) {
    return view.criteria.map((cr) => Object.assign({}, cr, { displayPoints: done ? cr.finalPoints : cr.draft }));
  }

  function pointsPillHTML(cr, done) {
    const pts = cr.displayPoints;
    const cls = pts === cr.max ? "pts-full" : pts === 0 ? "pts-zero" : "pts-partial";
    if (done && cr.finalPoints !== cr.draft) {
      return (
        '<span class="crit-points ' + cls + '">' +
          '<span class="pts-old">' + cr.draft + "</span>" +
          '<span class="pts-arrow" aria-hidden="true">→</span>' +
          cr.finalPoints + " / " + cr.max +
        "</span>"
      );
    }
    return '<span class="crit-points ' + cls + '">' + pts + " / " + cr.max + "</span>";
  }

  function pendingCardHTML(cr) {
    return (
      '<article class="criterion is-pending" data-criterion="' + esc(cr.id) + '">' +
        '<div class="crit-head">' +
          '<div class="crit-head-main">' +
            '<div class="crit-id-row"><span class="crit-id">' + esc(cr.id) + '</span><span class="crit-tag">' + esc(cr.tag) + " · " + esc(cr.q) + "</span></div>" +
            '<h4 class="crit-title">' + esc(cr.title) + "</h4>" +
          "</div>" +
          '<span class="crit-points pts-pending">— / ' + cr.max + "</span>" +
        "</div>" +
        '<p class="crit-rubric"><span class="crit-label">Rubric</span>' + esc(cr.rubric) + "</p>" +
      "</article>"
    );
  }

  function roleLabel(role) {
    if (role === "award") return "supports award";
    if (role === "deduction") return "supports deduction";
    return "context for judgement";
  }

  function critCardHTML(c, cr, done, view) {
    const selected = state.selectedCriterion === cr.id;
    const linked = Boolean(state.selectedRegion && cr.evidence.some((ev) => ev.regionId === state.selectedRegion));
    const revised = done && cr.finalPoints !== cr.draft;
    const held = done && cr.flag && cr.flag.type === "held";
    const cls =
      "criterion" +
      (revised ? " is-revised" : "") +
      (held ? " is-held" : "") +
      (selected ? " is-selected" : "") +
      (linked ? " is-linked" : "");

    const evHtml = cr.evidence.map((ev) => {
      const role = !done && ev.draftRole ? ev.draftRole : ev.role;
      const note = !done && ev.draftNote ? ev.draftNote : ev.note;
      return (
        '<blockquote class="ev-quote" data-role="' + esc(role) + '">' +
          '<span class="ev-text">“' + esc(ev.quote) + "”</span>" +
          '<div class="ev-foot">' +
            '<span class="ev-region">' + esc(ev.regionId) + "</span>" +
            '<span class="ev-role ev-role-' + esc(role) + '">' + roleLabel(role) + "</span>" +
          "</div>" +
          (note ? '<div class="ev-note">' + esc(note) + "</div>" : "") +
        "</blockquote>"
      );
    }).join("");

    const rationale = !done && cr.draftRationale ? cr.draftRationale : cr.rationale;
    const ocrMin = Math.min.apply(null, cr.evidence.map((ev) => c.regions[ev.regionId].confidence));
    const confPct = Math.round(cr.confidence * 100);
    const lowConf = cr.confidence < 0.8 || ocrMin < 0.8;
    let flagHtml = "";
    if (done && cr.flag) {
      flagHtml = '<span class="crit-flag flag-' + esc(cr.flag.type) + '">' + esc(cr.flag.text) + "</span>";
    } else if (!done && cr.flag && cr.flag.type === "held") {
      flagHtml = '<span class="crit-flag flag-held">Awaiting Review</span>';
    } else if (!done && cr.flag && cr.flag.type === "revised") {
      flagHtml = "";
    }

    const aria =
      cr.id + ": " + cr.title + ", " + cr.displayPoints + " of " + cr.max + " marks" +
      (revised ? ", revised from " + cr.draft : "") + ". Select to highlight the quoted evidence.";
    return (
      '<article class="' + cls + '" data-criterion="' + esc(cr.id) + '" tabindex="0" role="button" aria-pressed="' + (selected ? "true" : "false") + '" aria-label="' + esc(aria) + '">' +
        '<div class="crit-head">' +
          '<div class="crit-head-main">' +
            '<div class="crit-id-row"><span class="crit-id">' + esc(cr.id) + '</span><span class="crit-tag">' + esc(cr.tag) + " · " + esc(cr.q) + "</span></div>" +
            '<h4 class="crit-title">' + esc(cr.title) + "</h4>" +
          "</div>" +
          pointsPillHTML(cr, done) +
        "</div>" +
        '<p class="crit-rubric"><span class="crit-label">Rubric</span>' + esc(cr.rubric) + "</p>" +
        '<div class="ev-list">' + evHtml + "</div>" +
        '<p class="crit-why"><span class="why-label">Why</span>' + esc(rationale) + "</p>" +
        '<div class="crit-foot">' +
          '<span class="conf"><span class="conf-bar' + (lowConf ? " is-low" : "") + '" aria-hidden="true"><i style="width:' + confPct + '%"></i></span>' +
          "Grading conf " + fmt2(cr.confidence) + " · OCR min " + fmt2(ocrMin) + "</span>" +
          flagHtml +
        "</div>" +
      "</article>"
    );
  }

  function ledgerSummary(c, view, done) {
    const r = view.review;
    if (!done) {
      return {
        total: view.totalDraft,
        label: "Draft score · review running",
        sub: "Review Agent is checking " + c.criteria.length + " criteria, the evidence and the arithmetic.",
      };
    }
    if (r.status === "confirmed") {
      return {
        total: view.totalFinal,
        label: "Final score · confirmed",
        sub: "All " + c.criteria.length + " criteria grounded in quoted spans.",
      };
    }
    if (r.status === "revised_and_confirmed") {
      return {
        total: view.totalFinal,
        label: "Final score · revised & verified",
        sub: "Draft " + view.totalDraft + " → " + view.totalFinal + " after C1 was returned to Grading.",
      };
    }
    if (r.status === "escalated_pending_human") {
      return {
        total: view.totalFinal,
        label: "Provisional score · human review",
        sub: "Range " + view.totalFinal + "–" + c.totalMax + " · +1 pending on C5 (OCR 0.58).",
      };
    }
    if (r.status === "resolved_by_human" && view.humanOption) {
      return {
        total: view.totalFinal,
        label: view.humanOption.ledgerLabel,
        sub: view.humanOption.ledgerSub,
      };
    }
    return { total: view.totalFinal, label: "Final score", sub: "" };
  }

  function renderLedger(c, view) {
    const body = $("#ledger-body");
    const pill = $("#ledger-pill");
    if (!body) return;
    const phase = state.phase;
    const done = phase === "done";

    if (phase === "ready") {
      if (pill) {
        pill.textContent = "Rubric · pending";
        pill.className = "pill pill-soft";
      }
      body.innerHTML =
        '<div class="ledger-wait"><i aria-hidden="true"></i> Rubric loaded · run the network to grade</div>' +
        c.criteria.map((cr) => pendingCardHTML(cr)).join("");
      return;
    }

    if (phase === "ocr" || phase === "grading") {
      if (pill) {
        pill.textContent = "Awaiting draft";
        pill.className = "pill pill-soft";
      }
      const waitText = phase === "ocr" ? "OCR Agent is extracting regions…" : "Grading Agent is matching criteria to quotes…";
      body.innerHTML =
        '<div class="ledger-skeleton" aria-hidden="true">' +
          '<div class="sk-summary"></div>' +
          '<div class="sk-card"><div class="sk-line w40"></div><div class="sk-line w90"></div><div class="sk-line w70"></div><div class="sk-line w90"></div></div>' +
          '<div class="sk-card"><div class="sk-line w40"></div><div class="sk-line w90"></div><div class="sk-line w70"></div></div>' +
          '<div class="sk-card"><div class="sk-line w40"></div><div class="sk-line w90"></div><div class="sk-line w70"></div></div>' +
        "</div>" +
        '<div class="ledger-wait"><i aria-hidden="true"></i> ' + waitText + "</div>";
      return;
    }

    // review (draft) or done (final)
    const doneFlag = done;
    const cards = criteriaForDisplay(c, view, doneFlag);
    const summary = ledgerSummary(c, view, doneFlag);

    if (pill) {
      pill.textContent = done ? view.review.badge : "Draft · reviewing";
      pill.className =
        "pill " +
        (done
          ? view.review.tone === "green"
            ? "pill-green"
            : view.review.tone === "amber"
            ? "pill-amber"
            : "pill-red"
          : "pill-amber");
    }

    const segs = cards.map((cr) => {
      const pct = Math.round((cr.displayPoints / cr.max) * 100);
      const color =
        cr.displayPoints === cr.max ? "#7FD1B0" : cr.displayPoints === 0 ? "rgba(255,255,255,0.24)" : "#E8B759";
      const isHeld = done && cr.flag && cr.flag.type === "held";
      return (
        '<span class="ss-seg' + (isHeld ? " is-held" : "") + '" style="flex-grow:' + cr.max + ';--fill:' + pct + "%;--fill-color:" + color + '">' +
          "<i></i></span>"
      );
    }).join("");

    body.innerHTML =
      '<div class="score-summary">' +
        '<div class="ss-total">' + summary.total + "<span>/ " + c.totalMax + "</span></div>" +
        '<div class="ss-info"><div class="ss-label">' + esc(summary.label) + '</div><div class="ss-sub">' + esc(summary.sub) + "</div></div>" +
        '<div class="ss-bar" aria-hidden="true">' + segs + "</div>" +
      "</div>" +
      cards.map((cr) => critCardHTML(c, cr, doneFlag, view)).join("");
  }

  /* ---------------------------------------------------------------------
     Render: decision
     --------------------------------------------------------------------- */
  function checkIcon(status) {
    if (status === "pass") return "✓";
    if (status === "revise") return "↻";
    if (status === "escalate") return "!";
    if (status === "note") return "i";
    return "×";
  }

  function renderDecision(c, view) {
    const body = $("#decision-body");
    const pill = $("#decision-pill");
    if (!body) return;
    const phase = state.phase;
    const done = phase === "done";

    if (phase === "ready") {
      if (pill) {
        pill.textContent = "Standing by";
        pill.className = "pill pill-soft";
      }
      body.innerHTML =
        '<div class="decision-empty">' +
          '<span class="de-mark" aria-hidden="true">03</span>' +
          "<b>Review Agent is standing by.</b>" +
          "<p>Run the pipeline to see the audit checks and the final decision.</p>" +
        "</div>";
      return;
    }

    if (phase === "ocr" || phase === "grading" || phase === "review") {
      if (pill) {
        pill.textContent = phase === "review" ? "Auditing" : "Waiting";
        pill.className = "pill pill-amber";
      }
      let title, copy, steps = "";
      if (phase === "ocr") {
        title = "Waiting for the draft.";
        copy = "Review begins once Grading has proposed a mark for every criterion.";
      } else if (phase === "grading") {
        title = "Draft in progress.";
        copy = "Review will check coverage, grounding, consistency, arithmetic and OCR reliability.";
      } else {
        title = "Review Agent is auditing the draft…";
        copy = "Checking every criterion against its quoted span.";
        steps =
          '<ul class="wait-steps" aria-hidden="true">' +
            "<li><i></i>Rubric coverage</li>" +
            "<li><i></i>Evidence grounding</li>" +
            "<li><i></i>Consistency &amp; arithmetic</li>" +
            "<li><i></i>OCR reliability gate</li>" +
            "<li><i></i>Revision or escalation</li>" +
          "</ul>";
      }
      body.innerHTML =
        '<div class="decision-wait">' +
          '<span class="wait-orb" aria-hidden="true"></span>' +
          "<b>" + title + "</b>" +
          "<p>" + copy + "</p>" +
          steps +
        "</div>";
      return;
    }

    // done
    const r = view.review;
    const hr = c.review.humanReview;
    if (pill) {
      pill.textContent = r.badge;
      pill.className =
        "pill " + (r.tone === "green" ? "pill-green" : r.tone === "amber" ? "pill-amber" : "pill-red");
    }

    let humanHtml = "";
    if (hr && !view.human.resolved) {
      humanHtml =
        '<div class="human-gate" role="group" aria-label="Human review decision">' +
          '<p class="hg-label">Human gate · step 04 · simulated</p>' +
          "<h4>" + esc(hr.prompt) + "</h4>" +
          "<p>" + esc(hr.detail) + "</p>" +
          '<div class="hg-options">' +
            hr.options.map((opt) =>
              '<button type="button" class="hg-btn" data-human-option="' + esc(opt.id) + '">' +
                "<span><b>" + esc(opt.label) + "</b><small>" + esc(opt.detail) + "</small></span>" +
                "<span>" + esc(opt.shortPill) + "</span>" +
              "</button>"
            ).join("") +
          "</div>" +
        "</div>";
    } else if (hr && view.human.resolved && view.humanOption) {
      humanHtml =
        '<div class="human-gate is-resolved" role="status">' +
          '<p class="hg-label">Human decision recorded · simulated</p>' +
          '<div class="human-decision">' +
            '<span class="hd-check" aria-hidden="true">✓</span>' +
            "<div><b>" + esc(view.humanOption.label) + "</b>" +
            "<small>" + esc(view.humanOption.delta) + ". Recorded in the audit export · press Reset to undo.</small></div>" +
          "</div>" +
        "</div>";
    }

    const passed = r.checks.filter((ch) => ch.status === "pass").length;
    const checksHtml =
      '<div class="checks-block">' +
        '<div class="checks-head"><span>Audit checks</span><span>' + r.checks.length + " checks · " + passed + " passed</span></div>" +
        '<ul class="check-list">' +
          r.checks.map((ch) =>
            '<li class="check is-' + esc(ch.status) + '">' +
              '<span class="check-ico" aria-hidden="true">' + checkIcon(ch.status) + "</span>" +
              "<span><b>" + esc(ch.label) + ":</b> " + esc(ch.detail) + "</span>" +
            "</li>"
          ).join("") +
        "</ul>" +
      "</div>";

    const rangeHtml =
      r.status === "escalated_pending_human"
        ? '<span class="verdict-range">range ' + view.totalFinal + "–" + c.totalMax + "</span>"
        : "";

    body.innerHTML =
      '<div class="verdict-card" data-tone="' + esc(r.tone) + '">' +
        '<div class="verdict-top">' +
          '<span class="verdict-badge"><span aria-hidden="true">' + esc(r.icon) + "</span> " + esc(r.badge) + "</span>" +
          '<span class="verdict-case">' + esc(c.tabCode) + " · " + c.totalMax + " MARKS</span>" +
        "</div>" +
        '<div class="score-row">' +
          '<span class="score-big">' + view.totalFinal + "</span>" +
          '<span class="score-den">/ ' + c.totalMax + "</span>" + rangeHtml +
          '<span class="score-label">' + r.scoreLabel + "</span>" +
        "</div>" +
        '<p class="verdict-summary">' + esc(r.summary) + "</p>" +
        '<div class="verdict-delta">' + esc(r.delta) + "</div>" +
      "</div>" +
      checksHtml +
      humanHtml +
      '<div class="decision-actions">' +
        '<button type="button" class="btn btn-primary btn-download" id="download-audit">' + ICON_DOWNLOAD + " Download audit record (.json)</button>" +
        "<small>Rubric, quotes, checks, transcript and decision in one file. Generated in your browser.</small>" +
      "</div>";
  }

  /* ---------------------------------------------------------------------
     Render: transcript
     --------------------------------------------------------------------- */
  const TRACE_TABS = [
    { id: "ocr", label: "OCR output" },
    { id: "grading", label: "Grading" },
    { id: "review", label: "Review" },
    { id: "envelope", label: "Envelope" },
  ];

  function renderTranscript(c, view) {
    const phase = state.phase;
    const done = phase === "done";
    const avail = traceAvailable(c, view, phase);
    const tabsWrap = $("#trace-tabs");
    const codeEl = $("#trace-code");
    const subEl = $("#transcript-sub");
    if (!tabsWrap || !codeEl) return;

    if (!state.traceTab || !avail[state.traceTab]) {
      const firstAvail = TRACE_TABS.find((t) => avail[t.id]);
      state._resolvedTraceTab = firstAvail ? firstAvail.id : null;
    } else {
      state._resolvedTraceTab = state.traceTab;
    }
    const active = state._resolvedTraceTab;

    tabsWrap.innerHTML = TRACE_TABS.map((t) => {
      const enabled = Boolean(avail[t.id]);
      return (
        '<button type="button" class="trace-tab" role="tab" id="trace-tab-' + t.id + '" data-tab="' + t.id + '" aria-controls="trace-code" aria-selected="' + (active === t.id ? "true" : "false") + '"' + (enabled ? "" : " disabled") + ">" +
          esc(t.label) +
        "</button>"
      );
    }).join("");

    if (!active) {
      codeEl.innerHTML = '<span class="trace-placeholder">// Run the network to inspect agent messages.</span>';
      if (subEl) subEl.textContent = "Exact messages exchanged on the in-browser bus";
      return;
    }

    let data;
    let sub = "";
    if (active === "ocr") {
      data = ocrPayload(c);
      sub = "ocr-agent → grading-agent · extraction.completed";
    } else if (active === "grading") {
      data = gradePayload(c, view, done);
      sub = "grading-agent → review-agent · " + data.message;
    } else if (active === "review") {
      data = reviewPayload(c, view, false);
      sub = "review-agent → terminal verdict · " + data.message;
    } else {
      data = envelopePayload(c, view, phase);
      sub = "All messages exchanged on the in-browser bus";
    }
    codeEl.innerHTML = highlightJson(JSON.stringify(data, null, 2));
    if (subEl) subEl.textContent = sub;
  }

  /* ---------------------------------------------------------------------
     Render: run bar + orchestration
     --------------------------------------------------------------------- */
  function updateRunBar(c, view) {
    const phase = state.phase;
    const btn = $("#run-btn");
    const status = $("#run-status");
    const statusText = $("#run-status-text");
    if (!btn || !status || !statusText) return;

    if (phase === "ready") {
      btn.disabled = false;
      btn.textContent = "Run grading network";
      status.dataset.phase = "ready";
      statusText.textContent = "Ready · run the network";
    } else if (phase === "ocr") {
      btn.disabled = true;
      btn.textContent = "Running network…";
      status.dataset.phase = "running";
      statusText.textContent = "Step 1 of 3 · OCR Agent";
    } else if (phase === "grading") {
      btn.disabled = true;
      btn.textContent = "Running network…";
      status.dataset.phase = "running";
      statusText.textContent = "Step 2 of 3 · Grading Agent";
    } else if (phase === "review") {
      btn.disabled = true;
      btn.textContent = "Running network…";
      status.dataset.phase = "running";
      statusText.textContent = "Step 3 of 3 · Review Agent";
    } else {
      btn.disabled = false;
      btn.textContent = "Replay pipeline";
      status.dataset.phase = "done";
      let tail = "confirmed";
      if (c.review.revision) tail = "revised to " + view.totalFinal + "/" + c.totalMax;
      else if (c.review.humanReview) {
        tail = view.human.resolved ? "human decision recorded · " + view.totalFinal + "/" + c.totalMax : "escalated · awaiting human";
      } else tail = "confirmed · " + view.totalFinal + "/" + c.totalMax;
      statusText.textContent = "Run complete · " + tail;
    }
  }

  function renderAll() {
    const c = CASES[state.caseId];
    const view = getView(c);
    renderScenarioTabs();
    renderPipeline(c, view);
    renderPaper(c, view);
    renderLedger(c, view);
    renderDecision(c, view);
    renderTranscript(c, view);
    updateRunBar(c, view);
  }

  // lightweight refresh used when selecting evidence (keeps transcript scroll/focus)
  function refreshEvidenceViews() {
    const c = CASES[state.caseId];
    const view = getView(c);
    renderPaper(c, view);
    renderLedger(c, view);
  }

  function setPhase(phase) {
    state.phase = phase;
    renderAll();
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  function runPipeline() {
    const c = CASES[state.caseId];
    if (IS_RUNNING(state.phase)) return;
    clearTimers();
    if (state.phase === "done") {
      delete state.humanDecisions[c.id];
    }
    state.selectedCriterion = null;
    state.selectedRegion = null;
    state.traceTab = "ocr";

    const reduced = prefersReducedMotion();
    const d1 = reduced ? 50 : 900;
    const d2 = reduced ? 50 : 950;
    const d3 = reduced ? 50 : 1000;

    setPhase("ocr");
    announce("Pipeline started. OCR Agent is reading the synthetic script.");

    state.timers.push(setTimeout(() => {
      state.traceTab = "ocr";
      setPhase("grading");
      announce("OCR complete. Grading Agent is matching rubric criteria to quoted evidence.");
    }, d1));

    state.timers.push(setTimeout(() => {
      state.traceTab = "grading";
      setPhase("review");
      announce("Draft grade ready. Review Agent is auditing the evidence and the arithmetic.");
    }, d1 + d2));

    state.timers.push(setTimeout(() => {
      state.traceTab = "review";
      setPhase("done");
      const v = getView(c);
      if (c.review.revision) {
        announce("Run complete. Review returned C1 for revision. Final score " + v.totalFinal + " out of " + c.totalMax + ".");
      } else if (c.review.humanReview && !v.human.resolved) {
        announce("Run complete. Review escalated this script for human review. Provisional score " + v.totalFinal + " out of " + c.totalMax + ".");
      } else {
        announce("Run complete. Score confirmed at " + v.totalFinal + " out of " + c.totalMax + ".");
      }
    }, d1 + d2 + d3));
  }

  function resetCurrent() {
    clearTimers();
    const c = CASES[state.caseId];
    delete state.humanDecisions[c.id];
    state.phase = "ready";
    state.selectedCriterion = null;
    state.selectedRegion = null;
    state.traceTab = "ocr";
    renderAll();
    announce("Reset. " + c.name + "'s synthetic script is ready to run.");
  }

  function selectCase(id) {
    if (!CASES[id] || id === state.caseId) return;
    clearTimers();
    state.caseId = id;
    delete state.humanDecisions[id];
    state.phase = "ready";
    state.selectedCriterion = null;
    state.selectedRegion = null;
    state.traceTab = "ocr";
    renderAll();
    announce("Loaded " + CASES[id].tabCode + ", " + CASES[id].name + ". Synthetic script ready. Select Run grading network.");
  }

  function scrollToDemoAndRun() {
    const demo = $("#demo");
    if (demo && typeof demo.scrollIntoView === "function") {
      demo.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
    }
    clearTimers();
    state.timers.push(setTimeout(() => {
      if (state.phase === "ready" || state.phase === "done") {
        runPipeline();
        const btn = $("#run-btn");
        if (btn) btn.focus({ preventScroll: true });
      }
    }, prefersReducedMotion() ? 60 : 520));
  }

  function toggleCriterion(id, refocusSelector) {
    if (!(state.phase === "review" || state.phase === "done")) return;
    state.selectedCriterion = state.selectedCriterion === id ? null : id;
    state.selectedRegion = null;
    refreshEvidenceViews();
    if (refocusSelector) {
      const el = document.querySelector(refocusSelector);
      if (el) el.focus({ preventScroll: true });
    }
  }

  function toggleRegion(id, refocusSelector) {
    if (!(state.phase === "review" || state.phase === "done")) return;
    state.selectedRegion = state.selectedRegion === id ? null : id;
    state.selectedCriterion = null;
    refreshEvidenceViews();
    if (refocusSelector) {
      const el = document.querySelector(refocusSelector);
      if (el) el.focus({ preventScroll: true });
    }
  }

  function resolveHuman(optionId) {
    const c = CASES[state.caseId];
    const hr = c.review.humanReview;
    if (!hr || state.phase !== "done") return;
    const opt = hr.options.find((o) => o.id === optionId);
    if (!opt) return;
    state.humanDecisions[c.id] = optionId;
    renderAll();
    announce("Simulated human decision recorded: " + opt.label + ". Final score " + opt.total + " out of " + c.totalMax + ".");
  }

  function buildAuditRecord() {
    const c = CASES[state.caseId];
    const view = getView(c);
    const m = state.manifest || FALLBACK_MANIFEST;
    const envelope = envelopePayload(c, view, "done");
    return {
      recordType: "evidence-grading-audit",
      recordVersion: "1.0.0",
      generatedBy: "pigaijuyou browser runtime (static, client-side)",
      synthetic: true,
      disclosure:
        "All names, scripts, rubric matches, confidences, scores and benchmark figures are synthetic. Nothing was uploaded.",
      network: {
        id: m.id || "urn:agent-network:pigaijuyou:evidence-grading:v0.1.0",
        slug: m.slug || "pigaijuyou-evidence-grading",
        version: m.version || "0.1.0",
        specVersion: m.specVersion || "1.0.0",
        manifest: "./agent-network.json",
      },
      case: {
        caseId: c.id,
        tabCode: c.tabCode,
        student: c.name + " (synthetic persona)",
        subjectLine: c.topic,
        scriptId: c.scriptId,
        synthetic: true,
        scaleMax: c.totalMax,
      },
      rubric: {
        questions: c.questions,
        criteria: c.criteria.map((cr) => ({
          criterionId: cr.id,
          questionId: cr.q,
          title: cr.title,
          maxPoints: cr.max,
          rubric: cr.rubric,
        })),
      },
      extraction: ocrPayload(c),
      result: {
        status: view.review.status,
        badge: view.review.badge,
        draftTotal: view.totalDraft,
        finalTotal: view.totalFinal,
        scaleMax: c.totalMax,
        syntheticReferenceScore: c.referenceScore,
        humanReviewRequired: view.review.status === "escalated_pending_human",
        humanDecisionRecorded: view.human.resolved,
        summary: view.review.summary,
      },
      criteria: view.criteria.map((cr) => ({
        criterionId: cr.id,
        questionId: cr.q,
        title: cr.title,
        maxPoints: cr.max,
        draftPoints: cr.draft,
        finalPoints: cr.finalPoints,
        evidence: cr.evidence.map((ev) => ({
          regionId: ev.regionId,
          quote: ev.quote,
          role: ev.role,
          note: ev.note,
        })),
        rationale: cr.rationale,
        confidence: cr.confidence,
        flag: cr.flag,
      })),
      review: {
        checks: view.review.checks,
        summary: view.review.summary,
        revision: c.review.revision,
        humanReview: c.review.humanReview
          ? {
              required: c.review.humanReview.required !== false,
              prompt: c.review.humanReview.prompt,
              options: c.review.humanReview.options.map((o) => ({
                id: o.id,
                label: o.label,
                detail: o.detail,
              })),
            }
          : null,
        humanDecision: view.human.resolved ? humanDecisionPayload(c, view) : null,
      },
      transcript: envelope,
      evaluationDisclosure: m.evaluation
        ? {
            label: m.evaluation.label || "MAE 2.10 — synthetic validation only",
            mae: m.evaluation.mae,
            samples: m.evaluation.samples,
            synthetic: true,
            caveat: m.evaluation.caveat || "Synthetic validation set only; not a real-world accuracy claim.",
          }
        : null,
    };
  }

  function downloadAudit() {
    if (state.phase !== "done") return;
    const c = CASES[state.caseId];
    const record = buildAuditRecord();
    const blob = new Blob([JSON.stringify(record, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "pigaijuyou-audit-" + c.scriptId.toLowerCase() + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    announce("Audit record downloaded for " + c.name + "'s synthetic script.");
  }

  /* ---------------------------------------------------------------------
     Manifest loading + rendering
     --------------------------------------------------------------------- */
  function validateManifest(m) {
    if (!m || typeof m !== "object") throw new Error("Manifest is not an object");
    if (!m.specVersion) throw new Error("Missing specVersion");
    if (!Array.isArray(m.agents) || m.agents.length !== 3) throw new Error("Manifest must describe 3 agents");
    const ids = m.agents.map((a) => a.id).sort().join(",");
    if (ids !== "grading-agent,ocr-agent,review-agent") throw new Error("Unexpected agent IDs: " + ids);
    if (!m.evaluation || m.evaluation.synthetic !== true) throw new Error("Synthetic evaluation disclosure missing");
    if (Math.abs(Number(m.evaluation.mae) - 2.1) > 1e-9) throw new Error("Unexpected MAE value");
    if (!Array.isArray(m.connections) || m.connections.length < 2) throw new Error("Connections missing");
    return true;
  }

  async function loadManifest() {
    try {
      const res = await fetch("./agent-network.json", { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const raw = await res.text();
      const parsed = JSON.parse(raw);
      validateManifest(parsed);
      state.manifest = parsed;
      state.manifestRaw = raw;
      state.manifestError = null;
    } catch (err) {
      state.manifest = FALLBACK_MANIFEST;
      state.manifestRaw = JSON.stringify(FALLBACK_MANIFEST, null, 2);
      state.manifestError = (err && err.message) || "fetch failed";
      console.warn("[批改有据] Could not load agent-network.json; using offline fallback.", err);
    }
    renderManifest();
    renderAll();
  }

  function renderManifest() {
    const code = $("#manifest-code");
    const meta = $("#manifest-meta");
    if (!code) return;
    code.innerHTML = highlightJson(state.manifestRaw || "{}");
    if (meta) {
      if (state.manifestError) {
        meta.textContent = "offline fallback · serve over HTTP to load the manifest";
      } else {
        const kb = (new Blob([state.manifestRaw]).size / 1024).toFixed(1);
        meta.textContent = kb + " KB · spec " + state.manifest.specVersion + " · valid JSON";
      }
    }
  }

  function copyManifest(btn) {
    const text = state.manifestRaw || "";
    const done = () => {
      const original = "Copy";
      btn.textContent = "Copied";
      setTimeout(() => { btn.textContent = original; }, 1600);
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, done) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); done(); } catch (err) { /* ignore */ }
    ta.remove();
  }

  /* ---------------------------------------------------------------------
     Events
     --------------------------------------------------------------------- */
  function bindEvents() {
    const tabs = $("#scenario-tabs");
    if (tabs) {
      tabs.addEventListener("click", (e) => {
        const btn = e.target.closest(".case-tab");
        if (btn) selectCase(btn.dataset.case);
      });
    }

    const runBtn = $("#run-btn");
    if (runBtn) runBtn.addEventListener("click", runPipeline);
    const resetBtn = $("#reset-btn");
    if (resetBtn) resetBtn.addEventListener("click", resetCurrent);

    const pipeline = $("#pipeline-track");
    if (pipeline) {
      pipeline.addEventListener("click", (e) => {
        const node = e.target.closest(".agent-node");
        if (!node) return;
        const id = node.dataset.agent;
        const meta = AGENT_META[id];
        if (!meta) return;
        const c = CASES[state.caseId];
        const view = getView(c);
        const avail = traceAvailable(c, view, state.phase);
        if (!avail[meta.tab]) return;
        setTraceTab(meta.tab);
      });
    }

    const paper = $("#paper-sheet");
    if (paper) {
      paper.addEventListener("click", (e) => {
        const mark = e.target.closest(".ev-mark");
        if (mark) {
          toggleCriterion(mark.dataset.criterion);
          return;
        }
        const region = e.target.closest(".region");
        if (region) toggleRegion(region.dataset.region);
      });
      paper.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        const mark = e.target.closest(".ev-mark");
        if (mark) {
          e.preventDefault();
          toggleCriterion(mark.dataset.criterion, '.ev-mark[data-criterion="' + mark.dataset.criterion + '"]');
          return;
        }
        const region = e.target.closest(".region");
        if (region) {
          e.preventDefault();
          toggleRegion(region.dataset.region, '.region[data-region="' + region.dataset.region + '"]');
        }
      });
    }

    const ledger = $("#ledger-body");
    if (ledger) {
      ledger.addEventListener("click", (e) => {
        const card = e.target.closest('.criterion[tabindex="0"]');
        if (card) toggleCriterion(card.dataset.criterion);
      });
      ledger.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        const card = e.target.closest('.criterion[tabindex="0"]');
        if (!card) return;
        e.preventDefault();
        toggleCriterion(card.dataset.criterion, '.criterion[data-criterion="' + card.dataset.criterion + '"]');
      });
    }

    const decision = $("#decision-body");
    if (decision) {
      decision.addEventListener("click", (e) => {
        const humanBtn = e.target.closest("[data-human-option]");
        if (humanBtn) {
          resolveHuman(humanBtn.dataset.humanOption);
          return;
        }
        const dl = e.target.closest("#download-audit");
        if (dl) downloadAudit();
      });
    }

    const traceTabs = $("#trace-tabs");
    if (traceTabs) {
      traceTabs.addEventListener("click", (e) => {
        const tab = e.target.closest(".trace-tab");
        if (!tab || tab.disabled) return;
        setTraceTab(tab.dataset.tab, true);
      });
      traceTabs.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        const enabled = $$(".trace-tab:not(:disabled)", traceTabs);
        if (!enabled.length) return;
        const idx = enabled.indexOf(document.activeElement);
        if (idx < 0) return;
        e.preventDefault();
        const next = enabled[(idx + (e.key === "ArrowRight" ? 1 : -1) + enabled.length) % enabled.length];
        next.focus();
        setTraceTab(next.dataset.tab, true);
      });
    }

    $$("[data-run-demo]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        scrollToDemoAndRun();
      });
    });

    const copyBtn = $("#copy-manifest");
    if (copyBtn) copyBtn.addEventListener("click", () => copyManifest(copyBtn));
  }

  function setTraceTab(tab, fromTab) {
    const c = CASES[state.caseId];
    const view = getView(c);
    const avail = traceAvailable(c, view, state.phase);
    if (!avail[tab]) return;
    const prevFocus = document.activeElement;
    const wasAgent = prevFocus && prevFocus.classList && prevFocus.classList.contains("agent-node") ? prevFocus.dataset.agent : null;
    state.traceTab = tab;
    renderPipeline(c, view);
    renderTranscript(c, view);
    if (fromTab) {
      const el = document.querySelector('.trace-tab[data-tab="' + tab + '"]');
      if (el) el.focus({ preventScroll: true });
    } else if (wasAgent) {
      const el = document.querySelector('.agent-node[data-agent="' + wasAgent + '"]');
      if (el) el.focus({ preventScroll: true });
    }
  }

  /* ---------------------------------------------------------------------
     Init
     --------------------------------------------------------------------- */
  function init() {
    bindEvents();
    // The default case starts in its fully rendered state so the page is
    // immediately legible; switching cases or pressing Reset starts from ready.
    state.phase = "done";
    state.traceTab = "review";
    renderAll();
    loadManifest();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
