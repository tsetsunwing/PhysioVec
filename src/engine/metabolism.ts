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
  '此組合未記錄。未記錄不等於沒有交互。共用同一個酶或轉運體，也不等於已證實的臨床重要交互。';

export const DDI_DISCLAIMER_ZH =
  '代謝與交互第一版只作定性比較，不含濃度、劑量、效應大小、時間過程、器官功能或基因型，亦不構成處方建議。主圖 +／− 仍是相對基線；較強／較弱是相對同一選藥但去掉作用藥的比較。';

const MARKER_LABEL: Record<ComparisonMarker, string> = {
  stronger: '較強',
  weaker: '較弱',
  similar: '相近',
  unknown: '未知',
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
        unjudgedReasonZh = '交互層已關閉。作用藥自身藥效仍保留，代謝交互不進入比較。';
      } else if (currentState === 'undetermined' || withoutState === 'undetermined') {
        comparison = 'unknown';
        unjudgedReasonZh = '受影響暴露或活性產物未能判定，因此比較標為未知。作用變弱不會寫成逆轉。';
      } else if (pathMarker === 'unknown') {
        comparison = 'unknown';
        unjudgedReasonZh = '路徑方向未能從自身作用判定。';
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
        unjudgedReasonZh = '含作用藥與不含作用藥的基線方向相反，不能把變弱寫成逆轉，比較標為未知。';
      }

      const enteredMainGraph = Boolean(record?.mayEnterMainGraph) && args.includeMetabolismInteractions && comparison !== 'unknown';
      const status = record ? 'recorded' : 'unconfirmed';
      const statusSentenceZh = record
        ? record.mayEnterMainGraph
          ? '已記錄交互。'
          : '已記錄來源觀察，但機制或自身路徑未確認，結果不進入主圖計算。未確認不等於沒有交互。'
        : '路徑上可能有關，但組合未確認。共用酶或轉運體不是已證實交互。';

      const finding: DdiFinding = {
        id: `finding:${perpetrator.drugId}:${substrate.drugId}:${substrate.enzymeOrProcessId}`,
        status,
        perpetratorDrugId: perpetrator.drugId,
        affectedDrugId: substrate.drugId,
        enzymeOrProcessId: substrate.enzymeOrProcessId,
        affectedEntity: substrate.reactionKind === 'activation' ? 'active-metabolite' : substrate.isProdrug ? 'prodrug' : 'parent',
        mechanismZh: `${drugName(perpetrator.drugId, args.drugsCatalog)} 對共用過程的自身作用，可能改變 ${drugName(substrate.drugId, args.drugsCatalog)} 的暴露或活性產物。`,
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
                ? '此節點在含作用藥或不含作用藥時未能判定，比較標為未知，不寫成較弱或逆轉。'
                : `${comparisonLabelZh(nodeMarker)}是相對不含 ${drugName(perpetrator.drugId, args.drugsCatalog)} 的比較，不是主圖相對基線的 +／−。作用變弱仍保留原方向。`,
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
      mechanismZh: `${drugName(record.perpetratorDrugId, args.drugsCatalog)} 與 ${drugName(record.affectedDrugId, args.drugsCatalog)} 的組合有來源記述，但作用藥沒有可走的自身抑制路徑。`,
      statusSentenceZh: record.mayEnterMainGraph
        ? '已記錄交互。'
        : '已記錄來源觀察，但機制或自身路徑未確認，結果不進入主圖計算。未確認不等於沒有交互。',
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
      mechanismZh: '目前選藥沒有已寫入的組合紀錄，也沒有同時出現的抑制或誘導自身路徑。',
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
