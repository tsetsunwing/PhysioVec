import { getDerivedEvidenceLabelZh } from '../data/constants';
import { SOURCE_MAP } from '../data/sources';
import { DRUG_MAP } from '../data/drugs';
import {
  CausalNode,
  ContextState,
  DrugDefinition,
  InferenceOutput,
  LayoutGraph,
  SourceReference,
  WorkspaceTab,
} from '../types/pharma';
import { resolveNodeDefinition } from './inference';

export interface ExportBundle {
  schemaVersion: string;
  exportedAt: string;
  modelVersion: string;
  tabLabel: string;
  viewMeta: {
    viewMode: 'complete' | 'partial';
    calculationMode: 'primary' | 'full';
    calculationModeNoteZh: string;
    isPartialView: boolean;
    hiddenNodeIds: string[];
    isolatedBranchIds: string[];
    isolatedBranchNames: string[];
    hiddenNodeCount: number;
    hiddenEdgeCount: number;
    noteZh: string;
  };
  inputs: {
    drugs: Array<{
      id: string;
      name: string;
      abbreviation: string;
      drugClass: string;
      isClassRepresentative?: boolean;
      representativeOf?: string;
      reviewStatus: string;
      sourceId: string;
    }>;
    context: ContextState;
    endpointFilter: string;
    systemFilter: string;
    defaultsUsedZh: string[];
  };
  results: {
    physiology: Array<{
      id: string;
      name: string;
      abbreviation: string | null;
      site: string;
      state: string;
      feedforwardState: string;
      limitedChange: boolean;
      reviewStatus: string;
      internalReviewStatus: string;
      hasUnverifiedEvidence: boolean;
      hasUnverifiedInputDependency: boolean;
      hasInsufficientInputDependency: boolean;
      evidenceLabelZh: string | null;
      reasonZh: string;
      contextShiftZh?: string;
      uncertaintyReasonsZh: string[];
    }>;
    endpoints: Array<{
      id: string;
      name: string;
      abbreviation: string | null;
      site: string;
      state: string;
      feedforwardState: string;
      limitedChange: boolean;
      reviewStatus: string;
      internalReviewStatus: string;
      hasUnverifiedEvidence: boolean;
      hasUnverifiedInputDependency: boolean;
      hasInsufficientInputDependency: boolean;
      evidenceLabelZh: string | null;
      reasonZh: string;
      contextShiftZh?: string;
      uncertaintyReasonsZh: string[];
    }>;
    edges: Array<{
      id: string;
      from: string;
      to: string;
      verb: string;
      direction: string;
      isFeedback: boolean;
      tissue: string;
      rawActionType?: string;
      reviewStatus: string;
      internalReviewStatus: string;
      conditionStatus: string;
      conditionReasonZh: string;
      sourceId: string;
      transmittedEffect: string;
      mechanismDetailZh: string;
    }>;
  };
  sources: Array<{
    id: string;
    database: string;
    title: string;
    version: string;
    license: string;
    reviewStatus: string;
    requiresNetwork: boolean;
    notesZh: string;
  }>;
  warningsZh: string[];
  layoutMeta: {
    width: number;
    height: number;
    nodeBoxCount: number;
    edgeCount: number;
    validationIssues: string[];
  };
  disclaimerZh: string;
  metabolismDdi?: InferenceOutput['metabolism'];
}

export interface BuildExportBundleOptions {
  viewMode?: 'complete' | 'partial';
  hiddenNodeIds?: string[];
  isolatedBranchIds?: string[];
  visibleNodeIds?: string[];
  visibleEdgeIds?: string[];
  hiddenNodeCount?: number;
  hiddenEdgeCount?: number;
  drugsCatalog?: Record<string, DrugDefinition>;
  nodesCatalog?: CausalNode[];
  sourcesCatalog?: Record<string, SourceReference>;
}

export function buildExportBundle(
  tab: WorkspaceTab,
  inference: InferenceOutput,
  layout: LayoutGraph,
  options: BuildExportBundleOptions = {},
): ExportBundle {
  const {
    viewMode = 'complete',
    hiddenNodeIds = [],
    isolatedBranchIds = [],
    visibleNodeIds,
    visibleEdgeIds,
    hiddenNodeCount = 0,
    hiddenEdgeCount = 0,
    drugsCatalog = DRUG_MAP,
    nodesCatalog,
    sourcesCatalog = SOURCE_MAP,
  } = options;
  const isPartialView =
    viewMode === 'partial' && (hiddenNodeIds.length > 0 || isolatedBranchIds.length > 0 || hiddenNodeCount > 0);
  const nodeIdsToExport = visibleNodeIds ?? inference.activeNodeIds;
  const edgeIdsToExport = visibleEdgeIds ?? inference.activeEdgeIds;

  const isolatedBranchNames = isolatedBranchIds
    .map((id) => resolveNodeDefinition(id, drugsCatalog, nodesCatalog)?.name ?? id);

  const usedSourceIds = new Set<string>();
  const drugs = tab.drugIds
    .map((id) => drugsCatalog[id])
    .filter(Boolean)
    .map((d) => {
      usedSourceIds.add(d.sourceId);
      return {
        id: d.id,
        name: d.name,
        abbreviation: d.abbreviation,
        drugClass: d.drugClass,
        isClassRepresentative: d.isClassRepresentative,
        representativeOf: d.representativeOf,
        reviewStatus: d.reviewStatus,
        sourceId: d.sourceId,
      };
    });

  const physiology: ExportBundle['results']['physiology'] = [];
  const endpoints: ExportBundle['results']['endpoints'] = [];

  nodeIdsToExport.forEach((id) => {
    const def = resolveNodeDefinition(id, drugsCatalog, nodesCatalog);
    const res = inference.nodeResults[id];
    if (!def || !res || def.nodeClass === 'drug') return;
    usedSourceIds.add(def.sourceId);
    const entry = {
      id: def.id,
      name: def.name,
      abbreviation: def.abbreviation,
      site: def.site,
      state: res.state,
      feedforwardState: res.feedforwardState,
      limitedChange: Boolean(res.limitedChange),
      reviewStatus: def.reviewStatus,
      internalReviewStatus: def.reviewStatus,
      hasUnverifiedEvidence: res.hasUnverifiedEvidence,
      hasUnverifiedInputDependency: res.hasUnverifiedInputDependency,
      hasInsufficientInputDependency: res.hasInsufficientInputDependency,
      evidenceLabelZh: getDerivedEvidenceLabelZh(
        def.reviewStatus,
        res.hasUnverifiedInputDependency,
        res.hasInsufficientInputDependency,
      ),
      reasonZh: res.reasonZh,
      contextShiftZh: res.contextShiftZh,
      uncertaintyReasonsZh: res.uncertaintyReasonsZh,
    };
    if (def.kind === 'endpoint') {
      endpoints.push(entry);
    } else if (def.kind === 'physiology') {
      physiology.push(entry);
    }
  });

  const edges = edgeIdsToExport
    .map((id) => inference.edgeResults[id])
    .filter(Boolean)
    .map((er) => {
      usedSourceIds.add(er.edge.sourceId);
      return {
        id: er.edge.id,
        from: er.edge.from,
        to: er.edge.to,
        verb: er.edge.verb,
        direction: er.edge.direction,
        isFeedback: er.edge.isFeedback,
        tissue: er.edge.tissue,
        rawActionType: er.edge.rawActionType,
        reviewStatus: er.edge.reviewStatus,
        internalReviewStatus: er.edge.reviewStatus,
        conditionStatus: er.conditionStatus,
        conditionReasonZh: er.reasonZh,
        sourceId: er.edge.sourceId,
        transmittedEffect: er.transmittedEffect,
        mechanismDetailZh: er.edge.mechanismDetailZh,
      };
    });

  const sources = Array.from(usedSourceIds)
    .map((sid) => sourcesCatalog[sid])
    .filter(Boolean)
    .map((s) => ({
      id: s.id,
      database: s.database,
      title: s.title,
      version: s.version,
      license: s.license,
      reviewStatus: s.reviewStatus,
      requiresNetwork: s.requiresNetwork,
      notesZh: s.notesZh,
    }));

  return {
    schemaVersion: '1.1',
    exportedAt: new Date().toISOString(),
    modelVersion: 'PhysioVec v0.1 (qualitative)',
    tabLabel: tab.label,
    viewMeta: {
      viewMode: isPartialView ? 'partial' : 'complete',
      calculationMode: inference.calculationMode,
      calculationModeNoteZh: inference.calculationMode === 'primary'
        ? 'Main pathway: feedback not calculated, not the net result including feedback.'
        : 'Complete result: Counted toward enabled feedback paths in the model.',
      isPartialView,
      hiddenNodeIds: isPartialView ? hiddenNodeIds : [],
      isolatedBranchIds: isPartialView ? isolatedBranchIds : [],
      isolatedBranchNames: isPartialView ? isolatedBranchNames : [],
      hiddenNodeCount: isPartialView ? hiddenNodeCount : 0,
      hiddenEdgeCount: isPartialView ? hiddenEdgeCount : 0,
      noteZh: isPartialView
        ? `Partial view: ${hiddenNodeCount} active node(s) and ${hiddenEdgeCount} edge(s) hidden${
            isolatedBranchNames.length > 0 ? `; isolated branch: ${isolatedBranchNames.join(', ')}` : ''
          }. This export is not a complete mechanism explanation. A pathway that is not shown does not mean there is no risk.`
        : inference.calculationMode === 'primary'
          ? 'All paths in current mode: excludes feedback calculation and does not represent total sums including feedback.'
          : 'Complete pathway map: Includes all derived active nodes and connections under the current drug combination and context.',
    },
    inputs: {
      drugs,
      context: tab.context,
      endpointFilter:
        isPartialView && isolatedBranchIds.length > 0
          ? isolatedBranchIds.join(',')
          : tab.selectedEndpointId,
      systemFilter: tab.selectedSystemFilter,
      defaultsUsedZh: inference.defaultsUsedZh,
    },
    results: {
      physiology,
      endpoints,
      edges,
    },
    sources,
    warningsZh: inference.warningsZh,
    layoutMeta: {
      width: layout.width,
      height: layout.height,
      nodeBoxCount: layout.boxes.length,
      edgeCount: layout.edges.length,
      validationIssues: layout.validationIssues,
    },
    disclaimerZh:
      'Version 1 provides only qualitative directional derivation relative to the selected scenario baseline, excluding dose-dependency or real clinical values, and does not constitute personalized clinical prediction or treatment recommendations; uncovered risks do not equal no risk. Metabolism and interactions are also qualitative only, excluding concentration, dose, effect size, time course, organ function, or genotype.',
    metabolismDdi: inference.metabolism,
  };
}

export function triggerDownloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function exportSvgElementAsSvg(svgEl: SVGSVGElement, filename: string): void {
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  const vb = svgEl.viewBox.baseVal;
  const w = vb && vb.width > 0 ? vb.width : Number(svgEl.getAttribute('width')) || 1200;
  const h = vb && vb.height > 0 ? vb.height : Number(svgEl.getAttribute('height')) || 800;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(w));
  clone.setAttribute('height', String(h));
  const serialized = new XMLSerializer().serializeToString(clone);
  const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
  triggerDownloadBlob(blob, filename);
}

export async function exportSvgElementAsPng(
  svgEl: SVGSVGElement,
  filename: string,
  scale = 2,
): Promise<void> {
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  const vb = svgEl.viewBox.baseVal;
  const w = vb && vb.width > 0 ? vb.width : Number(svgEl.getAttribute('width')) || 1200;
  const h = vb && vb.height > 0 ? vb.height : Number(svgEl.getAttribute('height')) || 800;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(w));
  clone.setAttribute('height', String(h));

  const serialized = new XMLSerializer().serializeToString(clone);
  const svgBlob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Unable to convert pathway map to PNG image.'));
      i.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(w * scale);
    canvas.height = Math.ceil(h * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Browser does not support Canvas export.');
    ctx.fillStyle = '#FFFDF9';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, w, h);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => {
        if (b) resolve(b);
        else reject(new Error('Failed to generate PNG file.'));
      }, 'image/png');
    });
    triggerDownloadBlob(pngBlob, filename);
  } finally {
    URL.revokeObjectURL(url);
  }
}
