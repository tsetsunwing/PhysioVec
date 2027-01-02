import { ComparisonMarker } from '../types/pharma';

const COMPARISON_LABEL_EN: Record<ComparisonMarker, string> = {
  stronger: 'stronger',
  weaker: 'weaker',
  similar: 'similar',
  unknown: 'unknown',
};

const MEDICAL_TEXT_EN: Record<string, string> = {
  '交互層已關閉。作用藥自身藥效仍保留，代謝交互不進入比較。':
    'The interaction layer is off. Each drug keeps its own pharmacologic action, and metabolism interactions are not compared.',
  '代謝交互目前不計入。作用藥自身藥效仍保留，代謝交互不進入比較。':
    'Metabolism interactions are not counted. Each drug keeps its own pharmacologic action, and metabolism interactions are not compared.',
  '受影響暴露或活性產物未能判定，因此比較標為未知。作用變弱不會寫成逆轉。':
    'The affected exposure or active product could not be judged, so the comparison is unknown. A weaker effect is not written as reversal.',
  '路徑方向未能從自身作用判定。':
    'The pathway direction could not be judged from the drug’s own action.',
  '含作用藥與不含作用藥的基線方向相反，不能把變弱寫成逆轉，比較標為未知。':
    'The baseline direction with and without the perpetrator drug is opposite, so a weaker effect cannot be written as reversal. The comparison is unknown.',
  '已記錄交互。': 'Recorded interaction.',
  '已記錄來源觀察，但機制或自身路徑未確認，結果不進入主圖計算。未確認不等於沒有交互。':
    'A source observation is recorded, but the mechanism or the drug’s own path is unconfirmed, so the result does not enter the main-graph calculation. Unconfirmed does not mean there is no interaction.',
  '路徑上可能有關，但組合未確認。共用酶或轉運體不是已證實交互。':
    'The path may be related, but the combination is unconfirmed. A shared enzyme or transporter is not a confirmed interaction.',
  '此組合未記錄。未記錄不等於沒有交互。共用同一個酶或轉運體，也不等於已證實的臨床重要交互。':
    'This combination is unrecorded. Unrecorded does not mean there is no interaction. Sharing an enzyme or transporter also does not mean a clinically important interaction is confirmed.',
  '代謝與交互第一版只作定性比較，不含濃度、劑量、效應大小、時間過程、器官功能或基因型，亦不構成處方建議。主圖 +／− 仍是相對基線；較強／較弱是相對同一選藥但去掉作用藥的比較。':
    'Metabolism and interactions in this version are qualitative comparisons only. They do not include concentration, dose, effect size, time course, organ function, or genotype, and they are not prescribing advice. Main-graph +/− remains relative to baseline. Stronger or weaker is a comparison with the same selected drugs after removing the perpetrator drug.',
  '臨床重要性在來源中仍有保留語氣。模型只給定性比較。':
    'The source still uses reserved wording about clinical importance. The model gives a qualitative comparison only.',
  '濃度上升的組合觀察已記錄，但抑制機制未確認。未確認不等於沒有交互。暴露上升也不自動改寫發作結果。':
    'A combination observation of higher concentration is recorded, but the inhibition mechanism is unconfirmed. Unconfirmed does not mean there is no interaction. Higher exposure also does not automatically rewrite seizure results.',
  '第一版不計算濃度、劑量、效應大小或基因型。Oxford 來源把部分質子泵抑制劑寫成 CYP2C19 抑制，並指出此記述不適用於 pantoprazole。':
    'This version does not calculate concentration, dose, effect size, or genotype. An Oxford source describes some proton-pump inhibitors as CYP2C19 inhibitors and states that this description does not apply to pantoprazole.',
  'Oxford 來源把部分質子泵抑制劑寫成 CYP2C19 抑制，並指出此記述不適用於 pantoprazole。':
    'An Oxford source describes some proton-pump inhibitors as CYP2C19 inhibitors and states that this description does not apply to pantoprazole.',
  '兩藥同時選取，且交互層開啟時，才把路徑結果標成已記錄交互。':
    'The pathway result is marked as a recorded interaction only when both drugs are selected and the interaction layer is on.',
  '來源記載 valproate 可降低 lamotrigine 清除並提高其濃度或血中濃度。':
    'The source records that valproate can reduce lamotrigine clearance and raise its concentration or blood level.',
  '已存來源沒有寫明 valproate 抑制葡萄糖醛酸化或 UGT，因此不新增 valproate 的自身抑制路徑，也不把此觀察送進主圖計算。':
    'The stored sources do not state that valproate inhibits glucuronidation or UGT, so no own inhibition path is added for valproate and this observation is not sent into the main-graph calculation.',
  '抗血小板作用較弱，方向仍是抑制，不是逆轉。':
    'The antiplatelet effect is weaker. The direction remains inhibition, not reversal.',
  '第一版只表示活化方向，不計算基因型、濃度或活性代謝物比例。':
    'This version shows the activation direction only. It does not calculate genotype, concentration, or the active-metabolite fraction.',
  '酯酶水解成無活性酸的路徑未在本版建成。':
    'The esterase hydrolysis path to an inactive acid is not built in this version.',
  '底物身分本身不構成已證實交互。':
    'Substrate identity alone is not a confirmed interaction.',
  '第一版不把 omeprazole 暴露接到胃酸路徑。':
    'This version does not connect omeprazole exposure to the gastric-acid path.',
  '只記錄自身抑制，不寫出被影響的其他藥物。':
    'Only the drug’s own inhibition is recorded. Other affected drugs are not named.',
  '抑制強度與時間過程不在第一版計算。':
    'Inhibition strength and time course are not calculated in this version.',
  '暴露改變停在第 4 欄。發作或其他下游未接上，不自動給方向。':
    'Exposure change stops at column 4. Seizure or other downstream results are not connected, and no direction is assigned automatically.',
  '個別 UGT 同工酶未拆分。腎功能情境未接入推論。':
    'Individual UGT isoforms are not separated. Renal-function context is not connected to inference.',
  '只記錄自身底物路徑。沒有已覆核的轉運體交互紀錄前，不顯示為已知交互。':
    'Only the drug’s own substrate path is recorded. Until a reviewed transporter-interaction record exists, this is not shown as a known interaction.',
  '外排部位未拆分。原有鈉鉀泵作用不經此暴露改寫。':
    'Efflux sites are not separated. The existing sodium-potassium pump action is not rewritten through this exposure.',
  '共用酶或轉運體不是已證實交互。':
    'A shared enzyme or transporter is not a confirmed interaction.',
  '次要 CYP 途徑未全部建成。':
    'Minor CYP pathways are not all built.',
  '沒有組合紀錄前，不把共用轉運體寫成已知交互。':
    'Until a combination record exists, a shared transporter is not written as a known interaction.',
  '原有因子 Xa 作用不經此暴露改寫。':
    'The existing factor Xa action is not rewritten through this exposure.',
  '只記錄部分原藥經尿排除。不接入腎功能情境，不換算比例。':
    'Only partial parent-drug excretion in urine is recorded. Renal-function context is not connected, and no fraction is converted.',
  '糞便排除未建模。':
    'Faecal excretion is not modelled.',
  '只記錄自身腎臟轉運路徑。沒有組合紀錄前，不顯示為已知交互。':
    'Only the drug’s own renal transport path is recorded. Until a combination record exists, this is not shown as a known interaction.',
  '原有複合體 I 作用不經此暴露改寫。':
    'The existing complex I action is not rewritten through this exposure.',
  '來源寫他汀類可經 OATP1B1 肝臟攝入。沒有組合紀錄前，不顯示為已知交互。':
    'The source states that statins can undergo hepatic uptake through OATP1B1. Until a combination record exists, this is not shown as a known interaction.',
  '原有 HMG-CoA 還原酶作用不經此暴露改寫。':
    'The existing HMG-CoA reductase action is not rewritten through this exposure.',
  '第一版不計算濃度、劑量、效應大小或基因型。':
    'This version does not calculate concentration, dose, effect size, or genotype.',
  '模型只給定性比較。':
    'The model gives a qualitative comparison only.',
};

export function comparisonLabelEn(marker: ComparisonMarker): string {
  return COMPARISON_LABEL_EN[marker];
}

export function ddiMarkerLabelEn(marker: ComparisonMarker): string {
  return `DDI ${comparisonLabelEn(marker)}`;
}

export function displayMedicalTextEn(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  if (MEDICAL_TEXT_EN[trimmed]) return MEDICAL_TEXT_EN[trimmed];
  const withoutModelNote = trimmed
    .replace('模型只給定性比較。', '')
    .replace('模型只給定性比較', '')
    .trim();
  if (MEDICAL_TEXT_EN[withoutModelNote]) return MEDICAL_TEXT_EN[withoutModelNote];
  return trimmed;
}

export function findingStatusLabelEn(status: string): string {
  if (status === 'recorded') return 'Recorded interaction';
  if (status === 'unconfirmed') return 'Unconfirmed';
  return 'Unrecorded';
}
