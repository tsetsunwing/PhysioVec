import { DRUG_MAP } from '../data/drugs';
import { PHYSIOLOGY_EDGES } from '../data/edges';
import { CAUSAL_NODES, NODE_MAP } from '../data/nodes';
import {
  CausalEdge,
  CausalNode,
  CalculationMode,
  ConditionEvaluationStatus,
  ContextState,
  DerivedEdgeResult,
  DerivedNodeResult,
  DrugDefinition,
  EdgeDirection,
  InferenceOutput,
  InputContribution,
  DdiRecord,
  MetabolismPath,
  OrganSystem,
  QualitativeState,
} from '../types/pharma';
import { METABOLISM_PATHS } from '../data/metabolism';
import { DDI_RECORDS } from '../data/ddiRecords';
import { buildMetabolismResult, metabolismActionKeys } from './metabolism';

export interface InferenceOptions {
  drugIds: string[];
  context: ContextState;
  /** Primary mode removes feedback edges from calculation, not just the display. */
  calculationMode?: CalculationMode;
  drugsCatalog?: Record<string, DrugDefinition>;
  nodesCatalog?: CausalNode[];
  edgesCatalog?: CausalEdge[];
  requiredNodeIds?: string[];
  endpointFilter?: string | 'all';
  systemFilter?: OrganSystem | 'all';
  showFeedbackEdges?: boolean;
  /** Optional safety cap override for Phase 2 feedback iterations (defaults to Math.max(16, nodesCatalog.length)). */
  maxFeedbackIterations?: number;
  /** When false, perpetrator metabolism inhibition/induction is omitted; own pharmacodynamic actions stay. */
  includeMetabolismInteractions?: boolean;
  /** Internal guard so comparison runs do not recurse. */
  skipDdiComparison?: boolean;
  metabolismPaths?: MetabolismPath[];
  ddiRecords?: DdiRecord[];
}

export function createDrugNode(drug: DrugDefinition): CausalNode {
  return {
    id: `drug:${drug.id}`,
    name: drug.name,
    abbreviation: drug.abbreviation,
    nodeClass: 'drug',
    drugClass: drug.drugClass,
    site: 'Systemic',
    systems: drug.systems,
    sourceId: drug.sourceId,
    reviewStatus: drug.reviewStatus,
    kind: 'mechanism',
    descriptionZh: drug.descriptionZh,
  };
}

export function createDrugActionEdges(
  drug: DrugDefinition,
  nodesById: Record<string, CausalNode> = NODE_MAP,
): CausalEdge[] {
  return drug.actions.map((action, idx) => {
    const targetNode = nodesById[action.targetNodeId];
    return {
      id: `drug-edge:${drug.id}:${action.targetNodeId}:${idx}`,
      from: `drug:${drug.id}`,
      to: action.targetNodeId,
      direction: action.direction,
      verb: action.verb,
      isFeedback: false,
      tissue: targetNode?.site ?? 'Unknown',
      sourceId: action.sourceId,
      reviewStatus: action.reviewStatus,
      externalEvidence: action.externalEvidence,
      rawActionType: action.rawActionType,
      mechanismDetailZh: action.mechanismNoteZh,
      drugId: drug.id,
      drugAbbreviation: drug.abbreviation,
      condition: action.contextCondition,
      uncertaintyNoteZh: action.uncertaintyNoteZh,
    };
  });
}

export function transmitQualitative(
  sourceState: QualitativeState,
  direction: EdgeDirection,
  anyDeviationPromotes = false,
): QualitativeState {
  if (direction === 'undetermined' || sourceState === 'undetermined') {
    return 'undetermined';
  }
  if (sourceState === '0') {
    return '0';
  }
  if (anyDeviationPromotes) {
    return '+';
  }
  if (direction === 'promote') {
    return sourceState;
  }
  return sourceState === '+' ? '−' : '+';
}

function evaluateCondition(
  edge: CausalEdge,
  context: ContextState,
): { met: boolean; forceUndetermined: boolean; status: ConditionEvaluationStatus; noteZh?: string } {
  if (!edge.condition) {
    return { met: true, forceUndetermined: false, status: 'unconditional' };
  }
  const value = context[edge.condition.contextKey];
  if (value === 'unknown') {
    return {
      met: false,
      forceUndetermined: false,
      status: 'unknown',
      noteZh: edge.condition.noteZh,
    };
  }
  const met = edge.condition.allowedValues.includes(value);
  if (met) {
    return { met: true, forceUndetermined: false, status: 'met' };
  }
  return {
    met: false,
    forceUndetermined: false,
    status: 'unmet-inactive',
    noteZh: edge.condition.noteZh,
  };
}

/**
 * Checks whether a feedback signal entering `targetId` originates strictly
 * from `targetId`'s own feedforward downstream effects (self-induced reflex).
 */
function isSelfInducedFeedback(
  feedbackFromId: string,
  targetId: string,
  feedforwardAdj: Map<string, string[]>,
  directDrugTargetsByDrug: Map<string, Set<string>>,
  drugsTargetingTarget: Set<string>,
): boolean {
  const reverseAdj = new Map<string, string[]>();
  feedforwardAdj.forEach((tos, from) => {
    tos.forEach((to) => {
      const list = reverseAdj.get(to) ?? [];
      list.push(from);
      reverseAdj.set(to, list);
    });
  });

  // All targets hit by drugs that ALREADY directly hit `targetId`
  const ownDrugTargets = new Set<string>([targetId]);
  drugsTargetingTarget.forEach((dAbbr) => {
    const tSet = directDrugTargetsByDrug.get(dAbbr);
    tSet?.forEach((t) => ownDrugTargets.add(t));
  });

  const allDirectTargets = new Set<string>();
  directDrugTargetsByDrug.forEach((tSet) => {
    tSet.forEach((t) => allDirectTargets.add(t));
  });

  const visited = new Set<string>();
  const stack = [feedbackFromId];
  let sawOwnTarget = false;
  let sawExternalDrugTarget = false;

  while (stack.length > 0) {
    const curr = stack.pop()!;
    if (visited.has(curr)) continue;
    visited.add(curr);
    if (ownDrugTargets.has(curr)) {
      sawOwnTarget = true;
      continue;
    }
    if (allDirectTargets.has(curr)) {
      sawExternalDrugTarget = true;
    }
    const parents = reverseAdj.get(curr) ?? [];
    for (const p of parents) {
      if (!visited.has(p)) {
        stack.push(p);
      }
    }
  }

  return sawOwnTarget && !sawExternalDrugTarget;
}

function getContextNote(node: CausalNode, context: ContextState): string | undefined {
  if (!node.contextNotes) return undefined;
  const keys = Object.keys(node.contextNotes) as Array<keyof ContextState>;
  for (const key of keys) {
    const val = context[key];
    if (val === 'unknown') continue;
    const note = node.contextNotes[key]?.[val];
    if (note) return note;
  }
  return undefined;
}

function getBaselineAssumptionNote(node: CausalNode, context: ContextState): string | undefined {
  if (!node.contextNotes) return undefined;
  const keys = Object.keys(node.contextNotes) as Array<keyof ContextState>;
  for (const key of keys) {
    if (context[key] === 'unknown') {
      const note = node.contextNotes[key]?.unknown;
      if (note) return note;
    }
  }
  return undefined;
}

function resolveNodeState(
  node: CausalNode,
  contributions: InputContribution[],
  edgesById: Record<string, CausalEdge>,
  feedforwardAdj: Map<string, string[]>,
  directDrugTargetsByDrug: Map<string, Set<string>>,
  nodeStates: Record<string, QualitativeState>,
  feedforwardStates: Record<string, QualitativeState>,
  hasOscillation: boolean,
  isFeedbackPhase: boolean,
  insufficientTaintedNodes: Set<string>,
  unconvergedLimitReached = false,
  maxFeedbackIterUsed?: number,
): { state: QualitativeState; reasonZh: string; uncertaintyReasonsZh: string[] } {
  return resolveNodeStateCore(
    node,
    contributions,
    edgesById,
    feedforwardAdj,
    directDrugTargetsByDrug,
    nodeStates,
    feedforwardStates,
    hasOscillation,
    isFeedbackPhase,
    insufficientTaintedNodes,
    unconvergedLimitReached,
    maxFeedbackIterUsed,
  );
}

function resolveNodeStateCore(
  node: CausalNode,
  contributions: InputContribution[],
  edgesById: Record<string, CausalEdge>,
  feedforwardAdj: Map<string, string[]>,
  directDrugTargetsByDrug: Map<string, Set<string>>,
  nodeStates: Record<string, QualitativeState>,
  feedforwardStates: Record<string, QualitativeState>,
  hasOscillation: boolean,
  isFeedbackPhase: boolean,
  insufficientTaintedNodes: Set<string>,
  unconvergedLimitReached = false,
  maxFeedbackIterUsed?: number,
): { state: QualitativeState; reasonZh: string; uncertaintyReasonsZh: string[] } {
  const uncertaintyReasonsZh: string[] = [];

  if (hasOscillation) {
    const reason = 'Positive and negative oscillations occurred within feedback calculation iteration stop conditions (mixed response); stopped and marked as ?.';
    return { state: 'undetermined', reasonZh: reason, uncertaintyReasonsZh: [reason] };
  }

  if (unconvergedLimitReached) {
    const capText = maxFeedbackIterUsed ? ` (${maxFeedbackIterUsed} iterations)` : '';
    const reason = `Feedback calculation reached the maximum iteration cap${capText} without convergence; stopped and marked affected results as ?.`;
    return { state: 'undetermined', reasonZh: reason, uncertaintyReasonsZh: [reason] };
  }

  const active = contributions.filter(
    (c) =>
      !c.limitsMagnitude && (c.conditionMet || c.impliedEffect === 'undetermined'),
  );
  if (active.length === 0) {
    return {
      state: '0',
      reasonZh: 'No active drug combination input pathway reaches this node.',
      uncertaintyReasonsZh: [],
    };
  }

  if (node.conflictRule === 'activation-step' || node.conflictRule === 'clearance-step') {
    const enzymeInputs = active.filter((c) => edgesById[c.edgeId]?.reactionRole === 'enzyme');
    const substrateInputs = active.filter((c) => edgesById[c.edgeId]?.reactionRole === 'substrate');
    const enzymeEffects = enzymeInputs.map((c) => c.impliedEffect);
    const enzymeUndetermined = enzymeEffects.includes('undetermined');
    const enzymePos = enzymeEffects.includes('+');
    const enzymeNeg = enzymeEffects.includes('−');

    if (node.conflictRule === 'activation-step') {
      const substrateRaised = substrateInputs.some((c) => c.impliedEffect === '+');
      const substrateUndetermined = substrateInputs.some((c) => c.impliedEffect === 'undetermined');
      if (substrateUndetermined || (substrateRaised && enzymeUndetermined) || (enzymePos && enzymeNeg)) {
        const reason = 'Substrate or enzyme input for activation step could not be determined; stopped and marked with ?.';
        return { state: 'undetermined', reasonZh: reason, uncertaintyReasonsZh: [reason] };
      }
      if (!substrateRaised) {
        return {
          state: '0',
          reasonZh: 'Activation step unchanged when prodrug or substrate amount does not increase relative to baseline.',
          uncertaintyReasonsZh: [],
        };
      }
      return {
        state: '+',
        reasonZh:
          enzymeNeg
            ? 'Substrate level increases, and the activation step remains increased relative to the undosed baseline. Decreased enzyme activity is used only for interaction comparison; activation is not described as lower than baseline, and subsequent inhibition is not described as reversal.'
            : 'Substrate level increases and the enzymatic step can proceed, resulting in an activation step relative to baseline.',
        uncertaintyReasonsZh: [],
      };
    }

    if (enzymeUndetermined || (enzymePos && enzymeNeg)) {
      const reason = 'Enzyme or transporter input for clearance or transport steps cannot be determined; stop and mark with ?.';
      return { state: 'undetermined', reasonZh: reason, uncertaintyReasonsZh: [reason] };
    }
    if (enzymeNeg) {
      return {
        state: '−',
        reasonZh: 'Enzyme or transporter decreased relative to baseline, clearance or transport step decreased.',
        uncertaintyReasonsZh: [],
      };
    }
    if (enzymePos) {
      return {
        state: '+',
        reasonZh: 'Enzyme or transporter increased relative to baseline, clearance or transport step increased.',
        uncertaintyReasonsZh: [],
      };
    }
    return {
      state: '0',
      reasonZh: 'Enzyme or transporter unchanged relative to baseline, clearance or transport step maintains baseline. The substrate itself does not drive this step away from baseline.',
      uncertaintyReasonsZh: [],
    };
  }

  const nonZero = active.filter((c) => c.impliedEffect !== '0');
  if (nonZero.length === 0) {
    return {
      state: '0',
      reasonZh: 'All modeled input signals are currently 0 (no significant change).',
      uncertaintyReasonsZh: [],
    };
  }

  const explicitUndet = nonZero.filter((c) => c.impliedEffect === 'undetermined');
  const pos = nonZero.filter((c) => c.impliedEffect === '+');
  const neg = nonZero.filter((c) => c.impliedEffect === '−');

  // === Special rule 1: Enzyme-substrate pair handling (prevents feedback substrate falsely overriding enzyme block) ===
  const enzymeInputs = active.filter((c) => edgesById[c.edgeId]?.reactionRole === 'enzyme');
  const substrateInputs = active.filter((c) => edgesById[c.edgeId]?.reactionRole === 'substrate');
  if (enzymeInputs.length > 0 && substrateInputs.length > 0) {
    const enzymeNonZero = enzymeInputs.filter((c) => c.impliedEffect !== '0');
    const enzymeDown = enzymeNonZero.every((c) => c.impliedEffect === '−') && enzymeNonZero.length > 0;
    const substrateUp = substrateInputs.some((c) => c.impliedEffect === '+');
    if (enzymeDown && substrateUp && explicitUndet.length === 0) {
      return {
        state: '−',
        reasonZh:
          'In the same enzymatic reaction, decreased activity of a key enzyme (e.g., ACE) causes substrate (e.g., Ang I) accumulation due to released feedback, but does not imply increased product; deduced as − according to the enzyme rate-limiting qualitative rule.',
        uncertaintyReasonsZh: [],
      };
    }
  }

  // === Special rule 2: Primary BP / vascular_tone perturbation buffered (not reversed) by compensatory baroreflex ===
  if (isFeedbackPhase && node.conflictRule === 'baroreflex-bp') {
    const ffState = feedforwardStates[node.id];
    if (ffState === '−' || ffState === '+') {
      const nonMatching = nonZero.filter((c) => c.impliedEffect !== ffState);
      const allNonMatchingAreReflexDriven =
        nonMatching.length > 0 &&
        nonMatching.every(
          (c) =>
            feedforwardStates[c.fromNodeId] === '0' || feedforwardStates[c.fromNodeId] === undefined,
        );
      if (allNonMatchingAreReflexDriven) {
        return {
          state: ffState,
          reasonZh: `The primary path derives ${ffState}. Compensatory baroreflex feedback from ${nonMatching.map((c) => c.fromNodeLabel).join(', ')} buffers the change. The qualitative direction remains ${ffState}, and the magnitude may be partly offset.`,
          uncertaintyReasonsZh: [],
        };
      }
    }
  }

  // === Special rule 2b: Self-induced AT1 -| Renin short-loop buffering under reflex sympathetic drive ===
  if (isFeedbackPhase && node.id === 'renin' && feedforwardStates.renin === '0') {
    const beta1kUp = pos.filter((c) => c.fromNodeId === 'beta1_kidney');
    const at1FbDown = neg.filter((c) => c.edgeId === 'e-angii-renin-fb');
    if (
      beta1kUp.length > 0 &&
      pos.length === beta1kUp.length &&
      neg.length === at1FbDown.length &&
      at1FbDown.length > 0 &&
      explicitUndet.length === 0 &&
      feedforwardStates.at1 === '0'
    ) {
      return {
        state: '+',
        reasonZh:
          'Sympathics promote renal renin release via β1 (+); downstream AT1 buffers the increase via a short-loop negative feedback (AT1 ⊣ Renin), maintaining a qualitative direction of +.',
        uncertaintyReasonsZh: [],
      };
    }
  }

  // === Special rule 3: baroreflex-beta1 conflict ===
  if (node.conflictRule === 'baroreflex-beta1') {
    const directDrugNeg = neg.filter((c) => Boolean(c.drugAbbreviation));
    const directDrugPos = pos.filter((c) => Boolean(c.drugAbbreviation));
    const feedbackInputs = nonZero.filter((c) => !c.drugAbbreviation && c.isFeedback);

    const hasNegVsFeedback =
      directDrugNeg.length > 0 &&
      directDrugPos.length === 0 &&
      feedbackInputs.some((c) => c.impliedEffect === '+' || c.impliedEffect === 'undetermined');
    const hasPosVsFeedback =
      directDrugPos.length > 0 &&
      directDrugNeg.length === 0 &&
      feedbackInputs.some((c) => c.impliedEffect === '−' || c.impliedEffect === 'undetermined');

    if (hasNegVsFeedback || hasPosVsFeedback) {
      const directList = hasNegVsFeedback ? directDrugNeg : directDrugPos;
      const directDir = hasNegVsFeedback ? '−' : '+';
      const directLabels = directList.map((c) => c.drugAbbreviation ?? c.fromNodeLabel).join('、');
      const fbSummary = feedbackInputs
        .map((c) => `${c.fromNodeLabel} → ${c.impliedEffect === 'undetermined' ? '?' : c.impliedEffect}`)
        .join('、');
      const hasKnownOpposingFeedback = feedbackInputs.some(
        (c) => c.impliedEffect === (hasNegVsFeedback ? '+' : '−'),
      );
      const mainReason = hasKnownOpposingFeedback
        ? `Mixed response: direct drug action (${directLabels}) direction is ${directDir}, with concurrent feedback input (${fbSummary}); since directions conflict, combined state is marked as ?.`
        : `Direct drug action (${directLabels}) direction is ${directDir}, but feedback input (${fbSummary}) is undetermined, so the combined status is marked as ?; this does not indicate confirmed directional conflict.`;
      const extraReasons = explicitUndet
        .filter((c) => !feedbackInputs.some((fb) => fb.edgeId === c.edgeId) || Boolean(c.reasonZh))
        .map((c) => c.reasonZh || `Upstream ${c.fromNodeLabel} is a mixed response (?).`);
      const allReasons = Array.from(new Set([mainReason, ...extraReasons]));
      return {
        state: 'undetermined',
        reasonZh: allReasons.join(' '),
        uncertaintyReasonsZh: allReasons,
      };
    }
  }

  const undetReasons = explicitUndet.map(
    (c) => c.reasonZh || `Upstream ${c.fromNodeLabel} status or relationship is a mixed response (?).`,
  );

  // === Pathway rule: neutralization of a raised exogenous pool ===
  const neutralizing = active.filter((c) => edgesById[c.edgeId]?.neutralizesRaisedPool);
  if (neutralizing.length > 0 && explicitUndet.length === 0) {
    const neutralizingIds = new Set(neutralizing.map((c) => c.edgeId));
    const neutralizeDown = neutralizing.filter((c) => c.impliedEffect === '−');
    const otherPos = pos.filter((c) => !neutralizingIds.has(c.edgeId));
    const otherNeg = neg.filter((c) => !neutralizingIds.has(c.edgeId));
    if (neutralizeDown.length > 0 && otherPos.length > 0 && otherNeg.length === 0) {
      return {
        state: '0',
        reasonZh: `The raised pool is returned to baseline by the neutralizing path from ${neutralizeDown.map((c) => c.fromNodeLabel).join(', ')}, so the result is 0. This is derived from the path, not a mixed-response ?.`,
        uncertaintyReasonsZh: [],
      };
    }
    if (neutralizeDown.length > 0 && otherPos.length === 0 && otherNeg.length === 0) {
      return {
        state: '0',
        reasonZh: `A neutralizing path from ${neutralizeDown.map((c) => c.fromNodeLabel).join(', ')} is present, but the target pool was not raised by other inputs, so this pool is not pushed below baseline.`,
        uncertaintyReasonsZh: [],
      };
    }
  }

  // === Special rule 4: Opposing inputs (with or without additional undetermined/insufficient inputs) ===
  if (pos.length > 0 && neg.length > 0) {
    const directDrugNeg = neg.filter((c) => Boolean(c.drugAbbreviation));
    const directDrugPos = pos.filter((c) => Boolean(c.drugAbbreviation));

    const conflictReason =
      directDrugNeg.length > 0 && directDrugPos.length > 0
        ? `Direct opposing drug actions are present (${directDrugPos.map((c) => c.drugAbbreviation).join(', ')} increase versus ${directDrugNeg.map((c) => c.drugAbbreviation).join(', ')} decrease). Dose and affinity strength are not converted, so cancellation cannot be assumed.`
        : `Opposing inputs cannot be ranked in this qualitative model: promotion from ${pos.map((c) => c.fromNodeLabel).join(', ')} gives +, and inhibition from ${neg.map((c) => c.fromNodeLabel).join(', ')} gives −. They are not cancelled to 0.`;

    const allReasons = [conflictReason, ...undetReasons];
    return {
      state: 'undetermined',
      reasonZh: allReasons.join(' '),
      uncertaintyReasonsZh: allReasons,
    };
  }

  // === Special rule 5: Evaluate scenarios for undetermined/unknown inputs while retaining consistent directions ===
  if (explicitUndet.length > 0) {
    const n = explicitUndet.length;
    const scenarioStates = new Set<QualitativeState>();
    const totalScenarios = 1 << n; // 2^n

    for (let mask = 0; mask < totalScenarios; mask++) {
      const scenarioContribs = contributions.map((c) => {
        const undetIndex = explicitUndet.findIndex((u) => u.edgeId === c.edgeId);
        if (undetIndex >= 0) {
          const assignedEffect: QualitativeState = (mask & (1 << undetIndex)) !== 0 ? '+' : '−';
          return { ...c, impliedEffect: assignedEffect };
        }
        return c;
      });

      const scenarioNonZero = scenarioContribs.filter((c) => c.impliedEffect !== '0');
      const scenarioPos = scenarioNonZero.filter((c) => c.impliedEffect === '+');
      const scenarioNeg = scenarioNonZero.filter((c) => c.impliedEffect === '−');

      let resState: QualitativeState = 'undetermined';
      if (scenarioPos.length > 0 && scenarioNeg.length === 0) {
        resState = '+';
      } else if (scenarioNeg.length > 0 && scenarioPos.length === 0) {
        resState = '−';
      } else if (scenarioPos.length === 0 && scenarioNeg.length === 0) {
        resState = '0';
      } else {
        resState = 'undetermined';
      }
      scenarioStates.add(resState);
    }

    if (scenarioStates.size === 1) {
      const singleState = Array.from(scenarioStates)[0];
      if (singleState !== 'undetermined') {
        return {
          state: singleState,
          reasonZh: `Despite some upstream inputs being uncertain (?), recalculated across all possible directions, downstream consistently derives as ${singleState}.`,
          uncertaintyReasonsZh: undetReasons,
        };
      }
    }

    return {
      state: 'undetermined',
      reasonZh: undetReasons.join(' '),
      uncertaintyReasonsZh: undetReasons,
    };
  }

  // Unanimous positive or negative! (All active inputs are reliable and non-conflicting.)
  if (pos.length > 0 && neg.length === 0) {
    if (node.conflictRule === 'gfr-triad' && nodeStates.renal_perfusion === '0') {
      return {
        state: '+',
        reasonZh: 'Despite renal perfusion direction being 0, other afferent arteriolar inputs still derive GFR as +.',
        uncertaintyReasonsZh: [],
      };
    }
    return {
      state: '+',
      reasonZh: `All active inputs (${pos.map((c) => c.fromNodeLabel).join(', ')}) consistently derive + (increase relative to baseline).`,
      uncertaintyReasonsZh: [],
    };
  }

  if (neg.length > 0 && pos.length === 0) {
    if (node.conflictRule === 'gfr-triad' && nodeStates.renal_perfusion === '0') {
      return {
        state: '−',
        reasonZh: 'Renal perfusion of 0 does not necessarily mean GFR is 0: changes in efferent/afferent arteriole tone still drive GFR to −.',
        uncertaintyReasonsZh: [],
      };
    }
    return {
      state: '−',
      reasonZh: `All active inputs (${neg.map((c) => c.fromNodeLabel).join(', ')}) consistently derive − (decrease relative to baseline).`,
      uncertaintyReasonsZh: [],
    };
  }

  const fallbackReason = 'Qualitative change of this node cannot be determined.';
  return { state: 'undetermined', reasonZh: fallbackReason, uncertaintyReasonsZh: [fallbackReason] };
}

function applyMagnitudeLimit(
  resolved: { state: QualitativeState; reasonZh: string; uncertaintyReasonsZh: string[] },
  contributions: InputContribution[],
): { state: QualitativeState; reasonZh: string; uncertaintyReasonsZh: string[]; limitedChange: boolean } {
  if (resolved.state !== '+' && resolved.state !== '−') {
    return { ...resolved, limitedChange: false };
  }

  const limitContribs = contributions.filter((c) => c.limitsMagnitude && c.conditionMet);
  const activeLimiters = limitContribs.filter((c) => c.fromState === '+');
  const uncertainLimiters = limitContribs.filter((c) => c.fromState === 'undetermined');
  if (activeLimiters.length === 0 && uncertainLimiters.length === 0) {
    return { ...resolved, limitedChange: false };
  }

  let reasonZh = resolved.reasonZh;
  const uncertaintyReasonsZh = [...resolved.uncertaintyReasonsZh];
  if (activeLimiters.length > 0) {
    const changeWord = resolved.state === '+' ? 'Amplitude of increase' : 'Magnitude of decrease';
    reasonZh = `${reasonZh} ${activeLimiters.map((c) => c.fromNodeLabel).join(', ')} increased and limited this node's ${changeWord.toLowerCase()}. The direction remains ${resolved.state}, and this is not an opposing-input conflict.`;
  }
  if (uncertainLimiters.length > 0) {
    const uncertainReason = `The magnitude limit from ${uncertainLimiters.map((c) => c.fromNodeLabel).join(', ')} could not be judged. The direction remains ${resolved.state}.`;
    reasonZh = `${reasonZh} ${uncertainReason}`;
    uncertaintyReasonsZh.push(uncertainReason);
  }
  return {
    state: resolved.state,
    reasonZh,
    uncertaintyReasonsZh,
    limitedChange: activeLimiters.length > 0,
  };
}

export function runQualitativeInference(options: InferenceOptions): InferenceOutput {
  const {
    drugIds,
    context,
    calculationMode = 'full',
    drugsCatalog = DRUG_MAP,
    nodesCatalog = CAUSAL_NODES,
    edgesCatalog = PHYSIOLOGY_EDGES,
    requiredNodeIds = [],
    endpointFilter = 'all',
    systemFilter = 'all',
    showFeedbackEdges = true,
    maxFeedbackIterations,
    includeMetabolismInteractions = true,
    skipDdiComparison = false,
    metabolismPaths = METABOLISM_PATHS,
    ddiRecords = DDI_RECORDS,
  } = options;

  const uniqueDrugIds = Array.from(new Set(drugIds.filter((id) => Boolean(drugsCatalog[id]))));
  const selectedDrugs = uniqueDrugIds.map((id) => drugsCatalog[id]);

  // 1. Build dynamic node and edge catalogs (keeping pure physiology untouched!)
  const catalogNodesById: Record<string, CausalNode> = Object.fromEntries(
    nodesCatalog.map((n) => [n.id, n]),
  );
  const drugNodes = selectedDrugs.map(createDrugNode);
  const interactionKeys = metabolismActionKeys(metabolismPaths);
  const drugEdges = selectedDrugs.flatMap((drug) =>
    createDrugActionEdges(drug, catalogNodesById).filter((edge) => {
      if (includeMetabolismInteractions) return true;
      return !interactionKeys.has(`${drug.id}:${edge.to}`);
    }),
  );

  const missingTargetWarnings: string[] = [];
  drugEdges.forEach((edge) => {
    if (!catalogNodesById[edge.to]) {
      missingTargetWarnings.push(
        `Drug "${edge.drugId ?? edge.from}" reference target node "${edge.to}" does not exist in the current node catalog; tissue location is marked as Unknown.`,
      );
    }
  });

  const allNodes: CausalNode[] = [...drugNodes, ...nodesCatalog];
  const allEdges: CausalEdge[] = [
    ...drugEdges,
    ...edgesCatalog.filter((edge) => calculationMode === 'full' || !edge.isFeedback),
  ];
  const nodesById: Record<string, CausalNode> = Object.fromEntries(allNodes.map((n) => [n.id, n]));
  const edgesById: Record<string, CausalEdge> = Object.fromEntries(allEdges.map((e) => [e.id, e]));

  // Track which context assumptions are unknown
  const defaultsUsedZh: string[] = [];
  if (context.volume === 'unknown') defaultsUsedZh.push('Volume status unspecified (unknown); do not assume euvolemia or volume depletion.');
  if (context.asthma === 'unknown') defaultsUsedZh.push('Asthma status unspecified (unknown), do not assume absence of asthma.');
  if (context.nsaidSensitivity === 'unknown')
    defaultsUsedZh.push('Unspecified NSAID airway sensitivity (unknown), without assuming sensitivity or insensitivity.');
  if (context.renalBaseline === 'unknown')
    defaultsUsedZh.push('Baseline renal function unspecified (unknown), do not assume reserve is completely normal.');
  if (context.diabetes === 'unknown')
    defaultsUsedZh.push('Blood glucose context unspecified (unknown); diabetes is not assumed to be absent.');
  if (context.baroreflex === 'unknown')
    defaultsUsedZh.push('Baroreflex status unspecified (unknown), do not assume baroreflex is intact or attenuated.');
  if (context.copd === 'unknown')
    defaultsUsedZh.push('Chronic obstructive pulmonary disease scenario unspecified (unknown); absence of this scenario is not assumed.');

  // Identify direct drug targets & map drugAbbreviation -> targeted node IDs
  const directTargetDrugs = new Map<string, string[]>();
  const directDrugTargetsByDrug = new Map<string, Set<string>>();
  drugEdges.forEach((edge) => {
    const cond = evaluateCondition(edge, context);
    if (!cond.met && !cond.forceUndetermined) return;
    if (edge.drugAbbreviation) {
      const tSet = directDrugTargetsByDrug.get(edge.drugAbbreviation) ?? new Set<string>();
      tSet.add(edge.to);
      directDrugTargetsByDrug.set(edge.drugAbbreviation, tSet);
    }
    const list = directTargetDrugs.get(edge.to) ?? [];
    if (edge.drugAbbreviation && !list.includes(edge.drugAbbreviation)) {
      list.push(edge.drugAbbreviation);
    }
    directTargetDrugs.set(edge.to, list);
  });

  // Build feedforward adjacency for reachability & self-induced feedback checks
  const feedforwardAdj = new Map<string, string[]>();
  const activeGraphAdj = new Map<string, string[]>();
  const incomingEdges = new Map<string, CausalEdge[]>();
  const selectedMetabolismStepIds = new Set(
    metabolismPaths
      .filter((path) => uniqueDrugIds.includes(path.drugId) && path.stepNodeId)
      .map((path) => path.stepNodeId as string),
  );
  const enzymeStepAllowed = (edge: CausalEdge): boolean => {
    if (edge.reactionRole !== 'enzyme') return true;
    const step = nodesById[edge.to];
    if (step?.conflictRule !== 'activation-step' && step?.conflictRule !== 'clearance-step') return true;
    return selectedMetabolismStepIds.has(edge.to);
  };

  allEdges.forEach((edge) => {
    if (!nodesById[edge.from] || !nodesById[edge.to]) return;
    const list = incomingEdges.get(edge.to) ?? [];
    list.push(edge);
    incomingEdges.set(edge.to, list);

    const cond = evaluateCondition(edge, context);
    if (!cond.met && !cond.forceUndetermined) return;
    if (!enzymeStepAllowed(edge)) return;

    if (!edge.isFeedback) {
      const fList = feedforwardAdj.get(edge.from) ?? [];
      fList.push(edge.to);
      feedforwardAdj.set(edge.from, fList);
    }
    const aList = activeGraphAdj.get(edge.from) ?? [];
    aList.push(edge.to);
    activeGraphAdj.set(edge.from, aList);
  });

  // 2. Reachable node set starting from selected drug nodes
  const reachableFromDrugs = new Set<string>();
  const queue: string[] = drugNodes.map((n) => n.id);
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (reachableFromDrugs.has(curr)) continue;
    reachableFromDrugs.add(curr);
    const nexts = activeGraphAdj.get(curr) ?? [];
    for (const nx of nexts) {
      if (!reachableFromDrugs.has(nx)) queue.push(nx);
    }
  }

  // Exposure is raised by the drug, then the column-3 step and its enzyme are shown upstream.
  // Walk those path nodes in, then continue forward so products such as glucuronide appear.
  let metabolismReachChanged = true;
  while (metabolismReachChanged) {
    metabolismReachChanged = false;
    metabolismPaths.forEach((path) => {
      if (!uniqueDrugIds.includes(path.drugId)) return;
      const exposureReachable = Boolean(path.exposureNodeId && reachableFromDrugs.has(path.exposureNodeId));
      const metaboliteReachable = path.metabolites.some(
        (item) => Boolean(item.nodeId && reachableFromDrugs.has(item.nodeId)),
      );
      if (!exposureReachable && !metaboliteReachable) return;
      for (const nodeId of [path.stepNodeId, path.enzymeOrProcessId]) {
        if (!nodeId || !nodesById[nodeId] || reachableFromDrugs.has(nodeId)) continue;
        reachableFromDrugs.add(nodeId);
        metabolismReachChanged = true;
      }
      // Continue only from this path's own step, so a shared enzyme does not pull in its other steps.
      const forwardQueue = path.stepNodeId && reachableFromDrugs.has(path.stepNodeId) ? [path.stepNodeId] : [];
      while (forwardQueue.length > 0) {
        const curr = forwardQueue.shift()!;
        for (const nx of activeGraphAdj.get(curr) ?? []) {
          if (reachableFromDrugs.has(nx)) continue;
          const foreignExposure = metabolismPaths.some(
            (other) =>
              other.exposureNodeId === nx &&
              other.drugId !== path.drugId &&
              !uniqueDrugIds.includes(other.drugId),
          );
          if (foreignExposure) continue;
          reachableFromDrugs.add(nx);
          forwardQueue.push(nx);
          metabolismReachChanged = true;
        }
      }
    });
  }

  // Track nodes reachable from any true data-insufficiency / unknown-direction edge or insufficient node
  const insufficientTaintedNodes = new Set<string>();
  const taintQueue: string[] = [];
  allNodes.forEach((n) => {
    if (reachableFromDrugs.has(n.id) && n.reviewStatus === 'insufficient') {
      insufficientTaintedNodes.add(n.id);
      taintQueue.push(n.id);
    }
  });
  allEdges.forEach((edge) => {
    if (!reachableFromDrugs.has(edge.from) || !reachableFromDrugs.has(edge.to)) return;
    const cond = evaluateCondition(edge, context);
    if (!cond.met && !cond.forceUndetermined) return;
    if (edge.reviewStatus === 'insufficient' || edge.direction === 'undetermined' || cond.forceUndetermined) {
      if (!insufficientTaintedNodes.has(edge.to)) {
        insufficientTaintedNodes.add(edge.to);
        taintQueue.push(edge.to);
      }
    }
  });
  while (taintQueue.length > 0) {
    const curr = taintQueue.shift()!;
    const nexts = activeGraphAdj.get(curr) ?? [];
    for (const nx of nexts) {
      if (!insufficientTaintedNodes.has(nx)) {
        insufficientTaintedNodes.add(nx);
        taintQueue.push(nx);
      }
    }
  }

  // Track transitive INPUT-ONLY evidence dependencies (never marks a node solely from its own reviewStatus).
  // Only active, reachable, condition-met/forceUndetermined edges can propagate taint downstream.
  const unverifiedInputNodes = new Set<string>();
  const unverifiedInputQueue: string[] = [];
  const insufficientInputNodes = new Set<string>();
  const insufficientInputQueue: string[] = [];

  allEdges.forEach((edge) => {
    if (!reachableFromDrugs.has(edge.from) || !reachableFromDrugs.has(edge.to)) return;
    const cond = evaluateCondition(edge, context);
    if (!cond.met && !cond.forceUndetermined) return;
    const fromNode = nodesById[edge.from];
    if (!fromNode) return;

    if (edge.reviewStatus !== 'verified' || fromNode.reviewStatus !== 'verified') {
      if (!unverifiedInputNodes.has(edge.to)) {
        unverifiedInputNodes.add(edge.to);
        unverifiedInputQueue.push(edge.to);
      }
    }
    if (edge.reviewStatus === 'insufficient' || fromNode.reviewStatus === 'insufficient') {
      if (!insufficientInputNodes.has(edge.to)) {
        insufficientInputNodes.add(edge.to);
        insufficientInputQueue.push(edge.to);
      }
    }
  });
  while (unverifiedInputQueue.length > 0) {
    const curr = unverifiedInputQueue.shift()!;
    const nexts = activeGraphAdj.get(curr) ?? [];
    for (const nx of nexts) {
      if (!unverifiedInputNodes.has(nx)) {
        unverifiedInputNodes.add(nx);
        unverifiedInputQueue.push(nx);
      }
    }
  }
  while (insufficientInputQueue.length > 0) {
    const curr = insufficientInputQueue.shift()!;
    const nexts = activeGraphAdj.get(curr) ?? [];
    for (const nx of nexts) {
      if (!insufficientInputNodes.has(nx)) {
        insufficientInputNodes.add(nx);
        insufficientInputQueue.push(nx);
      }
    }
  }

  // Initialize states: drug nodes emit '+' conceptually as "administered input"
  const nodeStates: Record<string, QualitativeState> = {};
  allNodes.forEach((n) => {
    nodeStates[n.id] = n.nodeClass === 'drug' ? '+' : '0';
  });

  const buildContributionsForNode = (
    nodeId: string,
    includeFeedback: boolean,
  ): InputContribution[] => {
    const edges = incomingEdges.get(nodeId) ?? [];
    const results: InputContribution[] = [];
    for (const edge of edges) {
      if (edge.isFeedback && !includeFeedback) continue;
      if (!reachableFromDrugs.has(edge.from)) continue;

      const cond = evaluateCondition(edge, context);
      const fromNode = nodesById[edge.from];
      const fromState = nodeStates[edge.from] ?? '0';

      if (!cond.met && !cond.forceUndetermined) {
        continue;
      }

      let impliedEffect: QualitativeState;
      let reasonZh: string;

      if (cond.forceUndetermined) {
        impliedEffect = 'undetermined';
        reasonZh = cond.noteZh ?? `Condition not met and cannot be assumed to have no effect (${edge.verb}).`;
      } else if (edge.limitsMagnitude) {
        impliedEffect = '0';
        const displayFrom = fromNode.nodeClass === 'drug' ? '+' : fromState === 'undetermined' ? '?' : fromState;
        reasonZh = `${fromNode.name} (${displayFrom}) limits the target change magnitude and does not treat this input as the opposite direction.`;
      } else if (edge.direction === 'undetermined') {
        impliedEffect = 'undetermined';
        reasonZh = edge.uncertaintyNoteZh ?? `Edge relationship direction is mixed (${edge.verb}).`;
      } else if (fromNode.nodeClass === 'drug') {
        impliedEffect = edge.direction === 'promote' ? '+' : '−';
        reasonZh = `${fromNode.name} directly ${edge.verb} ${nodesById[edge.to]?.name ?? edge.to} (direction: ${impliedEffect}).`;
      } else {
        impliedEffect = transmitQualitative(fromState, edge.direction, edge.anyDeviationPromotes);
        const displayEffect = impliedEffect === 'undetermined' ? '?' : impliedEffect;
        const displayFrom = fromState === 'undetermined' ? '?' : fromState;
        reasonZh = `${fromNode.name} (${displayFrom}) is transmitted by ${edge.verb} (${edge.direction === 'promote' ? 'promote' : 'inhibit'}) as ${displayEffect}.`;
      }

      results.push({
        edgeId: edge.id,
        fromNodeId: edge.from,
        fromNodeLabel: edge.drugAbbreviation ? `${fromNode.name} (${edge.drugAbbreviation})` : fromNode.name,
        fromState: fromNode.nodeClass === 'drug' ? '+' : fromState,
        edgeDirection: edge.direction,
        verb: edge.verb,
        isFeedback: edge.isFeedback,
        impliedEffect,
        reasonZh,
        drugAbbreviation: edge.drugAbbreviation,
        drugId: edge.drugId,
        reviewStatus: edge.reviewStatus,
        externalEvidenceStatus: edge.externalEvidence?.status ?? 'pending',
        conditionMet: cond.met,
        limitsMagnitude: Boolean(edge.limitsMagnitude),
      });
    }

    // Activation can read the path exposure without a reverse column edge from exposure back to the step.
    const stepNode = nodesById[nodeId];
    if (stepNode?.conflictRule === 'activation-step') {
      const hasSubstrateEdge = results.some((item) => edgesById[item.edgeId]?.reactionRole === 'substrate');
      if (!hasSubstrateEdge) {
        metabolismPaths.forEach((path) => {
          if (path.stepNodeId !== nodeId || path.reactionKind !== 'activation' || !path.exposureNodeId) return;
          if (!reachableFromDrugs.has(path.exposureNodeId)) return;
          const fromState = nodeStates[path.exposureNodeId] ?? '0';
          const edgeId = `path-substrate:${path.id}`;
          if (!edgesById[edgeId]) {
            edgesById[edgeId] = {
              id: edgeId,
              from: path.exposureNodeId,
              to: nodeId,
              direction: 'promote',
              verb: 'convert',
              isFeedback: false,
              tissue: stepNode.site,
              sourceId: path.sourceId,
              reviewStatus: path.reviewStatus,
              reactionRole: 'substrate',
              mechanismDetailZh: 'Activation step proceeds only after increased prodrug or substrate amount.',
            };
          }
          results.push({
            edgeId,
            fromNodeId: path.exposureNodeId,
            fromNodeLabel: nodesById[path.exposureNodeId]?.name ?? path.exposureNodeId,
            fromState,
            edgeDirection: 'promote',
            verb: 'convert',
            isFeedback: false,
            impliedEffect: fromState,
            reasonZh: `${nodesById[path.exposureNodeId]?.name ?? path.exposureNodeId} is the substrate amount for the activation step.`,
            reviewStatus: path.reviewStatus,
            conditionMet: true,
          });
        });
      }
    }
    return results;
  };

  // 3. Phase 1: Feedforward fixed-point propagation
  const maxFeedforwardIter = Math.max(16, nodesCatalog.length);
  for (let iter = 0; iter < maxFeedforwardIter; iter++) {
    let changed = false;
    for (const node of nodesCatalog) {
      if (!reachableFromDrugs.has(node.id)) continue;
      const contribs = buildContributionsForNode(node.id, false);
      const resolved = resolveNodeState(
        node,
        contribs,
        edgesById,
        activeGraphAdj,
        directDrugTargetsByDrug,
        nodeStates,
        nodeStates,
        false,
        false,
        insufficientTaintedNodes,
      );
      if (nodeStates[node.id] !== resolved.state) {
        nodeStates[node.id] = resolved.state;
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Snapshot pure feedforward states so negative-feedback buffering rules remain traceable
  const feedforwardStates: Record<string, QualitativeState> = { ...nodeStates };

  // 4. Phase 2: Feedback propagation with system-level state fingerprint cycle guard
  const oscillatingNodes = new Set<string>();
  const feedbackCyclesDetected: string[][] = [];
  const reachableIds = Array.from(reachableFromDrugs).sort();
  const stateSignature = (states: Record<string, QualitativeState>) =>
    reachableIds.map((id) => `${id}:${states[id]}`).join(',');
  let stateHistory: Record<string, QualitativeState>[] = [{ ...nodeStates }];
  let signatureIndices = new Map<string, number>([[stateSignature(nodeStates), 0]]);

  // Detect feedback cycles in active subgraph
  const activeFeedbackEdges = allEdges.filter((e) => {
    if (!e.isFeedback) return false;
    if (!reachableFromDrugs.has(e.from) || !reachableFromDrugs.has(e.to)) return false;
    const cond = evaluateCondition(e, context);
    return cond.met || cond.forceUndetermined;
  });

  activeFeedbackEdges.forEach((fe) => {
    feedbackCyclesDetected.push([fe.from, fe.to]);
  });

  const maxFeedbackIter = Math.max(1, maxFeedbackIterations ?? Math.max(16, nodesCatalog.length));
  const unconvergedNodes = new Set<string>();
  let feedbackHitLimitWithoutConverging = false;

  for (let iter = 0; iter < maxFeedbackIter; iter++) {
    let changed = false;
    const changedThisIter: string[] = [];
    const nextStates: Record<string, QualitativeState> = { ...nodeStates };

    for (const node of nodesCatalog) {
      if (!reachableFromDrugs.has(node.id)) continue;
      const contribs = buildContributionsForNode(node.id, true);
      const resolved = resolveNodeState(
        node,
        contribs,
        edgesById,
        activeGraphAdj,
        directDrugTargetsByDrug,
        nodeStates,
        feedforwardStates,
        oscillatingNodes.has(node.id),
        true,
        insufficientTaintedNodes,
      );
      if (nextStates[node.id] !== resolved.state) {
        nextStates[node.id] = resolved.state;
        changedThisIter.push(node.id);
        changed = true;
      }
    }

    Object.assign(nodeStates, nextStates);

    // A repeated fixed point is convergence, not an oscillation.
    if (!changed) break;

    const systemSig = stateSignature(nodeStates);
    const cycleStart = signatureIndices.get(systemSig);
    if (cycleStart !== undefined) {
      // Only states that actually vary within the repeating cycle oscillate.
      // Stable direct drug targets and independent branches must remain intact.
      const cycleStates = stateHistory.slice(cycleStart);
      for (const id of reachableIds) {
        if (cycleStates.some((snapshot) => snapshot[id] !== cycleStates[0][id])) {
          oscillatingNodes.add(id);
          nodeStates[id] = 'undetermined';
          if (!changedThisIter.includes(id)) changedThisIter.push(id);
        }
      }
      // Recalculate downstream nodes with the newly uncertain inputs; do not
      // carry fingerprints across a change in oscillation-protection state.
      stateHistory = [{ ...nodeStates }];
      signatureIndices = new Map([[stateSignature(nodeStates), 0]]);
    } else {
      signatureIndices.set(systemSig, stateHistory.length);
      stateHistory.push({ ...nodeStates });
    }

    // If we reached the iteration cap and states are still changing, stop safely and mark
    // all changing nodes plus their active downstream targets as undetermined ('?').
    if (iter === maxFeedbackIter - 1) {
      feedbackHitLimitWithoutConverging = true;
      const limitQueue = [...changedThisIter];
      for (const id of changedThisIter) {
        unconvergedNodes.add(id);
      }
      while (limitQueue.length > 0) {
        const curr = limitQueue.shift()!;
        const nexts = activeGraphAdj.get(curr) ?? [];
        for (const nx of nexts) {
          if (!unconvergedNodes.has(nx)) {
            unconvergedNodes.add(nx);
            limitQueue.push(nx);
          }
        }
      }
      unconvergedNodes.forEach((id) => {
        if (!nodesById[id] || nodesById[id].nodeClass !== 'drug') {
          nodeStates[id] = 'undetermined';
        }
      });
    }
  }

  // 5. Determine visible subgraph (activeNodeIds / activeEdgeIds) applying optional filters
  const baseVisibleNodes = new Set<string>(reachableFromDrugs);
  requiredNodeIds.forEach((id) => {
    if (nodesById[id]) baseVisibleNodes.add(id);
  });

  // Retain recorded substrate nodes when both a co-reacting enzyme edge and the product are visible.
  // Purely display-only (runs after inference) and never invents unrecorded nodes or edges.
  const enzymeActiveProducts = new Set<string>();
  allEdges.forEach((edge) => {
    if (
      edge.reactionRole === 'enzyme' &&
      baseVisibleNodes.has(edge.from) &&
      baseVisibleNodes.has(edge.to)
    ) {
      enzymeActiveProducts.add(edge.to);
    }
  });
  allEdges.forEach((edge) => {
    if (
      edge.reactionRole === 'substrate' &&
      enzymeActiveProducts.has(edge.to) &&
      nodesById[edge.from]
    ) {
      baseVisibleNodes.add(edge.from);
    }
  });

  // A reached pathway step shows the rest of that recorded pathway, including
  // upstream steps the drug does not itself change. Unreached steps stay at baseline.
  const reachedPathwayGroups = new Set<string>();
  baseVisibleNodes.forEach((id) => {
    const group = nodesById[id]?.pathwayGroup;
    if (group) reachedPathwayGroups.add(group);
  });
  if (reachedPathwayGroups.size > 0) {
    allNodes.forEach((node) => {
      if (node.pathwayGroup && reachedPathwayGroups.has(node.pathwayGroup)) {
        baseVisibleNodes.add(node.id);
      }
    });
  }

  let filteredNodes = new Set<string>(baseVisibleNodes);

  if (endpointFilter !== 'all' && nodesById[endpointFilter]) {
    // Reverse BFS from selected endpoint back through active edges
    const reverseAdj = new Map<string, string[]>();
    allEdges.forEach((edge) => {
      if (!baseVisibleNodes.has(edge.from) || !baseVisibleNodes.has(edge.to)) return;
      if (!showFeedbackEdges && edge.isFeedback) return;
      const cond = evaluateCondition(edge, context);
      if (!cond.met && !cond.forceUndetermined) return;
      const list = reverseAdj.get(edge.to) ?? [];
      list.push(edge.from);
      reverseAdj.set(edge.to, list);
    });
    const keep = new Set<string>();
    const stack = [endpointFilter];
    while (stack.length > 0) {
      const curr = stack.pop()!;
      if (keep.has(curr)) continue;
      keep.add(curr);
      const parents = reverseAdj.get(curr) ?? [];
      parents.forEach((p) => {
        if (!keep.has(p)) stack.push(p);
      });
    }
    filteredNodes = keep;
  }

  if (systemFilter !== 'all') {
    const keep = new Set<string>();
    filteredNodes.forEach((id) => {
      const node = nodesById[id];
      if (!node) return;
      if (node.nodeClass === 'drug' || node.systems.includes(systemFilter)) {
        keep.add(id);
      }
    });
    // Retain drug nodes only if they actually connect into the remaining nodes
    const finalKeep = new Set<string>();
    keep.forEach((id) => {
      const node = nodesById[id];
      if (node.nodeClass !== 'drug') {
        finalKeep.add(id);
      } else {
        const hasTarget = allEdges.some(
          (e) => e.from === id && keep.has(e.to) && nodesById[e.to].nodeClass !== 'drug',
        );
        if (hasTarget) finalKeep.add(id);
      }
    });
    filteredNodes = finalKeep;
  }

  // Fetal-harm steps reuse adult nodes such as AT1 and vitamin K. Show them only when a selected
  // drug acts on the starting target, so an unrelated reflex change does not open the fetal path.
  const fetalHarmNodeIds = new Set([
    'fetal_vitamin_k_proteins',
    'warfarin_fetal_harm_risk',
    'fetal_urine_production',
    'amniotic_fluid_volume',
    'ace_inhibitor_fetopathy_risk',
    'embryonic_histone_acetylation',
    'neural_tube_closure',
    'neural_tube_defect_risk',
    'embryonic_retinoid_signalling',
    'cranial_neural_crest_migration',
    'isotretinoin_embryopathy_risk',
    'fetal_cereblon_substrate_loss',
    'limb_bud_outgrowth',
    'thalidomide_embryopathy_risk',
  ]);
  const fetalStartTargets = new Set(['vkor', 'ace', 'at1', 'histone_deacetylase', 'fetal_cereblon_substrate_loss']);
  const opensFetalPath = selectedDrugs.some((drug) =>
    drug.id === 'isotretinoin' || drug.actions.some((action) => fetalStartTargets.has(action.targetNodeId)),
  );
  if (!opensFetalPath) {
    for (const id of fetalHarmNodeIds) filteredNodes.delete(id);
  }

  // Clearance and potassium edges can reach a drug's exposure or toxicity node from an unrelated
  // drug. Show those nodes only when that drug is selected, so its own pathway stays intact.
  const drugScopedNodes: Record<string, string[]> = {
    digoxin: ['digoxin_exposure', 'digoxin_toxicity_risk'],
    lithium_carbonate: ['lithium_exposure', 'lithium_toxicity_risk'],
    apixaban: ['apixaban_exposure'],
    metformin: ['metformin_exposure'],
  };
  for (const [drugId, nodeIds] of Object.entries(drugScopedNodes)) {
    if (!uniqueDrugIds.includes(drugId)) {
      for (const id of nodeIds) filteredNodes.delete(id);
    }
  }

  // Build final DerivedNodeResult and DerivedEdgeResult maps
  const nodeResults: Record<string, DerivedNodeResult> = {};
  let hasUnverifiedLinks = false;

  allNodes.forEach((node) => {
    const isDrug = node.nodeClass === 'drug';
    const contribs = isDrug ? [] : buildContributionsForNode(node.id, true);
    const resolved = isDrug
      ? {
          state: '+' as QualitativeState,
          reasonZh: `User-selected drug input (${node.abbreviation ?? node.name}); version 1 does not input dosage and does not display 1.0x.`,
          uncertaintyReasonsZh: [],
        }
      : applyMagnitudeLimit(
          resolveNodeState(
            node,
            contribs,
            edgesById,
            activeGraphAdj,
            directDrugTargetsByDrug,
            nodeStates,
            feedforwardStates,
            oscillatingNodes.has(node.id),
            true,
            insufficientTaintedNodes,
            unconvergedNodes.has(node.id),
            maxFeedbackIter,
          ),
          contribs,
        );

    const hasUnverifiedInputDependency = isDrug ? false : unverifiedInputNodes.has(node.id);
    const hasInsufficientInputDependency = isDrug ? false : insufficientInputNodes.has(node.id);
    const hasUnverifiedEvidence =
      node.reviewStatus === 'unverified' ||
      node.reviewStatus === 'insufficient' ||
      hasUnverifiedInputDependency;

    if (filteredNodes.has(node.id) && hasUnverifiedEvidence) {
      hasUnverifiedLinks = true;
    }

    const targetedByDrugs = directTargetDrugs.get(node.id) ?? [];

    nodeResults[node.id] = {
      nodeId: node.id,
      state: isDrug ? '0' : resolved.state,
      feedforwardState: isDrug ? '0' : (feedforwardStates[node.id] ?? '0'),
      limitedChange: isDrug ? false : Boolean('limitedChange' in resolved && resolved.limitedChange),
      isDirectTarget: targetedByDrugs.length > 0,
      targetedByDrugs,
      contextShiftZh: getContextNote(node, context),
      baselineAssumptionNoteZh: getBaselineAssumptionNote(node, context),
      contributions: contribs,
      reasonZh: resolved.reasonZh,
      uncertaintyReasonsZh: resolved.uncertaintyReasonsZh,
      hasUnverifiedEvidence,
      hasUnverifiedInputDependency,
      hasInsufficientInputDependency,
      hasFeedbackInfluence: contribs.some((c) => c.isFeedback),
    };
  });

  const edgeResults: Record<string, DerivedEdgeResult> = {};
  const activeEdgeIds: string[] = [];

  allEdges.forEach((edge) => {
    const cond = evaluateCondition(edge, context);
    const inFilteredNodes = filteredNodes.has(edge.from) && filteredNodes.has(edge.to);
    const sourceNode = nodesById[edge.from];
    const sourceState: QualitativeState =
      sourceNode?.nodeClass === 'drug' ? '+' : (nodeResults[edge.from]?.state ?? '0');

    const transmittedEffect: QualitativeState = cond.forceUndetermined
      ? 'undetermined'
      : edge.limitsMagnitude
        ? '0'
        : edge.direction === 'undetermined'
          ? 'undetermined'
          : sourceNode?.nodeClass === 'drug'
            ? edge.direction === 'promote'
              ? '+'
              : '−'
            : transmitQualitative(sourceState, edge.direction, edge.anyDeviationPromotes);

    const visible =
      inFilteredNodes &&
      (cond.met || cond.forceUndetermined) &&
      (showFeedbackEdges || !edge.isFeedback);

    if (visible) {
      activeEdgeIds.push(edge.id);
      if (edge.reviewStatus !== 'verified') {
        hasUnverifiedLinks = true;
      }
    }

    edgeResults[edge.id] = {
      edgeId: edge.id,
      edge,
      active: visible,
      sourceState,
      transmittedEffect,
      conditionMet: cond.met,
      conditionStatus: cond.status,
      externalEvidenceStatus: edge.externalEvidence?.status ?? 'pending',
      externalEvidence: edge.externalEvidence,
      reasonZh: cond.forceUndetermined
        ? cond.noteZh ?? edge.mechanismDetailZh
        : !cond.met
          ? `Inactive (${cond.noteZh ?? 'Current context conditions are not met'})`
          : edge.mechanismDetailZh,
    };
  });

  const warningsZh: string[] = [...missingTargetWarnings];
  if (calculationMode === 'primary') {
    warningsZh.push('Main pathway mode does not calculate feedback paths; shown directions are not net results including feedback.');
  }
  if (hasUnverifiedLinks) {
    warningsZh.push('The current graph contains source connections labeled "unreconciled" or "insufficient data"; inference results cannot be considered fully validated.');
  }
  if (oscillatingNodes.size > 0) {
    warningsZh.push(`Feedback cycle triggered oscillation protection and stopped at ${oscillatingNodes.size} nodes, marked as ? (mixed response).`);
  }
  if (feedbackHitLimitWithoutConverging && unconvergedNodes.size > 0) {
    warningsZh.push(
      `Feedback calculation reached the maximum iteration limit (${maxFeedbackIter} iterations) without convergence; stopped and marked ${unconvergedNodes.size} affected nodes as ?.`,
    );
  }
  if (defaultsUsedZh.length > 0 && selectedDrugs.length > 0) {
    warningsZh.push('Some contexts are unspecified (unknown), and unspecified conditions are not assumed to be normal or disease-free.');
  }

  // Filter out empty orphan nodes only if drugs are selected and a filter shrunk the set
  const activeNodeIds = Array.from(filteredNodes).filter((id) => Boolean(nodesById[id]));

  const output: InferenceOutput = {
    calculationMode,
    nodeResults,
    edgeResults,
    activeNodeIds,
    activeEdgeIds,
    feedbackCyclesDetected,
    defaultsUsedZh,
    hasUnverifiedLinks,
    warningsZh,
  };

  if (!skipDdiComparison) {
    const perpetratorIds = Array.from(
      new Set(
        metabolismPaths
          .filter(
            (path) =>
              uniqueDrugIds.includes(path.drugId) &&
              (path.role === 'inhibitor' || path.role === 'inducer'),
          )
          .map((path) => path.drugId),
      ),
    );
    ddiRecords.forEach((record) => {
      if (uniqueDrugIds.includes(record.perpetratorDrugId) && !perpetratorIds.includes(record.perpetratorDrugId)) {
        perpetratorIds.push(record.perpetratorDrugId);
      }
    });
    const withoutPerpetrator: Record<string, InferenceOutput> = {};
    perpetratorIds.forEach((perpetratorId) => {
      withoutPerpetrator[perpetratorId] = runQualitativeInference({
        ...options,
        drugIds: uniqueDrugIds.filter((id) => id !== perpetratorId),
        skipDdiComparison: true,
      });
    });
    output.metabolism = buildMetabolismResult({
      drugIds: uniqueDrugIds,
      drugsCatalog,
      paths: metabolismPaths,
      records: ddiRecords,
      includeMetabolismInteractions,
      current: output,
      withoutPerpetrator,
      graphEdges: edgesCatalog.map((edge) => ({ from: edge.from, to: edge.to })),
    });
    if (!includeMetabolismInteractions) {
      output.warningsZh = [
        ...output.warningsZh,
        'Interaction layer disabled: intrinsic drug efficacy of the acting drug is still calculated, while metabolic inhibition or induction is excluded from the main graph.',
      ];
    }
  }

  return output;
}

/**
 * Helper to look up any node definition including synthetic drug nodes.
 */
export function resolveNodeDefinition(
  nodeId: string,
  drugsCatalog: Record<string, DrugDefinition> = DRUG_MAP,
  nodesCatalog?: CausalNode[],
): CausalNode | undefined {
  if (nodeId.startsWith('drug:')) {
    const drug = drugsCatalog[nodeId.slice(5)];
    return drug ? createDrugNode(drug) : undefined;
  }
  if (nodesCatalog) {
    return nodesCatalog.find((n) => n.id === nodeId);
  }
  return NODE_MAP[nodeId];
}
