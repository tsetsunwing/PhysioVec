import { SourceReference } from '../types/pharma';

export const DATA_SOURCES: SourceReference[] = [
  {
    id: 'src-chembl-34',
    database: 'ChEMBL',
    title: 'ChEMBL Bioactivity & Mechanism of Action Vocabulary',
    version: 'ChEMBL 34 (candidate import)',
    accession: 'ACTION_TYPE / mechanism_of_action',
    species: 'Homo sapiens',
    assayType: 'Binding / Functional mechanism',
    license: 'CC BY-SA 3.0',
    reviewStatus: 'unverified',
    requiresNetwork: true,
    notesZh:
      '保留 ChEMBL 原始 ACTION_TYPE 與版本。自動對應為單字動詞不等於經人手核對之因果方向；未核對項目須於介面標示「未核對」。',
    url: 'https://www.ebi.ac.uk/chembl/',
  },
  {
    id: 'src-bindingdb',
    database: 'BindingDB',
    title: 'BindingDB Protein-Ligand Affinity Archive',
    version: '2025 snapshot (reference metadata only)',
    species: 'Homo sapiens',
    assayType: 'Ki / IC50 / Kd',
    license: 'CC BY 3.0',
    reviewStatus: 'unverified',
    requiresNetwork: true,
    notesZh:
      '第一版僅保存參考親和力供日後階段盤點，不換算成劑量依賴或作用強度，亦不以結合親和力推測激動或拮抗方向。',
    url: 'https://www.bindingdb.org/',
  },
  {
    id: 'src-drugbank',
    database: 'DrugBank',
    title: 'DrugBank Open Vocabulary & Target Inventory',
    version: '5.1.x (needs license check for reuse)',
    license: 'Academic / CC BY-NC 4.0 (restricted commercial use)',
    reviewStatus: 'unverified',
    requiresNetwork: true,
    notesZh:
      '需先核對下載、再分發及商業授權範圍。僅作為標的與藥代参考欄位索引，未人手核對項目維持標示「未核對」。',
    url: 'https://go.drugbank.com/',
  },
  {
    id: 'src-primekg',
    database: 'PrimeKG',
    title: 'Precision Medicine Knowledge Graph (Candidate Links)',
    version: 'PrimeKG v1',
    license: 'CC0 / Public Research Dataset (verify per edge)',
    reviewStatus: 'insufficient',
    requiresNetwork: true,
    notesZh:
      'PrimeKG 可用來尋找候選關聯，但缺乏完整組織位置與促進／抑制方向，不能直接作為已驗證之因果圖。',
    url: 'https://zitniklab.hms.harvard.edu/projects/PrimeKG/',
  },
  {
    id: 'src-curated-raas',
    database: 'Curated Literature',
    title: 'Renal Hemodynamics, RAAS & Triple Whammy Physiology',
    version: 'PhysioVec Core v0.1',
    species: 'Homo sapiens',
    license: 'Internal curation notes',
    reviewStatus: 'verified',
    requiresNetwork: false,
    notesZh:
      '整理自腎臟生理與標準藥理學教科書（ACE/Ang II/AT1 出球小動脈、NKCC2 利尿與管球回饋、COX/PGE2 入球小動脈舒張）。僅定性方向，非臨床數值預測。',
  },
  {
    id: 'src-curated-cv',
    database: 'Curated Literature',
    title: 'Cardiovascular Vasodilation & Baroreceptor Reflex',
    version: 'PhysioVec Core v0.1',
    species: 'Homo sapiens',
    license: 'Internal curation notes',
    reviewStatus: 'verified',
    requiresNetwork: false,
    notesZh:
      '整理自血管平滑肌 Cav1.2 阻斷、總外周阻力下降、血壓下降引發之動脈壓力反射與交感 β1 心率路徑。心率上升不等同必然出現臨床心動過速。',
  },
  {
    id: 'src-curated-resp',
    database: 'Curated Literature',
    title: 'Airway β2 Adrenergic Tone & ACE–Bradykinin Cough Axis',
    version: 'PhysioVec Core v0.1',
    species: 'Homo sapiens',
    license: 'Internal curation notes',
    reviewStatus: 'verified',
    requiresNetwork: false,
    notesZh:
      '涵蓋非選擇性 β 阻斷劑阻斷氣道 β2 並於哮喘情境提升支氣管痙攣風險之定性路徑，以及 ACE 紅線 degrade Bradykinin 之乾咳路徑。',
  },
  {
    id: 'src-curated-cv-library',
    database: 'Curated Literature',
    title: 'Cardiovascular Library Batch: Antihypertensive, Antianginal, Antiarrhythmic, Inotrope & Fibrinolytic Classes',
    version: 'PhysioVec Library batch 1 (unverified)',
    species: 'Homo sapiens',
    license: 'Internal curation notes',
    reviewStatus: 'unverified',
    requiresNetwork: false,
    notesZh:
      '依醫院管理局藥物名冊心血管類別整理之定性機制初稿。只保存方向與關係，未逐條人手核對，介面維持「未核對」。',
  },
  {
    id: 'src-curated-diuretic-library',
    database: 'Curated Literature',
    title: 'Diuretic and Renal Library Batch: Loop, Thiazide, ENaC, MRA & Osmotic Classes',
    version: 'PhysioVec Library batch 1 (unverified)',
    species: 'Homo sapiens',
    license: 'Internal curation notes',
    reviewStatus: 'unverified',
    requiresNetwork: false,
    notesZh:
      '依醫院管理局藥物名冊利尿劑類別整理之定性機制初稿。只保存方向與關係，未逐條人手核對，介面維持「未核對」。',
  },
  {
    id: 'src-curated-lipid-library',
    database: 'Curated Literature',
    title: 'Lipid-regulating Library Batch: Statin, Ezetimibe, Fibrate, PCSK9 & Bile-acid Sequestrant Classes',
    version: 'PhysioVec Library batch 1 (unverified)',
    species: 'Homo sapiens',
    license: 'Internal curation notes',
    reviewStatus: 'unverified',
    requiresNetwork: false,
    notesZh:
      '依醫院管理局藥物名冊血脂調節類別整理之定性機制初稿。只保存方向與關係，未逐條人手核對，介面維持「未核對」。',
  },
  {
    id: 'src-curated-unverified-ext',
    database: 'Curated Literature',
    title: 'Extended Six-System Exploratory Pathways (Pending Review)',
    version: 'PhysioVec Draft v0.1',
    species: 'Homo sapiens',
    license: 'Internal draft',
    reviewStatus: 'unverified',
    requiresNetwork: false,
    notesZh:
      '中樞、消化、代謝與凝血等跨系統延伸路徑之初稿，仍待逐條人手核對臨床條件與文獻來源，推導結果標示為「未核對」。',
  },
];

export const SOURCE_MAP = Object.fromEntries(DATA_SOURCES.map((s) => [s.id, s]));
