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
    titleZh: 'Volume depletion state',
    descriptionZh: 'Affects the starting point of effective circulating blood volume and renal perfusion reserve, and modulates the sensitivity for triggering renal hypoperfusion/AKI risk.',
    offValue: 'normal',
    offLabel: 'normal',
    offLabelZh: 'Euvolemia',
    onValue: 'depleted',
    onLabel: 'depleted',
    onLabelZh: 'Volume depletion',
  },
  {
    key: 'asthma',
    title: 'Asthma',
    titleZh: 'Asthma context',
    descriptionZh: 'Affects airway smooth muscle $\\beta_2$ receptor maintenance tone, determining the starting point of bronchospasm risk for non-selective $\\beta$-blockade.',
    offValue: 'absent',
    offLabel: 'absent',
    offLabelZh: 'No asthma',
    onValue: 'present',
    onLabel: 'present',
    onLabelZh: 'Asthma',
  },
  {
    key: 'nsaidSensitivity',
    title: 'NSAID airway sensitivity',
    titleZh: 'NSAID airway sensitivity',
    descriptionZh: 'Not all asthma patients are sensitive to NSAIDs; airway risk of arachidonic acid shunting to leukotrienes is expressed only when present.',
    offValue: 'absent',
    offLabel: 'absent',
    offLabelZh: 'No history of sensitivity',
    onValue: 'present',
    onLabel: 'present',
    onLabelZh: 'Known sensitive.',
  },
  {
    key: 'renalBaseline',
    title: 'Reduced renal baseline',
    titleZh: 'Low baseline renal function',
    descriptionZh: 'Classification context; low baseline renal functional reserve is more sensitive to glomerular filtration pressure changes and afferent/efferent arteriolar regulation.',
    offValue: 'normal',
    offLabel: 'normal',
    offLabelZh: 'General baseline',
    onValue: 'reduced',
    onLabel: 'reduced',
    onLabelZh: 'Low reserve',
  },
  {
    key: 'diabetes',
    title: 'Diabetes context',
    titleZh: 'Blood glucose / diabetes context',
    descriptionZh: 'Affects visible scenarios related to hypoglycemia awareness and $\\beta$-blocker masking of sympathetic symptoms such as palpitations.',
    offValue: 'absent',
    offLabel: 'absent',
    offLabelZh: 'No diabetes',
    onValue: 'present',
    onLabel: 'present',
    onLabelZh: 'diabetic context',
  },
  {
    key: 'baroreflex',
    title: 'Attenuated baroreflex',
    titleZh: 'Attenuated baroreflex',
    descriptionZh: 'General reflex (normal) activates arterial baroreceptor negative feedback (BP → SNS); calculated only in "complete results" mode.',
    offValue: 'normal',
    offLabel: 'normal',
    offLabelZh: 'General reflex',
    onValue: 'attenuated',
    onLabel: 'attenuated',
    onLabelZh: 'Hyporeflexia.',
  },
  {
    key: 'copd',
    title: 'COPD',
    titleZh: 'Chronic obstructive pulmonary disease scenario.',
    descriptionZh: 'Classification context; used to enable qualitative pathways dependent on COPD status, without inputting pulmonary function or blood gas values.',
    offValue: 'absent',
    offLabel: 'absent',
    offLabelZh: 'Not applicable in this context',
    onValue: 'present',
    onLabel: 'present',
    onLabelZh: 'Presence of this condition',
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
