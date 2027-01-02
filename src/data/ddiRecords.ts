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
    pharmacodynamicEffect: 'Weaker antiplatelet effect, direction remains inhibition, not reversal.',
    conditionsZh: 'Path result is marked as a recorded interaction only when both drugs are selected and the interaction layer is enabled.',
    limitsZh: 'Version 1 does not calculate concentration, dose, effect size, or genotype. The Oxford source describes some proton pump inhibitors as CYP2C19 inhibitors and notes this does not apply to pantoprazole.',
    uncertaintyZh: 'Clinical significance remains reserved in the source. The model provides only qualitative comparisons.',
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
    conditionsZh: 'Source notes valproate can decrease lamotrigine clearance and increase its concentration or blood level.',
    limitsZh: 'The saved source does not specify valproate inhibition of glucuronidation or UGT; therefore, the valproate autoinhibition pathway is not added, and this observation is not included in the main graph calculation.',
    uncertaintyZh: 'Combined observation of elevated concentration is recorded, but the inhibition mechanism is unconfirmed. Unconfirmed does not equal no interaction. Increased exposure does not automatically override the seizure outcome.',
    sourceId: 'src-katzung-14-metabolism',
    versionOrDate: 'Katzung 14e; Oxford Practical Drug Therapy',
    reviewStatus: 'unverified',
    mayEnterMainGraph: false,
  },
];

export const DDI_RECORD_MAP = Object.fromEntries(DDI_RECORDS.map((r) => [r.id, r]));
