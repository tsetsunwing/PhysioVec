import { DRUG_MAP } from '../data/drugs';
import { CausalEdge, DrugDefinition, InferenceOutput } from '../types/pharma';
import { resolveNodeDefinition } from './inference';
import { assignFiveColumnIndex } from './layout';

export type NodeVisibilityReason =
  | 'visible'
  | 'manual-hidden'
  | 'upstream-hidden'
  | 'outside-branch';

export interface PathwayVisibilityOptions {
  /** Unfiltered complete inference output for the current drugs & scenario. Never mutated. */
  fullInference: InferenceOutput;
  /** Manually hidden Col 4/5 node IDs (propagates rightward only; keeps Col 2-3 mechanisms). */
  hiddenNodeIds?: string[];
  /** Col 4/5 node IDs isolated via "僅顯示此分支" (UNION across selected branches; empty = show all). */
  isolatedBranchIds?: string[];
  /** Respect user toggle for feedback edges when computing visible edges & branches. */
  showFeedbackEdges?: boolean;
  drugsCatalog?: Record<string, DrugDefinition>;
}

export interface PathwayVisibilityResult {
  isFiltered: boolean;
  isIsolated: boolean;
  validHiddenIds: string[];
  validIsolatedIds: string[];
  nodeStatusMap: Record<string, NodeVisibilityReason>;
  /** For each 'upstream-hidden' (or 'manual-hidden') node, the manually hidden ancestor ID(s) in hiddenNodeIds blocking it. */
  hiddenBlockersMap: Record<string, string[]>;
  visibleNodeIds: string[];
  visibleEdgeIds: string[];
  hiddenNodeCount: number;
  hiddenEdgeCount: number;
  /** True if any visible node or edge is unverified or insufficient. */
  hasUnverifiedInView: boolean;
  /** True if the full unfiltered inference contains any unverified/insufficient links. */
  hasUnverifiedOverall: boolean;
}

/**
 * Pure display-only pathway visibility projector.
 *
 * Two complementary operations (never mutates underlying inference, sources, or warnings):
 * 1. Branch Isolation ("僅顯示此分支", UNION over isolatedBranchIds):
 *    Extracts only the modelled upstream paths (plus downstream endpoints for physiology selections)
 *    for the selected branch(es), collapsing unrelated drugs, targets, multi-tissue rows, and feedback loops.
 * 2. Manual Node Hide (hiddenNodeIds, rightward-only propagation):
 *    Hides the chosen Col 4/5 node(s) and ONLY auto-hides Col 4/5 downstream nodes whose EVERY active
 *    incoming parent inside the current branch has been hidden. Keeps Col 2–3 drug mechanisms intact
 *    and retains multi-parent Col 5 endpoints whenever at least one unhidden path reaches them.
 *    Always honors user choice, even for case-required nodes.
 */
export function computeVisibleSubgraph(
  options: PathwayVisibilityOptions,
): PathwayVisibilityResult {
  const {
    fullInference,
    hiddenNodeIds = [],
    isolatedBranchIds = [],
    showFeedbackEdges = true,
    drugsCatalog = DRUG_MAP,
  } = options;

  const activeNodeSet = new Set(fullInference.activeNodeIds);

  // Deduplicate active Col 4/5 node selections
  const validHiddenIds: string[] = [];
  const seenHidden = new Set<string>();
  for (const id of hiddenNodeIds) {
    if (seenHidden.has(id) || !activeNodeSet.has(id)) continue;
    const def = resolveNodeDefinition(id, drugsCatalog);
    if (def && (def.kind === 'physiology' || def.kind === 'endpoint')) {
      seenHidden.add(id);
      validHiddenIds.push(id);
    }
  }

  const validIsolatedIds: string[] = [];
  const seenIsolated = new Set<string>();
  for (const id of isolatedBranchIds) {
    if (seenIsolated.has(id) || !activeNodeSet.has(id)) continue;
    const def = resolveNodeDefinition(id, drugsCatalog);
    if (def && (def.kind === 'physiology' || def.kind === 'endpoint')) {
      seenIsolated.add(id);
      validIsolatedIds.push(id);
    }
  }

  // Respect feedback visibility toggle across displayable edges
  const baseActiveEdgeIds = fullInference.activeEdgeIds.filter((eid) => {
    const er = fullInference.edgeResults[eid];
    if (!er || !er.active) return false;
    if (!showFeedbackEdges && er.edge.isFeedback) return false;
    return activeNodeSet.has(er.edge.from) && activeNodeSet.has(er.edge.to);
  });

  const activeEdgesList: CausalEdge[] = baseActiveEdgeIds.map(
    (eid) => fullInference.edgeResults[eid].edge,
  );

  // Adjacency over active displayable edges
  const incomingEdges = new Map<string, CausalEdge[]>();
  const outgoingEdges = new Map<string, CausalEdge[]>();
  for (const edge of activeEdgesList) {
    const inList = incomingEdges.get(edge.to) ?? [];
    inList.push(edge);
    incomingEdges.set(edge.to, inList);

    const outList = outgoingEdges.get(edge.from) ?? [];
    outList.push(edge);
    outgoingEdges.set(edge.from, outList);
  }

  // === Stage 1: Optional Branch Isolation ("僅顯示此分支", clean bidirectional pruning) ===
  const isIsolated = validIsolatedIds.length > 0;
  let branchKeptNodes: Set<string>;

  if (!isIsolated) {
    branchKeptNodes = new Set(fullInference.activeNodeIds);
  } else {
    branchKeptNodes = new Set<string>();

    for (const branchId of validIsolatedIds) {
      const def = resolveNodeDefinition(branchId, drugsCatalog);
      if (!def) continue;

      branchKeptNodes.add(branchId);

      // Upstream traversal (all modelled causes leading into this branch, incl. feedback when enabled)
      const upVisited = new Set<string>();
      const upQueue: string[] = [branchId];
      while (upQueue.length > 0) {
        const curr = upQueue.shift()!;
        if (upVisited.has(curr)) continue;
        upVisited.add(curr);
        branchKeptNodes.add(curr);
        for (const e of incomingEdges.get(curr) ?? []) {
          if (!upVisited.has(e.from)) {
            upQueue.push(e.from);
          }
        }
      }

      // Downstream traversal to active clinical endpoints when isolating a Col 4 physiology node
      if (def.kind === 'physiology') {
        const fwdReach = new Set<string>();
        const fwdRevAdj = new Map<string, string[]>();
        const fwdQueue: string[] = [branchId];
        while (fwdQueue.length > 0) {
          const curr = fwdQueue.shift()!;
          if (fwdReach.has(curr)) continue;
          fwdReach.add(curr);
          for (const e of outgoingEdges.get(curr) ?? []) {
            if (!fwdReach.has(e.to)) {
              fwdQueue.push(e.to);
            }
            const rev = fwdRevAdj.get(e.to) ?? [];
            rev.push(curr);
            fwdRevAdj.set(e.to, rev);
          }
        }

        const reachedEndpoints: string[] = [];
        fwdReach.forEach((nid) => {
          if (nid === branchId) return;
          const nDef = resolveNodeDefinition(nid, drugsCatalog);
          if (nDef?.kind === 'endpoint') {
            reachedEndpoints.push(nid);
          }
        });

        const backVisited = new Set<string>();
        const backQueue = [...reachedEndpoints];
        while (backQueue.length > 0) {
          const curr = backQueue.shift()!;
          if (backVisited.has(curr) || !fwdReach.has(curr)) continue;
          backVisited.add(curr);
          branchKeptNodes.add(curr);
          for (const prev of fwdRevAdj.get(curr) ?? []) {
            if (!backVisited.has(prev) && fwdReach.has(prev)) {
              backQueue.push(prev);
            }
          }
        }
      }
    }

    // Retain recorded co-reacting substrate nodes when both enzyme and product stay in the isolated subgraph
    const isolatedEnzymeProducts = new Set<string>();
    for (const edge of activeEdgesList) {
      if (
        edge.reactionRole === 'enzyme' &&
        branchKeptNodes.has(edge.from) &&
        branchKeptNodes.has(edge.to)
      ) {
        isolatedEnzymeProducts.add(edge.to);
      }
    }
    for (const edge of activeEdgesList) {
      if (
        edge.reactionRole === 'substrate' &&
        isolatedEnzymeProducts.has(edge.to) &&
        activeNodeSet.has(edge.from)
      ) {
        branchKeptNodes.add(edge.from);
      }
    }

    // Keep direct drug inputs for any retained target
    for (const edge of activeEdgesList) {
      const srcDef = resolveNodeDefinition(edge.from, drugsCatalog);
      if (srcDef?.nodeClass === 'drug' && branchKeptNodes.has(edge.to)) {
        branchKeptNodes.add(edge.from);
      }
    }
  }

  // === Stage 2: Manual Hide with Rightward-Only Downstream Propagation ===
  const nodeStatusMap: Record<string, NodeVisibilityReason> = {};
  const hiddenBlockersMap: Record<string, string[]> = {};

  for (const nid of fullInference.activeNodeIds) {
    if (!branchKeptNodes.has(nid)) {
      nodeStatusMap[nid] = 'outside-branch';
    }
  }

  const survivingNodes = new Set<string>(branchKeptNodes);

  for (const hid of validHiddenIds) {
    if (survivingNodes.has(hid)) {
      survivingNodes.delete(hid);
      nodeStatusMap[hid] = 'manual-hidden';
      hiddenBlockersMap[hid] = [hid];
    }
  }

  // Forward (non-feedback) incoming edges restricted to branchKeptNodes
  const branchForwardIncoming = new Map<string, CausalEdge[]>();
  for (const edge of activeEdgesList) {
    if (edge.isFeedback) continue;
    if (!branchKeptNodes.has(edge.from) || !branchKeptNodes.has(edge.to)) continue;
    const list = branchForwardIncoming.get(edge.to) ?? [];
    list.push(edge);
    branchForwardIncoming.set(edge.to, list);
  }

  // Propagate ONLY across Column 4 (layer 3) and Column 5 (layer 4) nodes when all upstream parents in branch are hidden
  let changed = true;
  while (changed) {
    changed = false;
    for (const nid of Array.from(survivingNodes)) {
      const def = resolveNodeDefinition(nid, drugsCatalog);
      if (!def) continue;
      if (assignFiveColumnIndex(def) < 3) {
        // Strictly preserve Columns 1–3 (Drugs, Targets, Mediators & Receptors)
        continue;
      }

      const parents = branchForwardIncoming.get(nid) ?? [];
      if (parents.length === 0) continue;

      const hasVisibleParent = parents.some((e) => survivingNodes.has(e.from));
      if (!hasVisibleParent) {
        survivingNodes.delete(nid);
        nodeStatusMap[nid] = 'upstream-hidden';

        const blockerSet = new Set<string>();
        for (const e of parents) {
          for (const b of hiddenBlockersMap[e.from] ?? []) {
            blockerSet.add(b);
          }
        }
        hiddenBlockersMap[nid] = Array.from(blockerSet);
        changed = true;
      }
    }
  }

  for (const nid of survivingNodes) {
    nodeStatusMap[nid] = 'visible';
  }

  const visibleNodeIds = fullInference.activeNodeIds.filter((id) => survivingNodes.has(id));
  const visibleEdgeIds = activeEdgesList
    .filter((e) => survivingNodes.has(e.from) && survivingNodes.has(e.to))
    .map((e) => e.id);

  let hasUnverifiedInView = false;
  for (const nid of visibleNodeIds) {
    if (fullInference.nodeResults[nid]?.hasUnverifiedEvidence) {
      hasUnverifiedInView = true;
      break;
    }
  }
  if (!hasUnverifiedInView) {
    for (const eid of visibleEdgeIds) {
      if (fullInference.edgeResults[eid]?.edge.reviewStatus !== 'verified') {
        hasUnverifiedInView = true;
        break;
      }
    }
  }

  const isFiltered = validHiddenIds.length > 0 || isIsolated;

  return {
    isFiltered,
    isIsolated,
    validHiddenIds,
    validIsolatedIds,
    nodeStatusMap,
    hiddenBlockersMap,
    visibleNodeIds,
    visibleEdgeIds,
    hiddenNodeCount: Math.max(0, fullInference.activeNodeIds.length - visibleNodeIds.length),
    hiddenEdgeCount: Math.max(0, baseActiveEdgeIds.length - visibleEdgeIds.length),
    hasUnverifiedInView,
    hasUnverifiedOverall: fullInference.hasUnverifiedLinks,
  };
}
