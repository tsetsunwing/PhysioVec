import { ContextState } from '../types/pharma';

export interface PredispositionSettingDef {
  key: keyof ContextState;
  title: string;
  titleZh: string;
  descriptionZh: string;
  offValue: 'normal' | 'absent';
  offLabel: string;
  offLabelZh: string;
  onValue: 'depleted' | 'present' | 'reduced' | 'attenuated';
  onLabel: string;
  onLabelZh: string;
}

export const PREDISPOSITION_SETTINGS: PredispositionSettingDef[] = [
  {
    key: 'volume',
    title: 'Volume depletion',
    titleZh: '容量不足狀態',
    descriptionZh: '影響有效循環血容量起點與腎灌注儲備，並調控腎臟低灌注／AKI 風險觸發敏感度。',
    offValue: 'normal',
    offLabel: 'normal',
    offLabelZh: '容量正常',
    onValue: 'depleted',
    onLabel: 'depleted',
    onLabelZh: '容量不足',
  },
  {
    key: 'asthma',
    title: 'Asthma',
    titleZh: '哮喘情境',
    descriptionZh: '影響氣道平滑肌 β2 受體維持張力，決定非選擇性 β 阻斷之支氣管痙攣風險起點。',
    offValue: 'absent',
    offLabel: 'absent',
    offLabelZh: '無哮喘',
    onValue: 'present',
    onLabel: 'present',
    onLabelZh: '有哮喘',
  },
  {
    key: 'nsaidSensitivity',
    title: 'NSAID airway sensitivity',
    titleZh: 'NSAID 氣道敏感',
    descriptionZh: '非所有哮喘皆對 NSAID 敏感；僅在 present 時表達花生四烯酸分流至白三烯之氣道風險。',
    offValue: 'absent',
    offLabel: 'absent',
    offLabelZh: '無敏感史',
    onValue: 'present',
    onLabel: 'present',
    onLabelZh: '已知敏感',
  },
  {
    key: 'renalBaseline',
    title: 'Reduced renal baseline',
    titleZh: '基礎腎功能偏低',
    descriptionZh: '分類情境；基礎腎功能儲備偏低時對腎小球濾過壓變化與出入球小動脈調節較敏感。',
    offValue: 'normal',
    offLabel: 'normal',
    offLabelZh: '一般基線',
    onValue: 'reduced',
    onLabel: 'reduced',
    onLabelZh: '儲備偏低',
  },
  {
    key: 'diabetes',
    title: 'Diabetes context',
    titleZh: '血糖／糖尿病情境',
    descriptionZh: '影響低血糖警示及 β 阻斷遮蔽心悸等交感神經症狀相關路徑之可見情境。',
    offValue: 'absent',
    offLabel: 'absent',
    offLabelZh: '無糖尿病',
    onValue: 'present',
    onLabel: 'present',
    onLabelZh: '糖尿病情境',
  },
  {
    key: 'baroreflex',
    title: 'Attenuated baroreflex',
    titleZh: '壓力反射減弱',
    descriptionZh: '一般反射（normal）啟用動脈壓力反射負回饋（BP → SNS）；只在「完整結果」模式計算回饋。',
    offValue: 'normal',
    offLabel: 'normal',
    offLabelZh: '一般反射',
    onValue: 'attenuated',
    onLabel: 'attenuated',
    onLabelZh: '反射減弱',
  },
  {
    key: 'copd',
    title: 'COPD',
    titleZh: '慢性阻塞性肺病情境',
    descriptionZh: '分類情境；用於啟用依賴慢性阻塞性肺病狀態之定性路徑，不輸入肺功能或血氣數值。',
    offValue: 'absent',
    offLabel: 'absent',
    offLabelZh: '無此情境',
    onValue: 'present',
    onLabel: 'present',
    onLabelZh: '有此情境',
  },
];

/** Workbench uses two-state scenarios; absent/normal are modelling assumptions. */
export function normalizePredispositionContext(context: Partial<ContextState>): ContextState {
  return Object.fromEntries(
    PREDISPOSITION_SETTINGS.map((setting) => [
      setting.key,
      context[setting.key] === setting.onValue ? setting.onValue : setting.offValue,
    ]),
  ) as unknown as ContextState;
}
