import {
  Activity,
  CircleAlert,
  Droplet,
  Droplets,
  FlaskConical,
  Gauge,
  HeartPulse,
  TrendingDown,
  Waves,
  Wind,
  type LucideIcon,
} from 'lucide-react';

export interface EndpointIconMeta {
  endpointId: string;
  iconName: string;
  icon: LucideIcon;
  library: string;
  license: string;
  sourceUrl: string;
  rationaleZh: string;
}

const LIBRARY = 'lucide-react v0.546.0 (Lucide Icons)';
const LICENSE = 'ISC (portions MIT / Feather Icons)';

/**
 * Bundled offline SVG icon registry for clinical endpoints.
 * Every icon is imported directly from `lucide-react` (no custom hand-drawn SVGs).
 */
export const ENDPOINT_ICON_REGISTRY: Record<string, EndpointIconMeta> = {
  aki_risk: {
    endpointId: 'aki_risk',
    iconName: 'Droplets',
    icon: Droplets,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/droplets',
    rationaleZh: 'Lucide 無解剖腎臟圖示，採用水滴（Droplets）代表腎臟濾過與體液端點；未自行繪製腎臟 SVG。',
  },
  hyperkalemia_risk: {
    endpointId: 'hyperkalemia_risk',
    iconName: 'FlaskConical',
    icon: FlaskConical,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/flask-conical',
    rationaleZh: '代表血清電解質（血鉀升高風險）實驗指標。',
  },
  hypokalemia_risk: {
    endpointId: 'hypokalemia_risk',
    iconName: 'FlaskConical',
    icon: FlaskConical,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/flask-conical',
    rationaleZh: '代表血清電解質（血鉀降低風險）實驗指標。',
  },
  dry_cough_risk: {
    endpointId: 'dry_cough_risk',
    iconName: 'Wind',
    icon: Wind,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/wind',
    rationaleZh: 'Lucide 無解剖肺部圖示，採用氣流（Wind）代表氣道／乾咳風險。',
  },
  bronchospasm_risk: {
    endpointId: 'bronchospasm_risk',
    iconName: 'Wind',
    icon: Wind,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/wind',
    rationaleZh: 'Lucide 無解剖支氣管圖示，採用氣流（Wind）代表支氣管痙攣／氣道阻力風險。',
  },
  tachycardia_risk: {
    endpointId: 'tachycardia_risk',
    iconName: 'HeartPulse',
    icon: HeartPulse,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/heart-pulse',
    rationaleZh: '代表心率加快／心動過速心血管風險。',
  },
  bradycardia_risk: {
    endpointId: 'bradycardia_risk',
    iconName: 'HeartPulse',
    icon: HeartPulse,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/heart-pulse',
    rationaleZh: '代表心率減慢／心動過緩心血管風險。',
  },
  arrhythmia_risk: {
    endpointId: 'arrhythmia_risk',
    iconName: 'Activity',
    icon: Activity,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/activity',
    rationaleZh: '代表心律波形／心律不整風險。',
  },
  headache_risk: {
    endpointId: 'headache_risk',
    iconName: 'CircleAlert',
    icon: CircleAlert,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/circle-alert',
    rationaleZh: '以通用警示圖示代表頭痛風險；未自行繪製 SVG。',
  },
  angioedema_risk: {
    endpointId: 'angioedema_risk',
    iconName: 'Wind',
    icon: Wind,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/wind',
    rationaleZh: '代表氣道／血管性水腫相關風險。',
  },
  myocardial_ischemia_risk: {
    endpointId: 'myocardial_ischemia_risk',
    iconName: 'HeartPulse',
    icon: HeartPulse,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/heart-pulse',
    rationaleZh: '代表心肌缺血風險。',
  },
  qt_prolongation_risk: {
    endpointId: 'qt_prolongation_risk',
    iconName: 'Activity',
    icon: Activity,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/activity',
    rationaleZh: '代表心電復極／QT 延長風險。',
  },
  reperfusion_benefit: {
    endpointId: 'reperfusion_benefit',
    iconName: 'HeartPulse',
    icon: HeartPulse,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/heart-pulse',
    rationaleZh: '代表冠脈再灌注效益標記。',
  },
  digoxin_toxicity_risk: {
    endpointId: 'digoxin_toxicity_risk',
    iconName: 'FlaskConical',
    icon: FlaskConical,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/flask-conical',
    rationaleZh: '代表藥物毒性／濃度相關風險指標。',
  },
  hf_worsening_risk: {
    endpointId: 'hf_worsening_risk',
    iconName: 'HeartPulse',
    icon: HeartPulse,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/heart-pulse',
    rationaleZh: '代表心衰竭惡化風險。',
  },
  orthostatic_hypotension_risk: {
    endpointId: 'orthostatic_hypotension_risk',
    iconName: 'Gauge',
    icon: Gauge,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/gauge',
    rationaleZh: '代表動脈血壓下降／姿勢性低血壓風險。',
  },
  peripheral_edema_risk: {
    endpointId: 'peripheral_edema_risk',
    iconName: 'Waves',
    icon: Waves,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/waves',
    rationaleZh: '代表微血管靜水壓與組織液滯留／周邊水腫風險。',
  },
  gi_bleeding_risk: {
    endpointId: 'gi_bleeding_risk',
    iconName: 'Droplet',
    icon: Droplet,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/droplet',
    rationaleZh: '代表胃腸道出血風險。',
  },
  bleeding_risk: {
    endpointId: 'bleeding_risk',
    iconName: 'Droplet',
    icon: Droplet,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/droplet',
    rationaleZh: '代表全身出血／凝血風險。',
  },
  hypoglycemia_risk: {
    endpointId: 'hypoglycemia_risk',
    iconName: 'TrendingDown',
    icon: TrendingDown,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/trending-down',
    rationaleZh: '代表血糖下降／低血糖風險。',
  },

  volume_depletion_risk: {
    endpointId: 'volume_depletion_risk',
    iconName: 'Droplets',
    icon: Droplets,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/droplets',
    rationaleZh: '代表體液容量不足風險。',
  },

  ldl_lowering_benefit: {
    endpointId: 'ldl_lowering_benefit',
    iconName: 'TrendingDown',
    icon: TrendingDown,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/trending-down',
    rationaleZh: '代表 LDL-C 下降效益標記。',
  },
  myopathy_risk: {
    endpointId: 'myopathy_risk',
    iconName: 'Activity',
    icon: Activity,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/activity',
    rationaleZh: '代表肌肉病變風險。',
  },

  thrombosis_risk: {
    endpointId: 'thrombosis_risk',
    iconName: 'Droplet',
    icon: Droplet,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/droplet',
    rationaleZh: '代表血栓形成風險。',
  },
  local_sclerosis_benefit: {
    endpointId: 'local_sclerosis_benefit',
    iconName: 'Activity',
    icon: Activity,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/activity',
    rationaleZh: '代表局部靜脈硬化效益標記。',
  },

  mucus_clearance_benefit: {
    endpointId: 'mucus_clearance_benefit',
    iconName: 'Wind',
    icon: Wind,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/wind',
    rationaleZh: '代表氣道黏液清除效益標記。',
  },
  cough_suppression_benefit: {
    endpointId: 'cough_suppression_benefit',
    iconName: 'Wind',
    icon: Wind,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/wind',
    rationaleZh: '代表鎮咳效益標記。',
  },
  neonatal_rds_benefit: {
    endpointId: 'neonatal_rds_benefit',
    iconName: 'Wind',
    icon: Wind,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/wind',
    rationaleZh: '代表新生兒呼吸窘迫相關效益標記。',
  },

  apnoea_benefit: {
    endpointId: 'apnoea_benefit',
    iconName: 'Wind',
    icon: Wind,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/wind',
    rationaleZh: '代表中樞呼吸驅動相關效益標記。',
  },

  hyperglycemia_risk: {
    endpointId: 'hyperglycemia_risk',
    iconName: 'TrendingDown',
    icon: TrendingDown,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/trending-down',
    rationaleZh: '代表血糖偏離相關風險；圖示庫無專屬上升箭頭時沿用代謝趨勢圖示。',
  },
  hyponatremia_risk: {
    endpointId: 'hyponatremia_risk',
    iconName: 'FlaskConical',
    icon: FlaskConical,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/flask-conical',
    rationaleZh: '代表血鈉降低風險。',
  },
  prolactin_suppression_benefit: {
    endpointId: 'prolactin_suppression_benefit',
    iconName: 'Activity',
    icon: Activity,
    library: LIBRARY,
    license: LICENSE,
    sourceUrl: 'https://lucide.dev/icons/activity',
    rationaleZh: '代表泌乳素抑制效益標記。',
  },
};

export const FALLBACK_ENDPOINT_ICON: EndpointIconMeta = {
  endpointId: 'default',
  iconName: 'CircleAlert',
  icon: CircleAlert,
  library: LIBRARY,
  license: LICENSE,
  sourceUrl: 'https://lucide.dev/icons/circle-alert',
  rationaleZh: '通用臨床風險端點圖示（當端點未指定專屬 Lucide 圖示時使用）。',
};

export function getEndpointIconMeta(endpointId: string): EndpointIconMeta {
  return ENDPOINT_ICON_REGISTRY[endpointId] ?? FALLBACK_ENDPOINT_ICON;
}

export const ENDPOINT_ICON_LIST: EndpointIconMeta[] = [
  ...Object.values(ENDPOINT_ICON_REGISTRY),
  FALLBACK_ENDPOINT_ICON,
];
