import { DdiRecord } from '../types/pharma';

/**
 * Evidence gates only. These records may name both drugs.
 * They do not change node states and the engine must not branch on the pair names.
 */
export const DDI_RECORDS: DdiRecord[] = [
  {
    id: 'ddi-omeprazole-clopidogrel-cyp2c19',
    perpetratorDrugId: 'omeprazole',
    affectedDrugId: 'clopidogrel',
    enzymeOrProcessId: 'cyp2c19',
    affectedEntity: 'active-metabolite',
    effectOnExposure: 'decrease',
    pharmacodynamicEffect: '抗血小板作用較弱，方向仍是抑制，不是逆轉。',
    conditionsZh: '兩藥同時選取，且交互層開啟時，才把路徑結果標成已記錄交互。',
    limitsZh: '第一版不計算濃度、劑量、效應大小或基因型。Oxford 來源把部分質子泵抑制劑寫成 CYP2C19 抑制，並指出此記述不適用於 pantoprazole。',
    uncertaintyZh: '臨床重要性在來源中仍有保留語氣。模型只給定性比較。',
    sourceId: 'src-katzung-14-metabolism',
    versionOrDate: 'Katzung 14e; Oxford Clinical Pharmacy 2e; Oxford Practical Drug Therapy',
    reviewStatus: 'unverified',
    mayEnterMainGraph: true,
  },
  {
    id: 'ddi-valproate-lamotrigine-exposure',
    perpetratorDrugId: 'valproate_sodium',
    affectedDrugId: 'lamotrigine',
    enzymeOrProcessId: 'ugt',
    affectedEntity: 'parent',
    effectOnExposure: 'increase',
    conditionsZh: '來源記載 valproate 可降低 lamotrigine 清除並提高其濃度或血中濃度。',
    limitsZh: '已存來源沒有寫明 valproate 抑制葡萄糖醛酸化或 UGT，因此不新增 valproate 的自身抑制路徑，也不把此觀察送進主圖計算。',
    uncertaintyZh: '濃度上升的組合觀察已記錄，但抑制機制未確認。未確認不等於沒有交互。暴露上升也不自動改寫發作結果。',
    sourceId: 'src-katzung-14-metabolism',
    versionOrDate: 'Katzung 14e; Oxford Practical Drug Therapy',
    reviewStatus: 'unverified',
    mayEnterMainGraph: false,
  },
];

export const DDI_RECORD_MAP = Object.fromEntries(DDI_RECORDS.map((r) => [r.id, r]));
