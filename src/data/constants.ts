import {
  ContextCategoryMeta,
  EdgeVerb,
  ExternalEvidenceStatus,
  NodeClass,
  OrganSystem,
  QualitativeState,
} from '../types/pharma';

export const APP_PALETTE = {
  pageBg: '#F9F5F0',
  canvasBg: '#FFFDF9',
  textPrimary: '#2B2118',
  textSecondary: '#6B5B4D',
  border: '#EBE3D8',
  accent: '#F2A679',
  accentSoft: '#FDEEE4',
  accentText: '#7A3B17',
  caution: '#E59A3C',
  cautionSoft: '#FDF3E3',
  cautionText: '#8A5311',
  majorAlert: '#D95B43',
  majorAlertSoft: '#FDECE8',
  promote: '#15803D',
  inhibit: '#B91C1C',
  // Aliases kept for shared components
  primary: '#2B2118',
  primarySoft: '#FDEEE4',
  warnBg: '#FDF3E3',
  warnText: '#8A5311',
} as const;

/** Super light Column 5 card fills. Unclassified endpoints keep the default card fill. */
export const ENDPOINT_CARD_FILLS = {
  risk: '#FDF4F3',
  benefit: '#F4FAF6',
} as const;

export function getEndpointCardFillHex(
  node: { kind?: string; nodeClass?: string; isClinicalRisk?: boolean },
  currentFillHex: string,
): string {
  if (node.kind !== 'endpoint' && node.nodeClass !== 'endpoint') return currentFillHex;
  if (node.isClinicalRisk === true) return ENDPOINT_CARD_FILLS.risk;
  if (node.isClinicalRisk === false) return ENDPOINT_CARD_FILLS.benefit;
  return currentFillHex;
}

/**
 * Blends a category HEX color at `alpha` opacity over `baseHex` (#FFFDF9 default),
 * returning a solid HEX color safe for both SVG and Canvas PNG export.
 */
export function blendHexOverBase(
  hex: string,
  alpha = 0.12,
  baseHex = '#FFFDF9',
): string {
  const parse = (h: string) => {
    const clean = h.replace('#', '');
    const n = parseInt(clean, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
  };
  const [fr, fg, fb] = parse(hex);
  const [br, bg, bb] = parse(baseHex);
  const mix = (f: number, b: number) => Math.round(f * alpha + b * (1 - alpha));
  const toHex = (v: number) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0');
  return `#${toHex(mix(fr, br))}${toHex(mix(fg, bg))}${toHex(mix(fb, bb))}`.toUpperCase();
}

/**
 * Display symbol/label for non-drug node states.
 * Uses +, 0, − for directional results and '?' strictly for mixed/conflicting responses.
 */
export function formatStateSymbol(state: QualitativeState): string {
  return state === 'undetermined' ? '?' : state;
}

/** Directional symbol, with '*' for a limited change. */
export function formatResultSymbol(
  state: QualitativeState,
  limitedChange = false,
): string {
  const symbol = formatStateSymbol(state);
  let display = symbol;
  if (limitedChange && (state === '+' || state === '−')) display = `${display}*`;
  return display;
}

export const TARGET_CLASS_COLORS: Record<
  NodeClass,
  { label: string; hex: string; borderHex: string; fillHex: string; hasCategoryTint: boolean; textHex: string }
> = {
  'cytokine/ligand': {
    label: 'Cytokines & Ligands',
    hex: '#56B4E9',
    borderHex: '#56B4E9',
    fillHex: blendHexOverBase('#56B4E9', 0.12),
    hasCategoryTint: true,
    textHex: '#2B2118',
  },
  mediator: {
    label: 'Mediator',
    hex: '#56B4E9',
    borderHex: '#56B4E9',
    fillHex: blendHexOverBase('#56B4E9', 0.12),
    hasCategoryTint: true,
    textHex: '#2B2118',
  },
  gpcr: {
    label: 'GPCR',
    hex: '#7E57C2',
    borderHex: '#7E57C2',
    fillHex: blendHexOverBase('#7E57C2', 0.12),
    hasCategoryTint: true,
    textHex: '#2B2118',
  },
  channel: {
    label: 'Ion channel',
    hex: '#0072B2',
    borderHex: '#0072B2',
    fillHex: blendHexOverBase('#0072B2', 0.12),
    hasCategoryTint: true,
    textHex: '#2B2118',
  },
  'catalytic receptor': {
    label: 'Catalytic receptor',
    hex: '#CC79A7',
    borderHex: '#CC79A7',
    fillHex: blendHexOverBase('#CC79A7', 0.12),
    hasCategoryTint: true,
    textHex: '#2B2118',
  },
  transporter: {
    label: 'Transporter',
    hex: '#8C969E',
    borderHex: '#8C969E',
    fillHex: blendHexOverBase('#8C969E', 0.12),
    hasCategoryTint: true,
    textHex: '#2B2118',
  },
  enzyme: {
    label: 'Enzyme',
    hex: '#009E73',
    borderHex: '#009E73',
    fillHex: blendHexOverBase('#009E73', 0.12),
    hasCategoryTint: true,
    textHex: '#2B2118',
  },
  kinase: {
    label: 'Kinase',
    hex: '#005A43',
    borderHex: '#005A43',
    fillHex: blendHexOverBase('#005A43', 0.12),
    hasCategoryTint: true,
    textHex: '#2B2118',
  },
  nuclear: {
    label: 'Nuclear receptor',
    hex: '#E69F00',
    borderHex: '#E69F00',
    fillHex: blendHexOverBase('#E69F00', 0.12),
    hasCategoryTint: true,
    textHex: '#2B2118',
  },
  variable: {
    label: 'Physiological variable',
    hex: '#D3D8DC',
    borderHex: '#C9BFAF',
    fillHex: '#FFFDF9',
    hasCategoryTint: false,
    textHex: '#2B2118',
  },
  process: {
    label: 'Physiological process',
    hex: '#D3D8DC',
    borderHex: '#C9BFAF',
    fillHex: '#FFFDF9',
    hasCategoryTint: false,
    textHex: '#2B2118',
  },
  downstream: {
    label: 'Physiological variable',
    hex: '#D3D8DC',
    borderHex: '#9BA5AE',
    fillHex: blendHexOverBase('#D3D8DC', 0.25),
    hasCategoryTint: true,
    textHex: '#2B2118',
  },
  physiology: {
    label: 'Physiological variable',
    hex: '#D3D8DC',
    borderHex: '#C9BFAF',
    fillHex: '#FFFDF9',
    hasCategoryTint: false,
    textHex: '#2B2118',
  },
  endpoint: {
    label: 'Clinical endpoint / risk',
    hex: '#D3D8DC',
    borderHex: '#BFA995',
    fillHex: '#FFFDF9',
    hasCategoryTint: false,
    textHex: '#2B2118',
  },
  drug: {
    label: 'Drug',
    hex: '#F2A679',
    borderHex: '#D88C61',
    fillHex: '#FDEEE4',
    hasCategoryTint: false,
    textHex: '#2B2118',
  },
};

export const METABOLISM_TYPE_COLORS: Record<
  'cyp' | 'non-cyp' | 'transporter' | 'renal',
  { label: string; hex: string; borderHex: string; fillHex: string; textHex: string }
> = {
  cyp: {
    label: 'CYP metabolism',
    hex: '#0F766E',
    borderHex: '#0F766E',
    fillHex: blendHexOverBase('#0F766E', 0.14),
    textHex: '#2B2118',
  },
  'non-cyp': {
    label: 'Non-CYP metabolism',
    hex: '#7C3AED',
    borderHex: '#7C3AED',
    fillHex: blendHexOverBase('#7C3AED', 0.14),
    textHex: '#2B2118',
  },
  transporter: {
    label: 'Transporter',
    hex: '#0369A1',
    borderHex: '#0369A1',
    fillHex: blendHexOverBase('#0369A1', 0.14),
    textHex: '#2B2118',
  },
  renal: {
    label: 'Renal excretion',
    hex: '#B45309',
    borderHex: '#B45309',
    fillHex: blendHexOverBase('#B45309', 0.14),
    textHex: '#2B2118',
  },
};

export const TARGET_CLASS_LEGEND: Array<{ label: string; hex: string; fillHex: string }> = [
  { label: 'Cytokines & Ligands', hex: '#56B4E9', fillHex: blendHexOverBase('#56B4E9', 0.12) },
  { label: 'GPCRs', hex: '#7E57C2', fillHex: blendHexOverBase('#7E57C2', 0.12) },
  { label: 'Ion Channels', hex: '#0072B2', fillHex: blendHexOverBase('#0072B2', 0.12) },
  { label: 'Catalytic Receptors', hex: '#CC79A7', fillHex: blendHexOverBase('#CC79A7', 0.12) },
  { label: 'Transporters', hex: '#8C969E', fillHex: blendHexOverBase('#8C969E', 0.12) },
  { label: 'Enzymes (Non-kinase)', hex: '#009E73', fillHex: blendHexOverBase('#009E73', 0.12) },
  { label: 'Kinases', hex: '#005A43', fillHex: blendHexOverBase('#005A43', 0.12) },
  { label: 'Nuclear Receptors', hex: '#E69F00', fillHex: blendHexOverBase('#E69F00', 0.12) },
  { label: 'Others / Structural', hex: '#9BA5AE', fillHex: blendHexOverBase('#D3D8DC', 0.25) },
];

export const ORGAN_SYSTEMS: Array<{ key: OrganSystem; label: string; labelZh: string }> = [
  { key: 'cardiovascular', label: 'Cardiovascular', labelZh: 'Cardiovascular' },
  { key: 'respiratory', label: 'Respiratory & Airway', labelZh: 'Respiration and airway' },
  { key: 'renal', label: 'Renal, Fluid & Electrolytes', labelZh: 'Kidneys, body fluids, and electrolytes' },
  { key: 'cns', label: 'Central Nervous System', labelZh: 'Central nervous system' },
  { key: 'gi', label: 'GI & Smooth Muscle', labelZh: 'Digestion and smooth muscle' },
  { key: 'metabolic', label: 'Metabolic & Coagulation', labelZh: 'Metabolism and coagulation' },
];

export const CONTEXT_CATEGORIES: ContextCategoryMeta[] = [
  {
    key: 'volume',
    label: 'Volume status',
    labelZh: 'Volume status',
    descriptionZh: 'Affects initial renal perfusion status and the trigger threshold for renal hypoperfusion/AKI risk; defaults to unknown if unselected.',
    defaultAssumption: 'unknown',
    options: [
      { value: 'unknown', label: 'unknown', labelZh: 'Unspecified' },
      { value: 'normal', label: 'normal', labelZh: 'normovolemia' },
      { value: 'depleted', label: 'depleted', labelZh: 'Volume depletion' },
    ],
  },
  {
    key: 'asthma',
    label: 'Asthma',
    labelZh: 'Asthma context',
    descriptionZh: 'Affects the starting point and threshold for airway $\\beta_2$ maintenance tone and bronchospasm risk; unselected does not mean absence of asthma.',
    defaultAssumption: 'unknown',
    options: [
      { value: 'unknown', label: 'unknown', labelZh: 'Unspecified' },
      { value: 'absent', label: 'absent', labelZh: 'No asthma' },
      { value: 'present', label: 'present', labelZh: 'Asthma' },
    ],
  },
  {
    key: 'nsaidSensitivity',
    label: 'NSAID airway sensitivity',
    labelZh: 'NSAID airway sensitivity',
    descriptionZh: 'Not all asthma patients are sensitive to NSAIDs; airway risk of leukotriene shunting is expressed only when present.',
    defaultAssumption: 'unknown',
    options: [
      { value: 'unknown', label: 'unknown', labelZh: 'Unspecified' },
      { value: 'absent', label: 'absent', labelZh: 'No history of sensitivity' },
      { value: 'present', label: 'present', labelZh: 'Known sensitive.' },
    ],
  },
  {
    key: 'renalBaseline',
    label: 'Renal baseline',
    labelZh: 'Baseline renal function',
    descriptionZh: 'For classification context only; true eGFR or creatinine values are not entered.',
    defaultAssumption: 'unknown',
    options: [
      { value: 'unknown', label: 'unknown', labelZh: 'Unspecified' },
      { value: 'normal', label: 'normal', labelZh: 'General baseline' },
      { value: 'reduced', label: 'reduced', labelZh: 'Low reserve' },
    ],
  },
  {
    key: 'diabetes',
    label: 'Glycemic context',
    labelZh: 'Blood glucose context',
    descriptionZh: 'Affects visible scenarios related to hypoglycemia awareness and $\\beta$-blocker masking of sympathetic symptoms.',
    defaultAssumption: 'unknown',
    options: [
      { value: 'unknown', label: 'unknown', labelZh: 'Unspecified' },
      { value: 'absent', label: 'absent', labelZh: 'No diabetes' },
      { value: 'present', label: 'present', labelZh: 'diabetic context' },
    ],
  },
  {
    key: 'baroreflex',
    label: 'Baroreflex',
    labelZh: 'Baroreflex',
    descriptionZh: 'Affects the arterial baroreflex negative feedback pathway (BP $\\rightarrow$ SNS); enabled in normal scenarios for compensatory feedback, maintained at 0 when attenuated or unspecified.',
    defaultAssumption: 'unknown',
    options: [
      { value: 'unknown', label: 'unknown', labelZh: 'Unspecified' },
      { value: 'normal', label: 'normal', labelZh: 'General reflex' },
      { value: 'attenuated', label: 'attenuated', labelZh: 'Hyporeflexia.' },
    ],
  },
  {
    key: 'copd',
    label: 'COPD',
    labelZh: 'Chronic obstructive pulmonary disease scenario.',
    descriptionZh: 'Classification context; unselected does not mean absence of COPD, nor does it input pulmonary function or blood gas values.',
    defaultAssumption: 'unknown',
    options: [
      { value: 'unknown', label: 'unknown', labelZh: 'Unspecified' },
      { value: 'absent', label: 'absent', labelZh: 'Not applicable in this context' },
      { value: 'present', label: 'present', labelZh: 'Presence of this condition' },
    ],
  },
];

export const EMPTY_CONTEXT = {
  asthma: 'unknown',
  volume: 'unknown',
  nsaidSensitivity: 'unknown',
  renalBaseline: 'unknown',
  diabetes: 'unknown',
  baroreflex: 'unknown',
  copd: 'unknown',
} as const;

export const VERB_DEFINITIONS: Record<EdgeVerb, { chemblRef: string; noteZh: string }> = {
  agonise: { chemblRef: 'AGONIST / PARTIAL AGONIST', noteZh: 'Receptor agonism; partial agonism details stored separately, direction depends on context.' },
  antagonise: { chemblRef: 'ANTAGONIST', noteZh: 'Receptor antagonism; not equivalent to directly reducing ligand-free baseline activity.' },
  activate: { chemblRef: 'ACTIVATOR', noteZh: 'Direct activation of enzymes or signaling pathways, also applicable to non-drug positive activation.' },
  inhibit: { chemblRef: 'INHIBITOR', noteZh: 'Direct inhibition of enzyme activity or downstream signaling output.' },
  block: { chemblRef: 'BLOCKER', noteZh: 'Blocks ion channel or receptor pores; preserves affected channel details.' },
  open: { chemblRef: 'OPENER', noteZh: 'Open channel; do not automatically assume all downstream physiological effects.' },
  modulate: { chemblRef: 'MODULATOR', noteZh: 'Context-dependent regulation; retain positive/negative allosteric and inverse agonist terms, label as undetermined if unclear.' },
  synthesise: { chemblRef: 'Non-ChEMBL (Curated)', noteZh: 'Synthesis or generation of upstream mediators requires directional evidence between upstream and downstream.' },
  degrade: { chemblRef: 'DEGRADER (separate verification)', noteZh: 'Degradation relationship, e.g., ACE degrades bradykinin via red line; decreased ACE allows bradykinin increase.' },
  clear: { chemblRef: 'Non-ChEMBL (Curated)', noteZh: 'Clearance or excretion; excretion details retained in attribute fields.' },
  convert: { chemblRef: 'Non-ChEMBL (Curated)', noteZh: 'Transformation or metabolism; record consumption of parent substance and product generation separately.' },
  release: { chemblRef: 'RELEASING AGENT (verify direction)', noteZh: 'Release or secretion; do not infer direction based solely on wording.' },
  transport: { chemblRef: 'Non-ChEMBL (Curated)', noteZh: 'Transmembrane transport or reuptake, recording source and destination tissues.' },
  signal: { chemblRef: 'Non-ChEMBL (Curated)', noteZh: 'Signal transduction, assigning promotion or inhibition based on receptor and tissue evidence.' },
  regulate: { chemblRef: 'Non-ChEMBL (Curated)', noteZh: 'Physiological regulation, used when a more specific single-word verb is lacking.' },
  express: { chemblRef: 'Non-ChEMBL (Curated)', noteZh: 'Upregulation or downregulation of gene or protein expression.' },
};

export const REVIEW_STATUS_META = {
  verified: { label: 'Internal check only', labelZh: 'Internally checked', color: '#15803D', bg: '#ECFDF5' },
  unverified: { label: 'Unverified', labelZh: 'Unverified', color: '#92400E', bg: '#FEF3C7' },
  insufficient: { label: 'Insufficient data', labelZh: 'Insufficient data', color: '#52647A', bg: '#F1F5F9' },
} as const;

export const EXTERNAL_EVIDENCE_STATUS_META: Record<
  ExternalEvidenceStatus,
  { status: ExternalEvidenceStatus; label: string; labelZh: string; color: string; bg: string }
> = {
  pending: {
    status: 'pending',
    label: 'No per-edge external verification',
    labelZh: 'No external verification per item yet.',
    color: '#8A5311',
    bg: '#FDF3E3',
  },
  supported: {
    status: 'supported',
    label: 'Externally supported',
    labelZh: 'External source support',
    color: '#15803D',
    bg: '#ECFDF5',
  },
  'partially-supported': {
    status: 'partially-supported',
    label: 'Partially supported',
    labelZh: 'Partial support',
    color: '#92400E',
    bg: '#FEF3C7',
  },
  insufficient: {
    status: 'insufficient',
    label: 'Insufficient external evidence',
    labelZh: 'Insufficient external data',
    color: '#52647A',
    bg: '#F1F5F9',
  },
  conflicting: {
    status: 'conflicting',
    label: 'Conflicting external evidence',
    labelZh: 'External evidence conflict',
    color: '#B91C1C',
    bg: '#FCECEB',
  },
};

export const EXTERNAL_EVIDENCE_PENDING_META = EXTERNAL_EVIDENCE_STATUS_META.pending;

export const CONDITION_STATUS_META = {
  unconditional: { labelZh: 'No context restriction', color: '#6B5B4D' },
  met: { labelZh: 'Condition verified as met', color: '#15803D' },
  unknown: { labelZh: 'Context unspecified (unknown); this conditional path is inactive (0).', color: '#6B5B4D' },
  'unmet-inactive': { labelZh: 'Condition not met (not enabled)', color: '#6B5B4D' },
  'unmet-undetermined': { labelZh: 'Condition not met (maintained at 0 per rules)', color: '#6B5B4D' },
} as const;

export function getDerivedEvidenceLabelZh(
  definitionStatus: 'verified' | 'unverified' | 'insufficient',
  hasUnverifiedInputDependency: boolean,
  hasInsufficientInputDependency: boolean,
): string | null {
  if (definitionStatus === 'insufficient') return 'Definition data insufficient';
  if (hasInsufficientInputDependency) return 'Derivation includes insufficient data';
  if (definitionStatus === 'unverified') return 'Definition unverified';
  if (hasUnverifiedInputDependency) return 'Derivation includes unverified data';
  return null;
}

export function getDerivedInputEvidenceMeta(
  hasUnverifiedInputDependency: boolean,
  hasInsufficientInputDependency: boolean,
): { label: string; labelZh: string; color: string; bg: string } {
  if (hasInsufficientInputDependency) {
    return {
      label: 'Depends on insufficient data',
      labelZh: 'Dependent on insufficient data',
      color: '#52647A',
      bg: '#F1F5F9',
    };
  }
  if (hasUnverifiedInputDependency) {
    return {
      label: 'Depends on unverified data',
      labelZh: 'Dependent on unverified data',
      color: '#92400E',
      bg: '#FEF3C7',
    };
  }
  return {
    label: 'Internally checked inputs only',
    labelZh: 'Use internal data only',
    color: '#15803D',
    bg: '#ECFDF5',
  };
}

