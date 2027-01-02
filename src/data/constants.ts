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
  { key: 'cardiovascular', label: 'Cardiovascular', labelZh: '心血管' },
  { key: 'respiratory', label: 'Respiratory & Airway', labelZh: '呼吸與氣道' },
  { key: 'renal', label: 'Renal, Fluid & Electrolytes', labelZh: '腎臟、體液及電解質' },
  { key: 'cns', label: 'Central Nervous System', labelZh: '中樞神經' },
  { key: 'gi', label: 'GI & Smooth Muscle', labelZh: '消化及平滑肌' },
  { key: 'metabolic', label: 'Metabolic & Coagulation', labelZh: '代謝與凝血' },
];

export const CONTEXT_CATEGORIES: ContextCategoryMeta[] = [
  {
    key: 'volume',
    label: 'Volume status',
    labelZh: '容量狀態',
    descriptionZh: '影響腎灌注起始狀態及腎臟低灌注／AKI 風險觸發門檻；未選時預設為 unknown。',
    defaultAssumption: 'unknown',
    options: [
      { value: 'unknown', label: 'unknown', labelZh: '未指定' },
      { value: 'normal', label: 'normal', labelZh: '正常容量' },
      { value: 'depleted', label: 'depleted', labelZh: '容量不足' },
    ],
  },
  {
    key: 'asthma',
    label: 'Asthma',
    labelZh: '哮喘情境',
    descriptionZh: '影響氣道 β2 維持張力及支氣管痙攣風險起點與門檻；未選不等於沒有哮喘。',
    defaultAssumption: 'unknown',
    options: [
      { value: 'unknown', label: 'unknown', labelZh: '未指定' },
      { value: 'absent', label: 'absent', labelZh: '無哮喘' },
      { value: 'present', label: 'present', labelZh: '有哮喘' },
    ],
  },
  {
    key: 'nsaidSensitivity',
    label: 'NSAID airway sensitivity',
    labelZh: 'NSAID 氣道敏感',
    descriptionZh: '非所有哮喘患者皆對 NSAID 敏感；僅在 present 時表達白三烯分流之氣道風險。',
    defaultAssumption: 'unknown',
    options: [
      { value: 'unknown', label: 'unknown', labelZh: '未指定' },
      { value: 'absent', label: 'absent', labelZh: '無敏感史' },
      { value: 'present', label: 'present', labelZh: '已知敏感' },
    ],
  },
  {
    key: 'renalBaseline',
    label: 'Renal baseline',
    labelZh: '基礎腎功能',
    descriptionZh: '僅作分類情境，不輸入真實 eGFR 或肌酐酸數值。',
    defaultAssumption: 'unknown',
    options: [
      { value: 'unknown', label: 'unknown', labelZh: '未指定' },
      { value: 'normal', label: 'normal', labelZh: '一般基線' },
      { value: 'reduced', label: 'reduced', labelZh: '儲備偏低' },
    ],
  },
  {
    key: 'diabetes',
    label: 'Glycemic context',
    labelZh: '血糖情境',
    descriptionZh: '影響低血糖警示及 β 阻斷遮蔽交感症狀相關路徑的可見情境。',
    defaultAssumption: 'unknown',
    options: [
      { value: 'unknown', label: 'unknown', labelZh: '未指定' },
      { value: 'absent', label: 'absent', labelZh: '無糖尿病' },
      { value: 'present', label: 'present', labelZh: '糖尿病情境' },
    ],
  },
  {
    key: 'baroreflex',
    label: 'Baroreflex',
    labelZh: '壓力反射',
    descriptionZh: '影響動脈壓力反射負回饋路徑（BP → SNS）；一般（normal）情境啟用補償回饋，減弱或未指定時維持 0。',
    defaultAssumption: 'unknown',
    options: [
      { value: 'unknown', label: 'unknown', labelZh: '未指定' },
      { value: 'normal', label: 'normal', labelZh: '一般反射' },
      { value: 'attenuated', label: 'attenuated', labelZh: '反射減弱' },
    ],
  },
  {
    key: 'copd',
    label: 'COPD',
    labelZh: '慢性阻塞性肺病情境',
    descriptionZh: '分類情境；未選不等於沒有慢性阻塞性肺病，亦不輸入肺功能或血氣數值。',
    defaultAssumption: 'unknown',
    options: [
      { value: 'unknown', label: 'unknown', labelZh: '未指定' },
      { value: 'absent', label: 'absent', labelZh: '無此情境' },
      { value: 'present', label: 'present', labelZh: '有此情境' },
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
  agonise: { chemblRef: 'AGONIST / PARTIAL AGONIST', noteZh: '受體激動；部分激動細節另外保存，方向須視情境。' },
  antagonise: { chemblRef: 'ANTAGONIST', noteZh: '受體拮抗；不等同直接降低無配體之基線活性。' },
  activate: { chemblRef: 'ACTIVATOR', noteZh: '直接激活酵素或訊息通路，亦可用於非藥物正向激活。' },
  inhibit: { chemblRef: 'INHIBITOR', noteZh: '直接抑制酵素活性或下游訊號輸出。' },
  block: { chemblRef: 'BLOCKER', noteZh: '阻斷離子通道或受體孔道；保留受影響通道細節。' },
  open: { chemblRef: 'OPENER', noteZh: '打開通道；不自動假設所有下游生理效應。' },
  modulate: { chemblRef: 'MODULATOR', noteZh: '情境依賴調節；保留正／負變構與反向激動原詞，不明時標為 undetermined。' },
  synthesise: { chemblRef: 'Non-ChEMBL (Curated)', noteZh: '合成或生成上游介質，須有上下游方向證據。' },
  degrade: { chemblRef: 'DEGRADER (separate verification)', noteZh: '分解關係，如 ACE 以紅線降解 Bradykinin；ACE 下降時 Bradykinin 可上升。' },
  clear: { chemblRef: 'Non-ChEMBL (Curated)', noteZh: '清除或排泄；排泄細節保留在屬性欄位。' },
  convert: { chemblRef: 'Non-ChEMBL (Curated)', noteZh: '轉化或代謝；分開記錄原物質消耗與產物生成。' },
  release: { chemblRef: 'RELEASING AGENT (verify direction)', noteZh: '釋放或分泌；不得僅憑字面推定邊方向。' },
  transport: { chemblRef: 'Non-ChEMBL (Curated)', noteZh: '跨膜轉運或再攝取，記錄來源與目的組織。' },
  signal: { chemblRef: 'Non-ChEMBL (Curated)', noteZh: '訊號傳遞，按受體與組織證據指定促進或抑制。' },
  regulate: { chemblRef: 'Non-ChEMBL (Curated)', noteZh: '生理調節，於缺乏更具體單字動詞時使用。' },
  express: { chemblRef: 'Non-ChEMBL (Curated)', noteZh: '基因或蛋白表達上調或下調。' },
};

export const REVIEW_STATUS_META = {
  verified: { label: 'Internal check only', labelZh: '內部已檢', color: '#15803D', bg: '#ECFDF5' },
  unverified: { label: 'Unverified', labelZh: '未核對', color: '#92400E', bg: '#FEF3C7' },
  insufficient: { label: 'Insufficient data', labelZh: '資料不足', color: '#52647A', bg: '#F1F5F9' },
} as const;

export const EXTERNAL_EVIDENCE_STATUS_META: Record<
  ExternalEvidenceStatus,
  { status: ExternalEvidenceStatus; label: string; labelZh: string; color: string; bg: string }
> = {
  pending: {
    status: 'pending',
    label: 'No per-edge external verification',
    labelZh: '尚無逐條外部核實',
    color: '#8A5311',
    bg: '#FDF3E3',
  },
  supported: {
    status: 'supported',
    label: 'Externally supported',
    labelZh: '外部來源支持',
    color: '#15803D',
    bg: '#ECFDF5',
  },
  'partially-supported': {
    status: 'partially-supported',
    label: 'Partially supported',
    labelZh: '部分支持',
    color: '#92400E',
    bg: '#FEF3C7',
  },
  insufficient: {
    status: 'insufficient',
    label: 'Insufficient external evidence',
    labelZh: '外部資料不足',
    color: '#52647A',
    bg: '#F1F5F9',
  },
  conflicting: {
    status: 'conflicting',
    label: 'Conflicting external evidence',
    labelZh: '外部證據衝突',
    color: '#B91C1C',
    bg: '#FCECEB',
  },
};

export const EXTERNAL_EVIDENCE_PENDING_META = EXTERNAL_EVIDENCE_STATUS_META.pending;

export const CONDITION_STATUS_META = {
  unconditional: { labelZh: '無情境限制', color: '#6B5B4D' },
  met: { labelZh: '條件已確認成立', color: '#15803D' },
  unknown: { labelZh: '情境未指定（unknown）；此條件路徑不啟用（0）', color: '#6B5B4D' },
  'unmet-inactive': { labelZh: '條件不成立（未啟用）', color: '#6B5B4D' },
  'unmet-undetermined': { labelZh: '條件不成立（依規則維持 0）', color: '#6B5B4D' },
} as const;

export function getDerivedEvidenceLabelZh(
  definitionStatus: 'verified' | 'unverified' | 'insufficient',
  hasUnverifiedInputDependency: boolean,
  hasInsufficientInputDependency: boolean,
): string | null {
  if (definitionStatus === 'insufficient') return '定義資料不足';
  if (hasInsufficientInputDependency) return '推導含資料不足';
  if (definitionStatus === 'unverified') return '定義未核對';
  if (hasUnverifiedInputDependency) return '推導含未核對';
  return null;
}

export function getDerivedInputEvidenceMeta(
  hasUnverifiedInputDependency: boolean,
  hasInsufficientInputDependency: boolean,
): { label: string; labelZh: string; color: string; bg: string } {
  if (hasInsufficientInputDependency) {
    return {
      label: 'Depends on insufficient data',
      labelZh: '依賴資料不足資料',
      color: '#52647A',
      bg: '#F1F5F9',
    };
  }
  if (hasUnverifiedInputDependency) {
    return {
      label: 'Depends on unverified data',
      labelZh: '依賴未核對資料',
      color: '#92400E',
      bg: '#FEF3C7',
    };
  }
  return {
    label: 'Internally checked inputs only',
    labelZh: '僅使用內部已檢資料',
    color: '#15803D',
    bg: '#ECFDF5',
  };
}

