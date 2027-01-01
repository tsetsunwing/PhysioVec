# PhysioVec Library Build Spec (for Cursor)

Goal: expand physiology nodes, drugs and clinical endpoints to cover all catalogue drug classes, in batches.
Scope and batches: `src/data/drugClassGroups.ts` (batch 1 first). Work ONE group per PR/commit.

## Hard rules
1. Data only in `src/data/*.ts` (nodes, edges, drugs, sources). Do NOT change `src/engine/inference.ts` or add drug/node-specific logic anywhere. If the engine seems insufficient, stop and describe it in the PR; do not patch it.
2. Reuse existing nodes before creating new ones. Search `nodes.ts` for the physiological variable first (e.g. arterial pressure, heart rate, renal blood flow). No duplicates or near-duplicates.
3. Types must follow `src/types/pharma.ts`. Five columns: Drugs -> Targets -> Mediators & Receptors -> Physiology -> Clinical Endpoints.
4. Class-level first: define each class mechanism once (target -> physiology, direction). Drugs only add differences (selectivity, extra targets). Use `isClassRepresentative` where suitable.
5. Direct drug target != downstream/feedback effect. A drug only gets `actions` on what it binds/inhibits directly (e.g. amlodipine does not block beta-1).
6. Every loop must have its return edge `isFeedback: true`. Physiology edges never reference a drug.
7. Every edge needs `mechanismDetailZh` (Traditional Chinese, concise) and a valid `sourceId` in `sources.ts`. Add a source entry when introducing a new one. Only store facts/relationships; do not copy database or label text.
8. Be honest about uncertainty: if direction is unknown or context-dependent, use `direction: 'undetermined'` or a `condition`/`uncertaintyNoteZh`. Do not invent signs. Also do not leave clear relationships as `undetermined`.
9. `reviewStatus`: use `'unverified'` for anything not checked by a human. Never set `'verified'`.
10. Endpoints: state benefit vs harm (`isClinicalRisk`), use icons from existing `endpointIcons.ts` library approach (no hand-drawn SVG).

## Per class deliverables
- Targets, mediators, physiology nodes and edges.
- Endpoints: indications, efficacy markers, key adverse effects.
- 1-3 representative drugs from the catalogue (HA catalogue names).
- 2-3 known-result tests in `src/engine/engine.test.ts` style (e.g. "loop diuretic -> extracellular volume -", "beta-1 blocker -> heart rate -").
- Cross-allergy/warnings: skip for now.

## Gate before opening PR (must all pass)
```
npm exec -- tsx --test src/engine/engine.test.ts
npm exec -- tsx --test src/engine/library.test.ts
npm run lint
npm run build:pages
```
`library.test.ts` checks: unique ids, endpoints exist, sources resolve, no orphans, unflagged loops, mechanism text, no dead-end endpoints. Do not weaken or skip these tests.

## Workflow
- Branch `library/<group-id>`; never push to `main`.
- PR description: classes covered, new nodes (count/list), new edges, drugs added, any uncertain direction and why, anything the engine could not express.
- Reviewer (Notion AI) checks pharmacology and the diff; the user approves merge.
