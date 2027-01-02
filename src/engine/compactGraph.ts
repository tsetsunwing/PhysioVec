import { METABOLISM_PATHS } from '../data/metabolism';
import { NODE_MAP } from '../data/nodes';
import { SOURCE_MAP } from '../data/sources';
import { DRUG_MAP } from '../data/drugs';
import { METABOLISM_TYPE_COLORS } from '../data/constants';
import {
  CausalEdge,
  CausalNode,
  DdiFinding,
  DrugDefinition,
  EdgeVerb,
  InferenceOutput,
  MetabolismPath,
  MetabolismProcessKind,
} from '../types/pharma';
import { comparisonLabelZh } from './metabolism';
import { assignFiveColumnIndex, wrapNodeText } from './layout';

export interface CompactMetaboliteLine {
  metaboliteName: string;
  metaboliteNodeId?: string;
  targetNodeIds: string[];
  targetNames: string[];
}

export interface CompactDrugCard {
  drugId: string;
  isProdrug: boolean;
  metaboliteLines: CompactMetaboliteLine[];
  extraLines: string[];
  ddiFindingId?: string;
  ddiLabelZh?: string;
}

export interface CompactNodeNote {
  extraLines: string[];
  processKind?: MetabolismProcessKind;
}

export interface CompactNodeColor {
  fillHex: string;
  borderHex: string;
}

export interface DdiDetailView {
  findingId: string;
  titleZh: string;
  mechanismStepsZh: string[];
  processNotesZh: string[];
  comparisonBaselineZh: string;
  sourceTitles: string[];
  uncertaintyZh?: string;
  limitsZh?: string;
  conditionsZh?: string;
  enteredMainGraph: boolean;
}

export interface CompactMainGraph {
  visibleNodeIds: string[];
  visibleEdges: CausalEdge[];
  hiddenNodeIds: string[];
  compactCards: Record<string, CompactDrugCard>;
  extraLineCounts: Record<string, number>;
  displayEdgeIds: string[];
  nodeNotes: Record<string, CompactNodeNote>;
  nodeColors: Record<string, CompactNodeColor>;
  displayLayerByNodeId: Record<string, number>;
  columnZeroNodeIds: string[];
  deckPairs: Array<{ upperId: string; lowerId: string }>;
  leftwardEdgeIds: string[];
  displayGroups: Record<
    string,
    {
      groupKey: string;
      groupName: string;
      groupAbbreviation?: string;
      groupOrder: number;
      sectionLabel: string;
    }
  >;
}

const METABOLISM_STEP_RULES = new Set(['activation-step', 'clearance-step']);

function nodeName(id: string, nodesById: Record<string, CausalNode>, drugs: Record<string, DrugDefinition>): string {
  if (id.startsWith('drug:')) return drugs[id.slice(5)]?.name ?? id;
  return nodesById[id]?.name ?? id;
}

function selectedPaths(drugIds: string[], paths: MetabolismPath[]): MetabolismPath[] {
  const selected = new Set(drugIds);
  return paths.filter((path) => selected.has(path.drugId));
}

function isMetabolismStep(node: CausalNode | undefined): boolean {
  return Boolean(node?.conflictRule && METABOLISM_STEP_RULES.has(node.conflictRule));
}

function outgoingTargets(
  fromId: string,
  edges: CausalEdge[],
  visible: Set<string>,
): CausalEdge[] {
  return edges.filter((edge) => edge.from === fromId && visible.has(edge.to) && !edge.isFeedback);
}

function interactionsEnabled(inference: InferenceOutput): boolean {
  return inference.metabolism?.includeMetabolismInteractions !== false;
}

function columnZeroIdsFromPaths(paths: MetabolismPath[]): Set<string> {
  const ids = new Set<string>();
  paths.forEach((path) => {
    if (path.role === 'inducer' || path.role === 'inhibitor') {
      ids.add(path.enzymeOrProcessId);
      return;
    }
    ids.add(path.enzymeOrProcessId);
    if (path.renalRouteId) ids.add(path.renalRouteId);
  });
  return ids;
}

function processKindForNode(nodeId: string, paths: MetabolismPath[]): MetabolismProcessKind | undefined {
  const match = paths.find((path) => path.enzymeOrProcessId === nodeId || path.renalRouteId === nodeId);
  if (!match) return undefined;
  if (match.renalRouteId === nodeId && match.enzymeOrProcessId !== nodeId) return 'renal';
  return match.processKind;
}

function substrateRoleLabel(path: MetabolismPath): string {
  if (path.reactionKind === 'activation') return '底物・活化';
  if (path.reactionKind === 'transport') return '底物・轉運';
  if (path.reactionKind === 'excretion') return '底物・排除';
  return '底物・清除';
}

function substrateVerb(path: MetabolismPath): EdgeVerb {
  if (path.reactionKind === 'activation') return 'convert';
  if (path.reactionKind === 'transport') return 'transport';
  return 'clear';
}

function processLineZh(path: MetabolismPath, drugName: string, includePerpetrator: boolean): string | null {
  if (path.role === 'inhibitor') return includePerpetrator ? `${drugName} 抑制此過程` : null;
  if (path.role === 'inducer') return includePerpetrator ? `${drugName} 誘導此過程` : null;
  if (path.reactionKind === 'activation') return `${drugName} 經此活化`;
  if (path.reactionKind === 'transport') return `${drugName} 經此轉運`;
  if (path.reactionKind === 'excretion') return `${drugName} 經此排除`;
  if (path.processKind === 'cyp') return `${drugName} 經此氧化清除`;
  return `${drugName} 經此清除`;
}

function displayEdge(args: {
  id: string;
  from: string;
  to: string;
  direction: CausalEdge['direction'];
  verb: EdgeVerb;
  displayLabel: string;
  sourceId: string;
  mechanismDetailZh: string;
  drugId?: string;
  drugAbbreviation?: string;
  tissue?: string;
}): CausalEdge {
  return {
    id: args.id,
    from: args.from,
    to: args.to,
    direction: args.direction,
    verb: args.verb,
    displayLabel: args.displayLabel,
    isFeedback: false,
    tissue: args.tissue ?? 'Systemic',
    sourceId: args.sourceId,
    reviewStatus: 'unverified',
    mechanismDetailZh: args.mechanismDetailZh,
    drugId: args.drugId,
    drugAbbreviation: args.drugAbbreviation,
  };
}

/**
 * Display-only projection of the main graph.
 * Inference, stored metabolism nodes, and stored edges stay unchanged.
 */
export function projectCompactMainGraph(args: {
  inference: InferenceOutput;
  visibleNodeIds: string[];
  visibleEdgeIds: string[];
  drugIds: string[];
  drugsCatalog?: Record<string, DrugDefinition>;
  nodesById?: Record<string, CausalNode>;
  paths?: MetabolismPath[];
}): CompactMainGraph {
  const drugs = args.drugsCatalog ?? DRUG_MAP;
  const nodesById = args.nodesById ?? NODE_MAP;
  const paths = args.paths ?? METABOLISM_PATHS;
  const visible = new Set(args.visibleNodeIds);
  const visibleEdges = args.visibleEdgeIds
    .map((id) => args.inference.edgeResults[id]?.edge)
    .filter((edge): edge is CausalEdge => Boolean(edge));
  const activePaths = selectedPaths(args.drugIds, paths);
  const includeInteractions = interactionsEnabled(args.inference);
  const displayPaths = activePaths.filter((path) => {
    if (path.role === 'inhibitor' || path.role === 'inducer') return includeInteractions;
    return true;
  });

  const hidden = new Set<string>();
  const extraVisible = new Set<string>();
  const compactCards: Record<string, CompactDrugCard> = {};
  const displayEdges: CausalEdge[] = [];
  const nodeNotes: Record<string, CompactNodeNote> = {};
  const nodeColors: Record<string, CompactNodeColor> = {};
  const displayLayerByNodeId: Record<string, number> = {};
  const deckPairs: Array<{ upperId: string; lowerId: string }> = [];
  const leftwardEdgeIds: string[] = [];
  const displayGroups: CompactMainGraph['displayGroups'] = {};

  args.visibleNodeIds.forEach((id) => {
    if (isMetabolismStep(nodesById[id])) hidden.add(id);
  });

  const columnZeroCandidates = columnZeroIdsFromPaths(displayPaths);
  columnZeroCandidates.forEach((id) => {
    if (visible.has(id) || args.inference.activeNodeIds.includes(id)) extraVisible.add(id);
  });

  const addDisplayEdge = (edge: CausalEdge, leftward = false) => {
    if (displayEdges.some((item) => item.id === edge.id)) return;
    displayEdges.push(edge);
    if (leftward) leftwardEdgeIds.push(edge.id);
  };

  activePaths.forEach((path) => {
    if (!path.isProdrug) return;
    const activeMetabolites = path.metabolites.filter((item) => item.activity === 'active' && item.nodeId);
    if (activeMetabolites.length === 0) return;

    const drugNodeId = `drug:${path.drugId}`;
    if (!visible.has(drugNodeId)) return;

    if (path.exposureNodeId && visible.has(path.exposureNodeId)) hidden.add(path.exposureNodeId);

    const metaboliteLines: CompactMetaboliteLine[] = [];
    const activeEdges = args.inference.activeEdgeIds
      .map((id) => args.inference.edgeResults[id]?.edge)
      .filter((edge): edge is CausalEdge => Boolean(edge));

    const drugName = drugs[path.drugId]?.name ?? path.drugId;
    const drugAbbreviation = drugs[path.drugId]?.abbreviation;
    displayGroups[drugNodeId] = {
      groupKey: `drug-identity:${path.drugId}`,
      groupName: drugName,
      groupAbbreviation: drugAbbreviation,
      groupOrder: 0,
      sectionLabel: 'Prodrug',
    };

    activeMetabolites.forEach((metabolite, metaboliteIndex) => {
      const metaboliteId = metabolite.nodeId!;
      extraVisible.add(metaboliteId);
      hidden.delete(metaboliteId);
      displayGroups[metaboliteId] = {
        groupKey: `drug-identity:${path.drugId}`,
        groupName: drugName,
        groupAbbreviation: drugAbbreviation,
        groupOrder: metaboliteIndex + 1,
        sectionLabel: activeMetabolites.length === 1 ? 'Active metabolite' : metabolite.name,
      };
      const targetEdges = outgoingTargets(metaboliteId, activeEdges, visible)
        .filter((edge) => !isMetabolismStep(nodesById[edge.to]));
      const targetNodeIds = Array.from(new Set(targetEdges.map((edge) => edge.to)));
      metaboliteLines.push({
        metaboliteName: metabolite.name,
        metaboliteNodeId: metaboliteId,
        targetNodeIds,
        targetNames: targetNodeIds.map((id) => nodeName(id, nodesById, drugs)),
      });
      deckPairs.push({ upperId: drugNodeId, lowerId: metaboliteId });
    });

    const finding = args.inference.metabolism?.findings.find(
      (item) => item.affectedDrugId === path.drugId && (item.enteredMainGraph || item.status === 'recorded' || item.status === 'unconfirmed'),
    );
    const extraLines: string[] = ['前藥'];
    if (metaboliteLines.length === 1) {
      extraLines.push(`下層：${metaboliteLines[0].metaboliteName}`);
    } else {
      metaboliteLines.forEach((line) => extraLines.push(`下層：${line.metaboliteName}`));
    }

    let ddiFindingId: string | undefined;
    let ddiLabelZh: string | undefined;
    if (finding && includeInteractions && finding.enteredMainGraph) {
      ddiFindingId = finding.id;
      const marker = finding.comparisonLabelZh;
      ddiLabelZh = `DDI ${marker}`;
      extraLines.push(ddiLabelZh);
      if (finding.comparison === 'weaker') {
        extraLines.push('活性代謝物較單用時減少');
      } else if (finding.comparison === 'stronger') {
        extraLines.push('活性代謝物較單用時增加');
      }
      extraLines.push('比較：單用，非基線 +／−');
    }

    compactCards[drugNodeId] = {
      drugId: path.drugId,
      isProdrug: true,
      metaboliteLines,
      extraLines,
      ddiFindingId,
      ddiLabelZh,
    };
  });

  displayPaths.forEach((path) => {
    path.metabolites.forEach((item) => {
      if (!item.nodeId) return;
      if (item.activity === 'active' && path.isProdrug) return;
      if (visible.has(item.nodeId) || extraVisible.has(item.nodeId)) hidden.add(item.nodeId);
    });
  });

  const hasOwnPharmacologicTarget = (drug: DrugDefinition | undefined, exposureId: string | undefined): boolean => {
    return (drug?.actions ?? []).some((action) => {
      const target = nodesById[action.targetNodeId];
      if (!target) return false;
      if (exposureId && action.targetNodeId === exposureId) return false;
      if (isMetabolismStep(target)) return false;
      if (columnZeroCandidates.has(action.targetNodeId)) return false;
      return visible.has(action.targetNodeId) || args.inference.activeNodeIds.includes(action.targetNodeId);
    });
  };

  args.drugIds.forEach((drugId) => {
    const drugNodeId = `drug:${drugId}`;
    if (!visible.has(drugNodeId)) return;
    const drugPaths = displayPaths.filter((path) => path.drugId === drugId);
    if (drugPaths.length === 0) return;

    drugPaths.forEach((path) => {
      const fromId = drugNodeId;
      const toId = path.enzymeOrProcessId;
      if (!columnZeroCandidates.has(toId)) return;
      const label = path.role === 'inhibitor' ? '抑制' : path.role === 'inducer' ? '誘導' : substrateRoleLabel(path);
      const verb: EdgeVerb = path.role === 'inhibitor' ? 'inhibit' : path.role === 'inducer' ? 'modulate' : substrateVerb(path);
      const direction: CausalEdge['direction'] =
        path.role === 'inhibitor' ? 'inhibit' : path.role === 'inducer' ? 'promote' : 'promote';
      addDisplayEdge(
        displayEdge({
          id: `display-edge:${path.id}:left`,
          from: fromId,
          to: toId,
          direction,
          verb,
          displayLabel: label,
          sourceId: path.sourceId,
          drugId,
          drugAbbreviation: drugs[drugId]?.abbreviation,
          tissue: nodesById[toId]?.site ?? 'Systemic',
          mechanismDetailZh: `${drugs[drugId]?.name ?? drugId} 自身${label} ${nodeName(toId, nodesById, drugs)}。此線只作主圖顯示，不新增推論邊。`,
        }),
        true,
      );

      if (path.role === 'substrate' && path.isProdrug) {
        path.metabolites
          .filter((item) => item.activity === 'active' && item.nodeId)
          .forEach((metabolite) => {
            addDisplayEdge(
              displayEdge({
                id: `display-edge:${path.id}:return:${metabolite.nodeId}`,
                from: toId,
                to: metabolite.nodeId!,
                direction: 'promote',
                verb: 'convert',
                displayLabel: '活化產物',
                sourceId: path.sourceId,
                tissue: nodesById[toId]?.site ?? 'Liver',
                mechanismDetailZh: `${nodeName(toId, nodesById, drugs)} 活化 ${drugs[drugId]?.name ?? drugId} 前藥，產物回到第 1 欄下層。活性代謝物不作用於該酶。`,
              }),
            );
          });
      }

      if (path.role === 'substrate' && path.renalRouteId && path.renalRouteId !== path.enzymeOrProcessId) {
        addDisplayEdge(
          displayEdge({
            id: `display-edge:${path.id}:renal`,
            from: path.enzymeOrProcessId,
            to: path.renalRouteId,
            direction: 'promote',
            verb: 'clear',
            displayLabel: '其後排除',
            sourceId: path.sourceId,
            tissue: nodesById[path.renalRouteId]?.site ?? 'Kidney',
            mechanismDetailZh: `${nodeName(path.enzymeOrProcessId, nodesById, drugs)} 產物其後可經 ${nodeName(path.renalRouteId, nodesById, drugs)} 排除。`,
          }),
        );
      }
    });

    const exposureId = drugPaths.find((path) => path.exposureNodeId)?.exposureNodeId;
    const drug = drugs[drugId];
    const ownPd = hasOwnPharmacologicTarget(drug, exposureId);
    if (exposureId && (visible.has(exposureId) || args.inference.activeNodeIds.includes(exposureId))) {
      if (ownPd || drugPaths.some((path) => path.isProdrug)) {
        hidden.add(exposureId);
      } else {
        hidden.add(exposureId);
        const state = args.inference.nodeResults[exposureId]?.state;
        const card = compactCards[drugNodeId] ?? {
          drugId,
          isProdrug: false,
          metaboliteLines: [],
          extraLines: [],
        };
        card.extraLines.push(state ? `原藥暴露 ${state}` : '原藥暴露');
        compactCards[drugNodeId] = card;
      }
    }
  });

  const columnZeroNodeIds = Array.from(columnZeroCandidates).filter(
    (id) => (visible.has(id) || extraVisible.has(id)) && !hidden.has(id) && nodesById[id],
  );
  const hasColumnZero = columnZeroNodeIds.length > 0;

  columnZeroNodeIds.forEach((id) => {
    const notes: string[] = [];
    displayPaths.forEach((path) => {
      const hits = path.enzymeOrProcessId === id || path.renalRouteId === id;
      if (!hits) return;
      if (path.renalRouteId === id && path.enzymeOrProcessId !== id) {
        notes.push(`${drugs[path.drugId]?.name ?? path.drugId} 經此排除`);
        return;
      }
      const line = processLineZh(path, drugs[path.drugId]?.name ?? path.drugId, includeInteractions);
      if (line) notes.push(line);
    });
    const uniqueNotes = Array.from(new Set(notes));
    nodeNotes[id] = {
      extraLines: uniqueNotes,
      processKind: processKindForNode(id, displayPaths),
    };
    const kind = nodeNotes[id].processKind;
    if (kind) {
      nodeColors[id] = {
        fillHex: METABOLISM_TYPE_COLORS[kind].fillHex,
        borderHex: METABOLISM_TYPE_COLORS[kind].borderHex,
      };
    }
  });

  const keptBase = args.visibleNodeIds.filter((id) => !hidden.has(id));
  const visibleNodeIds = Array.from(new Set([...keptBase, ...columnZeroNodeIds, ...extraVisible])).filter(
    (id) => !hidden.has(id) && (nodesById[id] || id.startsWith('drug:') || drugs[id]),
  );
  extraVisible.forEach((id) => {
    if (!visibleNodeIds.includes(id) && !hidden.has(id) && (nodesById[id] || args.inference.nodeResults[id])) {
      visibleNodeIds.push(id);
    }
  });

  visibleNodeIds.forEach((id) => {
    if (!hasColumnZero) return;
    if (columnZeroNodeIds.includes(id)) {
      displayLayerByNodeId[id] = 0;
      return;
    }
    if (id.startsWith('drug:') || deckPairs.some((pair) => pair.lowerId === id)) {
      displayLayerByNodeId[id] = 1;
      return;
    }
    const node = nodesById[id];
    if (!node) return;
    displayLayerByNodeId[id] = assignFiveColumnIndex(node) + 1;
  });

  const kept = new Set(visibleNodeIds);
  const keptEdges = visibleEdges.filter((edge) => {
    if (!kept.has(edge.from) || !kept.has(edge.to)) return false;
    if (columnZeroNodeIds.includes(edge.to) && edge.from.startsWith('drug:')) return false;
    if (columnZeroNodeIds.includes(edge.from) && isMetabolismStep(nodesById[edge.to])) return false;
    if (isMetabolismStep(nodesById[edge.from]) || isMetabolismStep(nodesById[edge.to])) return false;
    return true;
  });
  const compactVisibleEdges = [
    ...keptEdges,
    ...displayEdges.filter((edge) => kept.has(edge.from) && kept.has(edge.to)),
  ];

  const extraLineCounts: Record<string, number> = {};
  Object.entries(compactCards).forEach(([nodeId, card]) => {
    extraLineCounts[nodeId] = card.extraLines.reduce(
      (sum, line) => sum + wrapNodeText(line, 22).length,
      0,
    );
  });
  Object.entries(nodeNotes).forEach(([nodeId, note]) => {
    extraLineCounts[nodeId] = (extraLineCounts[nodeId] ?? 0) + note.extraLines.reduce(
      (sum, line) => sum + wrapNodeText(line, 22).length,
      0,
    );
  });

  return {
    visibleNodeIds,
    visibleEdges: compactVisibleEdges,
    hiddenNodeIds: Array.from(hidden),
    compactCards,
    extraLineCounts,
    displayEdgeIds: displayEdges.map((edge) => edge.id),
    nodeNotes,
    nodeColors,
    displayLayerByNodeId,
    columnZeroNodeIds,
    deckPairs,
    leftwardEdgeIds: leftwardEdgeIds.filter((id) => compactVisibleEdges.some((edge) => edge.id === id)),
    displayGroups,
  };
}

export function buildDdiDetailView(
  finding: DdiFinding,
  args: {
    inference: InferenceOutput;
    drugsCatalog?: Record<string, DrugDefinition>;
    nodesById?: Record<string, CausalNode>;
    paths?: MetabolismPath[];
  },
): DdiDetailView {
  const drugs = args.drugsCatalog ?? DRUG_MAP;
  const nodesById = args.nodesById ?? NODE_MAP;
  const paths = args.paths ?? METABOLISM_PATHS;
  const perpetrator = drugs[finding.perpetratorDrugId];
  const affected = drugs[finding.affectedDrugId];
  const enzymeName = nodeName(finding.enzymeOrProcessId, nodesById, drugs);
  const perpetratorPath = paths.find(
    (path) =>
      path.drugId === finding.perpetratorDrugId &&
      path.enzymeOrProcessId === finding.enzymeOrProcessId &&
      (path.role === 'inhibitor' || path.role === 'inducer'),
  );
  const substratePath = paths.find(
    (path) =>
      path.drugId === finding.affectedDrugId &&
      path.enzymeOrProcessId === finding.enzymeOrProcessId &&
      path.role === 'substrate',
  );

  const mechanismStepsZh: string[] = [];
  if (perpetratorPath?.role === 'inhibitor') {
    mechanismStepsZh.push(`${perpetrator?.name ?? finding.perpetratorDrugId} 抑制 ${enzymeName}`);
  } else if (perpetratorPath?.role === 'inducer') {
    mechanismStepsZh.push(`${perpetrator?.name ?? finding.perpetratorDrugId} 誘導 ${enzymeName}`);
  } else {
    mechanismStepsZh.push(finding.mechanismZh);
  }

  if (substratePath?.reactionKind === 'activation') {
    if (finding.comparison === 'weaker' || finding.effectOnExposure === 'decrease') {
      mechanismStepsZh.push(`→ ${affected?.name ?? finding.affectedDrugId} 活化減少`);
      mechanismStepsZh.push('→ 活性代謝物生成減少');
    } else if (finding.comparison === 'stronger' || finding.effectOnExposure === 'increase') {
      mechanismStepsZh.push(`→ ${affected?.name ?? finding.affectedDrugId} 活化增加`);
      mechanismStepsZh.push('→ 活性代謝物生成增加');
    } else {
      mechanismStepsZh.push(`→ ${affected?.name ?? finding.affectedDrugId} 活化改變未能判定`);
    }
  } else if (substratePath) {
    mechanismStepsZh.push(`→ 受影響實體：${finding.affectedEntity === 'parent' ? '原藥' : finding.affectedEntity ?? '未標明'}`);
  }

  const processNotesZh: string[] = [];
  if (substratePath?.stepNodeId) {
    processNotesZh.push(`過程節點（只在此詳細說明出現）：${nodeName(substratePath.stepNodeId, nodesById, drugs)}`);
  }
  paths
    .filter((path) => path.drugId === finding.perpetratorDrugId && path.stepNodeId)
    .forEach((path) => {
      processNotesZh.push(`作用藥自身過程：${nodeName(path.stepNodeId!, nodesById, drugs)}`);
    });
  if (substratePath?.metabolites.some((item) => item.activity === 'active')) {
    substratePath.metabolites
      .filter((item) => item.activity === 'active')
      .forEach((item) => {
        processNotesZh.push(`活性代謝物：${item.name}${item.nodeId ? `（${nodeName(item.nodeId, nodesById, drugs)}）` : ''}`);
      });
  }

  return {
    findingId: finding.id,
    titleZh: `${finding.status === 'recorded' ? '已記錄交互' : finding.status === 'unconfirmed' ? '未確認' : '未記錄'} · ${finding.comparisonLabelZh}`,
    mechanismStepsZh,
    processNotesZh,
    comparisonBaselineZh: `DDI「${comparisonLabelZh(finding.comparison)}」是相對不含 ${perpetrator?.name ?? finding.perpetratorDrugId}、也就是相對 ${affected?.name ?? finding.affectedDrugId} 單用或去掉作用藥後的比較。主圖 +／− 仍是相對所選情境基線。抑制變弱不是轉為促進，也不是逆轉。`,
    sourceTitles: finding.sourceIds.map((id) => SOURCE_MAP[id]?.title ?? id),
    uncertaintyZh: finding.uncertaintyZh ?? finding.unjudgedReasonZh,
    limitsZh: finding.limitsZh,
    conditionsZh: finding.conditionsZh,
    enteredMainGraph: finding.enteredMainGraph,
  };
}
