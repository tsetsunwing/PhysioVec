import { DDI_RECORDS } from '../data/ddiRecords';
import { METABOLISM_PATHS } from '../data/metabolism';
import {
  ComparisonMarker,
  DdiComparisonRow,
  DdiFinding,
  DdiRecord,
  DrugDefinition,
  InferenceOutput,
  MetabolismInferenceResult,
  MetabolismPath,
  QualitativeState,
} from '../types/pharma';

export const DDI_UNRECORDED_NOTE_ZH =
  'This combination is unrecorded. Unrecorded does not equal no interaction. Sharing the same enzyme or transporter does not equal proven clinically significant interaction.';

export const DDI_DISCLAIMER_ZH =
  'Metabolism and interactions in this version are qualitative comparisons only. They do not include concentration, dose, effect size, time course, organ function, or genotype, and they are not prescribing advice. Main-graph +/− remains relative to baseline. Stronger or weaker is a comparison with the same selected drugs after removing the perpetrator drug.';

const MARKER_LABEL: Record<ComparisonMarker, string> = {
  stronger: 'Stronger',
  weaker: 'Weaker',
  similar: 'Similar',
  unknown: 'Unknown',
};

export function comparisonLabelZh(marker: ComparisonMarker): string {
  return MARKER_LABEL[marker];
}

function drugName(id: string, catalog: Record<string, DrugDefinition>): string {
  return catalog[id]?.name ?? id;
}

function selectedPaths(drugIds: string[], paths: MetabolismPath[]): MetabolismPath[] {
  const selected = new Set(drugIds);
  return paths.filter((path) => selected.has(path.drugId));
}

function findRecord(
  records: DdiRecord[],
  perpetratorDrugId: string,
  affectedDrugId: string,
  enzymeOrProcessId: string,
): DdiRecord | undefined {
  return records.find(
    (record) =>
      record.perpetratorDrugId === perpetratorDrugId &&
      record.affectedDrugId === affectedDrugId &&
      record.enzymeOrProcessId === enzymeOrProcessId,
  );
}

function downstreamFrom(startId: string, edges: Array<{ from: string; to: string }>): string[] {
  const adj = new Map<string, string[]>();
  edges.forEach((edge) => {
    const list = adj.get(edge.from) ?? [];
    list.push(edge.to);
    adj.set(edge.from, list);
  });
  const seen = new Set<string>();
  const stack = [startId];
  while (stack.length > 0) {
    const curr = stack.pop()!;
    if (seen.has(curr)) continue;
    seen.add(curr);
    (adj.get(curr) ?? []).forEach((next) => {
      if (!seen.has(next)) stack.push(next);
    });
  }
  seen.delete(startId);
  return Array.from(seen);
}

function markerForExposureChange(
  substrate: MetabolismPath,
  perpetratorRole: MetabolismPath['role'],
): ComparisonMarker {
  if (perpetratorRole !== 'inhibitor' && perpetratorRole !== 'inducer') return 'unknown';
  if (substrate.reactionKind === 'activation') {
    if (perpetratorRole === 'inhibitor') return 'weaker';
    if (perpetratorRole === 'inducer') return 'stronger';
  }
  if (substrate.reactionKind === 'clearance' || substrate.reactionKind === 'transport' || substrate.reactionKind === 'excretion') {
    if (perpetratorRole === 'inhibitor') return 'stronger';
    if (perpetratorRole === 'inducer') return 'weaker';
  }
  return 'unknown';
}

function stateDistance(state: QualitativeState): number | null {
  if (state === '+') return 1;
  if (state === '−') return -1;
  if (state === '0') return 0;
  return null;
}

export function buildMetabolismResult(args: {
  drugIds: string[];
  drugsCatalog: Record<string, DrugDefinition>;
  paths?: MetabolismPath[];
  records?: DdiRecord[];
  includeMetabolismInteractions: boolean;
  current: InferenceOutput;
  withoutPerpetrator: Record<string, InferenceOutput>;
  graphEdges: Array<{ from: string; to: string }>;
}): MetabolismInferenceResult {
  const paths = args.paths ?? METABOLISM_PATHS;
  const records = args.records ?? DDI_RECORDS;
  const activePaths = selectedPaths(args.drugIds, paths);
  const findings: DdiFinding[] = [];
  const comparisons: DdiComparisonRow[] = [];
  const nodeMarkers: MetabolismInferenceResult['nodeMarkers'] = {};

  const substrates = activePaths.filter((path) => path.role === 'substrate');
  const perpetrators = activePaths.filter((path) => path.role === 'inhibitor' || path.role === 'inducer');

  substrates.forEach((substrate) => {
    perpetrators.forEach((perpetrator) => {
      if (perpetrator.drugId === substrate.drugId) return;
      if (perpetrator.enzymeOrProcessId !== substrate.enzymeOrProcessId) return;

      const record = findRecord(records, perpetrator.drugId, substrate.drugId, substrate.enzymeOrProcessId);
      const pathMarker = markerForExposureChange(substrate, perpetrator.role);
      const affectedNodeId =
        substrate.reactionKind === 'activation'
          ? substrate.metabolites.find((item) => item.activity === 'active')?.nodeId ?? substrate.exposureNodeId
          : substrate.exposureNodeId;
      const currentState = args.current.nodeResults[affectedNodeId]?.state ?? '0';
      const baseline = args.withoutPerpetrator[perpetrator.drugId];
      const withoutState = baseline?.nodeResults[affectedNodeId]?.state ?? '0';

      let comparison: ComparisonMarker = pathMarker;
      let unjudgedReasonZh: string | undefined;
      if (!args.includeMetabolismInteractions) {
        comparison = 'similar';
        unjudgedReasonZh = 'Interaction layer disabled. Intrinsic drug efficacy of the acting drug is retained; metabolic interactions are excluded from comparison.';
      } else if (currentState === 'undetermined' || withoutState === 'undetermined') {
        comparison = 'unknown';
        unjudgedReasonZh = 'Affected exposure or active product could not be determined, so the comparison is labeled unknown. Decreased effect is not termed reversal.';
      } else if (pathMarker === 'unknown') {
        comparison = 'unknown';
        unjudgedReasonZh = 'Pathway direction cannot be determined from intrinsic action.';
      }

      const currentDist = stateDistance(currentState);
      const withoutDist = stateDistance(withoutState);
      if (
        comparison !== 'unknown' &&
        currentDist !== null &&
        withoutDist !== null &&
        Math.sign(currentDist) !== Math.sign(withoutDist) &&
        currentDist !== 0 &&
        withoutDist !== 0
      ) {
        comparison = 'unknown';
        unjudgedReasonZh = 'Baseline directions with and without the active drug are opposite; weakening cannot be termed reversal, so the comparison is labeled as unknown.';
      }

      const enteredMainGraph = Boolean(record?.mayEnterMainGraph) && args.includeMetabolismInteractions && comparison !== 'unknown';
      const status = record ? 'recorded' : 'unconfirmed';
      const statusSentenceZh = record
        ? record.mayEnterMainGraph
          ? 'Interaction recorded.'
          : 'Source observation recorded, but mechanism or autopathway unconfirmed; result is excluded from main graph calculation. Unconfirmed does not equal no interaction.'
        : 'Potentially related in pathway, but combination unconfirmed. Shared enzyme or transporter does not constitute proven interaction.';

      const finding: DdiFinding = {
        id: `finding:${perpetrator.drugId}:${substrate.drugId}:${substrate.enzymeOrProcessId}`,
        status,
        perpetratorDrugId: perpetrator.drugId,
        affectedDrugId: substrate.drugId,
        enzymeOrProcessId: substrate.enzymeOrProcessId,
        affectedEntity: substrate.reactionKind === 'activation' ? 'active-metabolite' : substrate.isProdrug ? 'prodrug' : 'parent',
        mechanismZh: `The effect of ${drugName(perpetrator.drugId, args.drugsCatalog)} on its shared process may alter the exposure or active product of ${drugName(substrate.drugId, args.drugsCatalog)}.`,
        statusSentenceZh,
        effectOnExposure: record?.effectOnExposure ?? (comparison === 'stronger' ? 'increase' : comparison === 'weaker' ? 'decrease' : 'unknown'),
        pharmacodynamicEffectZh: record?.pharmacodynamicEffect,
        comparison,
        comparisonLabelZh: comparisonLabelZh(comparison),
        enteredMainGraph,
        unjudgedReasonZh: unjudgedReasonZh ?? record?.uncertaintyZh,
        conditionsZh: record?.conditionsZh,
        limitsZh: record?.limitsZh ?? substrate.limitsZh,
        uncertaintyZh: record?.uncertaintyZh ?? substrate.uncertaintyNoteZh,
        sourceIds: Array.from(new Set([substrate.sourceId, perpetrator.sourceId, record?.sourceId].filter(Boolean) as string[])),
        recordId: record?.id,
        reviewStatus: 'unverified',
      };
      findings.push(finding);

      if (enteredMainGraph) {
        const marked = [affectedNodeId, ...downstreamFrom(affectedNodeId, args.graphEdges)];
        marked.forEach((nodeId) => {
          const withState = args.current.nodeResults[nodeId]?.state;
          const without = baseline?.nodeResults[nodeId]?.state;
          if (!withState || !without) return;
          const nodeMarker: ComparisonMarker =
            withState === 'undetermined' || without === 'undetermined' ? 'unknown' : comparison;
          nodeMarkers[nodeId] = {
            marker: nodeMarker,
            labelZh: `DDI ${comparisonLabelZh(nodeMarker)}`,
            findingId: finding.id,
          };
          comparisons.push({
            nodeId,
            marker: nodeMarker,
            labelZh: comparisonLabelZh(nodeMarker),
            baselineStateWithPerpetrator: withState,
            baselineStateWithoutPerpetrator: without,
            noteZh:
              nodeMarker === 'unknown'
                ? 'This node could not be determined with or without drugs; comparison is labeled as unknown, neither weaker nor reversed.'
                : `${comparisonLabelZh(nodeMarker)} is a comparison without ${drugName(perpetrator.drugId, args.drugsCatalog)}, not the main-graph +/− relative to baseline. A weaker effect keeps the original direction.`,
          });
        });
      }
    });
  });

  // Evidence records whose perpetrator has no writable own inhibition path still appear as explanation.
  records.forEach((record) => {
    if (!args.drugIds.includes(record.perpetratorDrugId) || !args.drugIds.includes(record.affectedDrugId)) return;
    const already = findings.some(
      (finding) =>
        finding.perpetratorDrugId === record.perpetratorDrugId &&
        finding.affectedDrugId === record.affectedDrugId &&
        finding.enzymeOrProcessId === record.enzymeOrProcessId,
    );
    if (already) return;
    findings.push({
      id: `finding-record:${record.id}`,
      status: record.mayEnterMainGraph ? 'recorded' : 'unconfirmed',
      perpetratorDrugId: record.perpetratorDrugId,
      affectedDrugId: record.affectedDrugId,
      enzymeOrProcessId: record.enzymeOrProcessId,
      affectedEntity: record.affectedEntity,
      mechanismZh: `The combination of ${drugName(record.perpetratorDrugId, args.drugsCatalog)} and ${drugName(record.affectedDrugId, args.drugsCatalog)} has documented sources, but the interacting drugs lack a viable self-inhibition pathway.`,
      statusSentenceZh: record.mayEnterMainGraph
        ? 'Interaction recorded.'
        : 'Source observation recorded, but mechanism or autopathway unconfirmed; result is excluded from main graph calculation. Unconfirmed does not equal no interaction.',
      effectOnExposure: record.effectOnExposure,
      pharmacodynamicEffectZh: record.pharmacodynamicEffect,
      comparison: 'unknown',
      comparisonLabelZh: comparisonLabelZh('unknown'),
      enteredMainGraph: false,
      unjudgedReasonZh: record.uncertaintyZh,
      conditionsZh: record.conditionsZh,
      limitsZh: record.limitsZh,
      uncertaintyZh: record.uncertaintyZh,
      sourceIds: [record.sourceId],
      recordId: record.id,
      reviewStatus: record.reviewStatus,
    });
  });

  if (args.drugIds.length >= 2 && findings.length === 0) {
    findings.push({
      id: 'finding-unrecorded',
      status: 'unrecorded',
      perpetratorDrugId: args.drugIds[0],
      affectedDrugId: args.drugIds[1],
      enzymeOrProcessId: '',
      mechanismZh: 'No recorded drug combination or overlapping self-inhibition/induction pathways found.',
      statusSentenceZh: DDI_UNRECORDED_NOTE_ZH,
      effectOnExposure: 'unknown',
      comparison: 'unknown',
      comparisonLabelZh: comparisonLabelZh('unknown'),
      enteredMainGraph: false,
      unjudgedReasonZh: DDI_UNRECORDED_NOTE_ZH,
      sourceIds: [],
      reviewStatus: 'unverified',
    });
  }

  return {
    qualitativeOnly: true,
    includeMetabolismInteractions: args.includeMetabolismInteractions,
    paths: activePaths,
    findings,
    comparisons,
    nodeMarkers,
    unrecordedNoteZh: DDI_UNRECORDED_NOTE_ZH,
    disclaimerZh: DDI_DISCLAIMER_ZH,
  };
}

export function metabolismActionKeys(paths: MetabolismPath[] = METABOLISM_PATHS): Set<string> {
  return new Set(
    paths
      .filter((path) => path.role === 'inhibitor' || path.role === 'inducer')
      .map((path) => `${path.drugId}:${path.enzymeOrProcessId}`),
  );
}
