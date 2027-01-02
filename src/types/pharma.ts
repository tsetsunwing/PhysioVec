export type QualitativeState = '+' | '0' | '−' | 'undetermined';
export type CalculationMode = 'primary' | 'full';

export type NodeClass =
  | 'drug'
  | 'cytokine/ligand'
  | 'gpcr'
  | 'channel'
  | 'catalytic receptor'
  | 'transporter'
  | 'enzyme'
  | 'kinase'
  | 'nuclear'
  | 'mediator'
  | 'variable'
  | 'process'
  | 'downstream'
  | 'physiology'
  | 'endpoint';

export type EdgeVerb =
  | 'agonise'
  | 'antagonise'
  | 'activate'
  | 'inhibit'
  | 'block'
  | 'open'
  | 'modulate'
  | 'synthesise'
  | 'degrade'
  | 'clear'
  | 'convert'
  | 'release'
  | 'transport'
  | 'signal'
  | 'regulate'
  | 'express';

export type EdgeDirection = 'promote' | 'inhibit' | 'undetermined';

export type OrganSystem =
  | 'cardiovascular'
  | 'respiratory'
  | 'renal'
  | 'cns'
  | 'gi'
  | 'metabolic';

export type ReviewStatus = 'verified' | 'unverified' | 'insufficient';

export type ExternalEvidenceStatus =
  | 'pending'
  | 'supported'
  | 'partially-supported'
  | 'insufficient'
  | 'conflicting';

export interface ExternalEvidenceCitation {
  sourceName: string;
  versionOrDate: string;
  recordOrSection: string;
  url: string;
}

export interface ExternalEvidenceRecord {
  status: ExternalEvidenceStatus;
  citations: ExternalEvidenceCitation[];
  supportsZh: string;
  limitationsZh: string;
  lastCheckedDate?: string;
}

export type ContextValue =
  | 'present'
  | 'absent'
  | 'normal'
  | 'depleted'
  | 'reduced'
  | 'attenuated'
  | 'unknown';

export interface ContextState {
  asthma: 'present' | 'absent' | 'unknown';
  volume: 'normal' | 'depleted' | 'unknown';
  nsaidSensitivity: 'present' | 'absent' | 'unknown';
  renalBaseline: 'normal' | 'reduced' | 'unknown';
  diabetes: 'present' | 'absent' | 'unknown';
  baroreflex: 'normal' | 'attenuated' | 'unknown';
  copd: 'present' | 'absent' | 'unknown';
}

export interface ContextCategoryMeta {
  key: keyof ContextState;
  label: string;
  labelZh: string;
  descriptionZh: string;
  options: Array<{
    value: string;
    label: string;
    labelZh: string;
  }>;
  defaultAssumption: string;
}

export interface SourceReference {
  id: string;
  database: 'ChEMBL' | 'BindingDB' | 'DrugBank' | 'PrimeKG' | 'Curated Literature';
  title: string;
  version: string;
  accession?: string;
  species?: string;
  assayType?: string;
  license: string;
  reviewStatus: ReviewStatus;
  notesZh: string;
  url?: string;
  requiresNetwork: boolean;
}

export interface CausalNode {
  id: string;
  name: string;
  abbreviation: string | null;
  nodeClass: NodeClass;
  /** Specific pharmacological class shown on drug nodes instead of generic "drug". */
  drugClass?: string;
  site: string;
  systems: OrganSystem[];
  sourceId: string;
  reviewStatus: ReviewStatus;
  descriptionZh: string;
  /** Visual grouping key for the same target expressed in distinct tissues. */
  groupKey?: string;
  /** Shared outer box header label for multi-tissue target groups. */
  groupName?: string;
  groupAbbreviation?: string | null;
  /** Optional tissue ordering inside a multi-tissue group box. */
  groupOrder?: number;
  /** Optional short role note for clinical endpoints (risk vs physiology). */
  kind?: 'mechanism' | 'physiology' | 'endpoint';
  /** Optional baseline qualitative context note. */
  baselineNoteZh?: string;
  /** Optional rule for multi-input combination conflicts. */
  conflictRule?:
    | 'strict'
    | 'gfr-triad'
    | 'baroreflex-beta1'
    | 'baroreflex-bp'
    | 'endpoint-risk'
    | 'activation-step'
    | 'clearance-step';
  /** Preferred visual column hint for readability only (topology still governs layers). */
  layerHint?: number;
  /** Optional explicit 5-column role hint for nodes whose visual column differs from generic nodeClass (e.g. downstream receptors AT1/MR). */
  columnRole?: 'drug' | 'target' | 'mediator_receptor' | 'physiology' | 'endpoint';
  /** Optional context-specific qualitative explanation notes keyed by ContextState field and value (replaces hardcoded ID switches). */
  contextNotes?: Partial<Record<keyof ContextState, Partial<Record<ContextValue, string>>>>;
  /** If true, this endpoint represents a clinical risk rather than a physiological variable. */
  isClinicalRisk?: boolean;
  /**
   * Hypothesis chains stay distinguishable for a later dashed outline.
   * Omitted or 'accepted' means the node is not hypothesis-only.
   */
  evidenceKind?: 'accepted' | 'hypothesis';
  /** Action-site class. 'others' is outside receptor, enzyme, transporter, channel, and pool. */
  actionSiteClass?: 'receptor' | 'enzyme' | 'transporter' | 'channel' | 'pool' | 'others';
  /**
   * When a reached node belongs to this pathway group, the graph also shows the
   * other recorded nodes in the same group. Calculation still starts from the drug.
   */
  pathwayGroup?: string;
}

export interface CausalEdge {
  id: string;
  from: string;
  to: string;
  direction: EdgeDirection;
  verb: EdgeVerb;
  isFeedback: boolean;
  tissue: string;
  sourceId: string;
  reviewStatus: ReviewStatus;
  /** Per-edge external literature/label/database audit record (distinct from internal reviewStatus). */
  externalEvidence?: ExternalEvidenceRecord;
  /** Optional raw action vocabulary from ChEMBL or primary source. */
  rawActionType?: string;
  mechanismDetailZh: string;
  /** Optional condition gating or qualifying this edge under scenario contexts. */
  condition?: {
    contextKey: keyof ContextState;
    allowedValues: string[];
    unmetBehavior: 'inactive' | 'undetermined';
    noteZh: string;
  };
  /** Optional flag indicating whether this edge originates from a drug action vector. */
  drugId?: string;
  drugAbbreviation?: string;
  /** If true, marks insufficient evidence even if candidate link exists. */
  uncertaintyNoteZh?: string;
  /** Optional flag for substrate-enzyme co-factor style notes (avoids double-counting). */
  reactionRole?: 'enzyme' | 'substrate' | 'cofactor' | 'signal';
  /** Optional semantic priority for specific validated qualitative triad rules (not numeric weights). */
  isPrimaryDriver?: boolean;
  /** For feedback bypass routing preference. */
  feedbackLane?: 'top' | 'bottom';
  /** When true, both '+' and '−' deviations from baseline promote '+' (0 stays 0, mixed '?' stays '?'). */
  anyDeviationPromotes?: boolean;
  /**
   * When true, a rising source limits the magnitude of the target change.
   * This input is not combined as an opposing direction, so a directional '+' or '−' is kept
   * and marked as a limited change instead of becoming '?'.
   */
  limitsMagnitude?: boolean;
  /**
   * When true, this edge clears a raised exogenous pool back toward baseline.
   * An unraised pool is not pushed below baseline. No partner drug is named.
   */
  neutralizesRaisedPool?: boolean;
  /** Optional main-graph label. Used for Column 0 metabolism roles without changing stored verbs. */
  displayLabel?: string;
}

export interface DrugTargetAction {
  targetNodeId: string;
  direction: EdgeDirection;
  verb: EdgeVerb;
  rawActionType: string;
  sourceDatabase: 'ChEMBL' | 'BindingDB' | 'DrugBank' | 'Curated Literature';
  sourceId: string;
  reviewStatus: ReviewStatus;
  /** Per-edge external literature/label/database audit record (distinct from internal reviewStatus). */
  externalEvidence?: ExternalEvidenceRecord;
  mechanismNoteZh: string;
  /** Retained reference metadata ONLY — never converted to dose effects in v1. */
  referenceAffinity?: {
    metric: 'Ki' | 'IC50' | 'EC50' | 'Kd';
    value: number;
    unit: 'nM' | 'µM';
    species: string;
    assayType: string;
    noteZh: string;
  };
  uncertaintyNoteZh?: string;
  /** If target only applies cleanly under certain context, mark here. */
  contextCondition?: CausalEdge['condition'];
}

export interface DrugDefinition {
  id: string;
  name: string;
  abbreviation: string;
  drugClass: string;
  drugClassZh: string;
  isClassRepresentative?: boolean;
  representativeOf?: string;
  descriptionZh: string;
  systems: OrganSystem[];
  sourceId: string;
  reviewStatus: ReviewStatus;
  actions: DrugTargetAction[];
  /** Preserved pharmacokinetic metadata for future phases (NOT used in v1 calculations). */
  referencePk?: {
    halfLifeHours?: string;
    oralBioavailability?: string;
    primaryElimination?: string;
    noteZh: string;
  };
}

export interface InputContribution {
  edgeId: string;
  fromNodeId: string;
  fromNodeLabel: string;
  fromState: QualitativeState;
  edgeDirection: EdgeDirection;
  verb: EdgeVerb;
  isFeedback: boolean;
  impliedEffect: QualitativeState;
  reasonZh: string;
  drugAbbreviation?: string;
  drugId?: string;
  reviewStatus: ReviewStatus;
  externalEvidenceStatus?: ExternalEvidenceStatus;
  conditionMet: boolean;
  /** True when this input limits magnitude rather than contributing a direction. */
  limitsMagnitude?: boolean;
}

export interface DerivedNodeResult {
  nodeId: string;
  state: QualitativeState;
  /** Model direction calculated without feedback edges; not a net clinical prediction. */
  feedforwardState: QualitativeState;
  /**
   * True when a directional '+' or '−' is kept, but an active magnitude-limit input
   * marks the change as smaller. Distinct from mixed '?'.
   */
  limitedChange?: boolean;
  isDirectTarget: boolean;
  targetedByDrugs: string[];
  /** Context starting-point adjustment description (never a numeric value). */
  contextShiftZh?: string;
  baselineAssumptionNoteZh?: string;
  contributions: InputContribution[];
  reasonZh: string;
  uncertaintyReasonsZh: string[];
  hasUnverifiedEvidence: boolean;
  /** True only when active, reachable upstream nodes or edges feeding this result are unverified or insufficient. */
  hasUnverifiedInputDependency: boolean;
  /** True only when active, reachable upstream nodes or edges feeding this result have insufficient reviewStatus. */
  hasInsufficientInputDependency: boolean;
  hasFeedbackInfluence: boolean;
}

export type ConditionEvaluationStatus =
  | 'unconditional'
  | 'met'
  | 'unknown'
  | 'unmet-inactive'
  | 'unmet-undetermined';

export interface DerivedEdgeResult {
  edgeId: string;
  edge: CausalEdge;
  active: boolean;
  sourceState: QualitativeState;
  transmittedEffect: QualitativeState;
  conditionMet: boolean;
  conditionStatus: ConditionEvaluationStatus;
  externalEvidenceStatus: ExternalEvidenceStatus;
  externalEvidence?: ExternalEvidenceRecord;
  reasonZh: string;
}

export interface InferenceOutput {
  calculationMode: CalculationMode;
  nodeResults: Record<string, DerivedNodeResult>;
  edgeResults: Record<string, DerivedEdgeResult>;
  activeNodeIds: string[];
  activeEdgeIds: string[];
  feedbackCyclesDetected: string[][];
  defaultsUsedZh: string[];
  hasUnverifiedLinks: boolean;
  warningsZh: string[];
  layoutNoteZh?: string;
  /** Qualitative metabolism / DDI layer. Absent only on legacy callers that bypass the engine. */
  metabolism?: MetabolismInferenceResult;
}

export type MetabolismRole = 'substrate' | 'inhibitor' | 'inducer';
export type MetabolismProcessKind = 'cyp' | 'non-cyp' | 'transporter' | 'renal';
export type MetabolismReactionKind = 'activation' | 'clearance' | 'transport' | 'excretion' | 'unknown';
export type MetaboliteActivity = 'active' | 'inactive' | 'unknown';
export type AffectedEntity = 'parent' | 'prodrug' | 'active-metabolite';
export type ExposureEffect = 'increase' | 'decrease' | 'unknown';
export type DdiEvidenceStatus = 'recorded' | 'unconfirmed' | 'unrecorded';
export type ComparisonMarker = 'stronger' | 'weaker' | 'similar' | 'unknown';

export interface MetabolismMetabolite {
  name: string;
  activity: MetaboliteActivity;
  nodeId?: string;
}

/** One drug's own metabolism, transport, or excretion role. Does not name another drug. */
export interface MetabolismPath {
  id: string;
  drugId: string;
  parentName: string;
  processKind: MetabolismProcessKind;
  enzymeOrProcessId: string;
  role: MetabolismRole;
  reactionKind: MetabolismReactionKind;
  isProdrug: boolean;
  metabolites: MetabolismMetabolite[];
  exposureNodeId: string;
  stepNodeId?: string;
  excretionRoute?: string;
  renalRouteId?: string;
  transporterIds?: string[];
  sourceId: string;
  evidenceType: string;
  reviewStatus: ReviewStatus;
  limitsZh: string;
  uncertaintyNoteZh: string;
}

/**
 * Known-interaction evidence gate. May name the perpetrator and the affected drug.
 * The record does not itself change node states.
 */
export interface DdiRecord {
  id: string;
  perpetratorDrugId: string;
  affectedDrugId: string;
  enzymeOrProcessId: string;
  affectedEntity: AffectedEntity;
  effectOnExposure: ExposureEffect;
  pharmacodynamicEffect?: string;
  conditionsZh: string;
  limitsZh: string;
  uncertaintyZh: string;
  sourceId: string;
  sourceUrl?: string;
  versionOrDate: string;
  reviewStatus: ReviewStatus;
  mayEnterMainGraph: boolean;
}

export interface DdiFinding {
  id: string;
  status: DdiEvidenceStatus;
  perpetratorDrugId: string;
  affectedDrugId: string;
  enzymeOrProcessId: string;
  affectedEntity?: AffectedEntity;
  mechanismZh: string;
  statusSentenceZh: string;
  effectOnExposure: ExposureEffect;
  pharmacodynamicEffectZh?: string;
  comparison: ComparisonMarker;
  comparisonLabelZh: string;
  enteredMainGraph: boolean;
  unjudgedReasonZh?: string;
  conditionsZh?: string;
  limitsZh?: string;
  uncertaintyZh?: string;
  sourceIds: string[];
  recordId?: string;
  reviewStatus: ReviewStatus;
}

export interface DdiComparisonRow {
  nodeId: string;
  marker: ComparisonMarker;
  labelZh: string;
  baselineStateWithPerpetrator: QualitativeState;
  baselineStateWithoutPerpetrator: QualitativeState;
  noteZh: string;
}

export interface MetabolismInferenceResult {
  qualitativeOnly: true;
  includeMetabolismInteractions: boolean;
  paths: MetabolismPath[];
  findings: DdiFinding[];
  comparisons: DdiComparisonRow[];
  nodeMarkers: Record<string, { marker: ComparisonMarker; labelZh: string; findingId: string }>;
  unrecordedNoteZh: string;
  disclaimerZh: string;
}

export interface CatalogEntry {
  id: string;
  system: OrganSystem;
  kind: 'physiology' | 'endpoint';
  nameEn: string;
  nameZh: string;
  nodeId?: string;
  supportStatus: 'supported' | 'unverified' | 'insufficient';
  noteZh: string;
  sourceId?: string;
  isExtendedCandidate?: boolean;
}

export interface ValidationCase {
  id: string;
  title: string;
  titleZh: string;
  summaryZh: string;
  drugIds: string[];
  context: ContextState;
  compareContext?: ContextState;
  compareLabelZh?: string;
  primaryEndpointId?: string;
  requiredNodeIds: string[];
  expectedDirections: Array<{
    nodeId: string;
    expected: QualitativeState | QualitativeState[];
    contextMatch: 'primary' | 'compare';
    rationaleZh: string;
  }>;
  acceptableUncertaintyZh: string;
  doNotAssumeZh: string;
  sourceIds: string[];
  isPriorityCase: boolean;
  contextPendingNoteZh?: string;
}

export interface WorkspaceTab {
  id: string;
  label: string;
  drugIds: string[];
  context: ContextState;
  presetCaseId?: string;
  /** Which endpoint(s) the user selected; 'all' means full view. */
  selectedEndpointId: string | 'all';
  /** Col 4/5 node IDs manually hidden by the user (propagates rightward only, keeps Col 2-3 mechanisms). */
  hiddenNodeIds: string[];
  /** Col 4/5 node IDs isolated via "僅顯示此分支" (UNION of isolated branches; empty = all branches). */
  isolatedBranchIds: string[];
  /** @deprecated Legacy field kept optional only for safe localStorage migration. */
  focusedNodeIds?: string[];
  selectedSystemFilter: OrganSystem | 'all';
  searchQuery: string;
  showSecondaryEndpoints: boolean;
  /** Optional explicit assumptions banner toggle. */
  assumptionsNoteZh?: string;
}

export interface DisplaySettings {
  showEdgeLabels: boolean;
  showFeedbackEdges: boolean;
  highlightUnverified: boolean;
  compactResults: boolean;
}

export interface LayoutNodeBox {
  id: string;
  isGroup: boolean;
  groupKey?: string;
  title: string;
  abbreviation: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  layer: number;
  /** For regular nodes, 1 entry; for multi-tissue nodes, >= 2 entries. */
  members: Array<{
    nodeId: string;
    node: CausalNode;
    yOffset: number;
    height: number;
    /** Display-only location label, such as Prodrug or Active metabolite. */
    sectionLabel?: string;
  }>;
}

export interface LayoutPoint {
  x: number;
  y: number;
}

export interface LayoutEdgeBridge {
  x: number;
  y: number;
}

export interface LayoutEdgePath {
  edgeId: string;
  edge: CausalEdge;
  fromNodeId: string;
  toNodeId: string;
  fromBoxId: string;
  toBoxId: string;
  fromPort: LayoutPoint;
  toPort: LayoutPoint;
  points: LayoutPoint[];
  pathD: string;
  labelPoint: LayoutPoint;
  bridges?: LayoutEdgeBridge[];
  isFeedback: boolean;
}

export interface LayoutGraph {
  width: number;
  height: number;
  titleY: number;
  contentTopY: number;
  legendY: number;
  boxes: LayoutNodeBox[];
  edges: LayoutEdgePath[];
  nodeToBox: Record<string, { boxId: string; memberY: number; memberHeight: number }>;
  layerHeaders: Array<{ layer: number; label: string; x: number; width: number }>;
  error: string | null;
  validationIssues: string[];
}
