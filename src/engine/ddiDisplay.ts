import { ComparisonMarker } from '../types/pharma';

const COMPARISON_LABEL_EN: Record<ComparisonMarker, string> = {
  stronger: 'stronger',
  weaker: 'weaker',
  similar: 'similar',
  unknown: 'unknown',
};

const MEDICAL_TEXT_EN: Record<string, string> = {
  'Interaction layer disabled. Intrinsic drug efficacy of the acting drug is retained; metabolic interactions are excluded from comparison.':
    'The interaction layer is off. Each drug keeps its own pharmacologic action, and metabolism interactions are not compared.',
  'Metabolic interactions are currently excluded. Drug intrinsic efficacy is retained; metabolic interactions are not included in the comparison.':
    'Metabolism interactions are not counted. Each drug keeps its own pharmacologic action, and metabolism interactions are not compared.',
  'Affected exposure or active product could not be determined, so the comparison is labeled unknown. Decreased effect is not termed reversal.':
    'The affected exposure or active product could not be judged, so the comparison is unknown. A weaker effect is not written as reversal.',
  'Pathway direction cannot be determined from intrinsic action.':
    'The pathway direction could not be judged from the drug’s own action.',
  'Baseline directions with and without the active drug are opposite; weakening cannot be termed reversal, so the comparison is labeled as unknown.':
    'The baseline direction with and without the perpetrator drug is opposite, so a weaker effect cannot be written as reversal. The comparison is unknown.',
  'Interaction recorded.': 'Recorded interaction.',
  'Source observation recorded, but mechanism or autopathway unconfirmed; result is excluded from main graph calculation. Unconfirmed does not equal no interaction.':
    'A source observation is recorded, but the mechanism or the drug’s own path is unconfirmed, so the result does not enter the main-graph calculation. Unconfirmed does not mean there is no interaction.',
  'Potentially related in pathway, but combination unconfirmed. Shared enzyme or transporter does not constitute proven interaction.':
    'The path may be related, but the combination is unconfirmed. A shared enzyme or transporter is not a confirmed interaction.',
  'This combination is unrecorded. Unrecorded does not equal no interaction. Sharing the same enzyme or transporter does not equal proven clinically significant interaction.':
    'This combination is unrecorded. Unrecorded does not mean there is no interaction. Sharing an enzyme or transporter also does not mean a clinically important interaction is confirmed.',
  'Metabolism and interactions in this version are qualitative comparisons only. They do not include concentration, dose, effect size, time course, organ function, or genotype, and they are not prescribing advice. Main-graph +/− remains relative to baseline. Stronger or weaker is a comparison with the same selected drugs after removing the perpetrator drug.':
    'Metabolism and interactions in this version are qualitative comparisons only. They do not include concentration, dose, effect size, time course, organ function, or genotype, and they are not prescribing advice. Main-graph +/− remains relative to baseline. Stronger or weaker is a comparison with the same selected drugs after removing the perpetrator drug.',
  'Clinical significance remains reserved in the source. The model provides only qualitative comparisons.':
    'The source still uses reserved wording about clinical importance. The model gives a qualitative comparison only.',
  'Combined observation of elevated concentration is recorded, but the inhibition mechanism is unconfirmed. Unconfirmed does not equal no interaction. Increased exposure does not automatically override the seizure outcome.':
    'A combination observation of higher concentration is recorded, but the inhibition mechanism is unconfirmed. Unconfirmed does not mean there is no interaction. Higher exposure also does not automatically rewrite seizure results.',
  'Version 1 does not calculate concentration, dose, effect size, or genotype. The Oxford source describes some proton pump inhibitors as CYP2C19 inhibitors and notes this does not apply to pantoprazole.':
    'This version does not calculate concentration, dose, effect size, or genotype. An Oxford source describes some proton-pump inhibitors as CYP2C19 inhibitors and states that this description does not apply to pantoprazole.',
  'Oxford source lists some proton pump inhibitors as CYP2C19 inhibitors and notes this description does not apply to pantoprazole.':
    'An Oxford source describes some proton-pump inhibitors as CYP2C19 inhibitors and states that this description does not apply to pantoprazole.',
  'Path result is marked as a recorded interaction only when both drugs are selected and the interaction layer is enabled.':
    'The pathway result is marked as a recorded interaction only when both drugs are selected and the interaction layer is on.',
  'Source notes valproate can decrease lamotrigine clearance and increase its concentration or blood level.':
    'The source records that valproate can reduce lamotrigine clearance and raise its concentration or blood level.',
  'The saved source does not specify valproate inhibition of glucuronidation or UGT; therefore, the valproate autoinhibition pathway is not added, and this observation is not included in the main graph calculation.':
    'The stored sources do not state that valproate inhibits glucuronidation or UGT, so no own inhibition path is added for valproate and this observation is not sent into the main-graph calculation.',
  'Weaker antiplatelet effect, direction remains inhibition, not reversal.':
    'The antiplatelet effect is weaker. The direction remains inhibition, not reversal.',
  'Version 1 indicates activation direction only, without calculating genotype, concentration, or active metabolite ratios.':
    'This version shows the activation direction only. It does not calculate genotype, concentration, or the active-metabolite fraction.',
  'The esterase hydrolysis pathway to inactive acids is not built in this version.':
    'The esterase hydrolysis path to an inactive acid is not built in this version.',
  'Substrate identity alone does not constitute a proven interaction.':
    'Substrate identity alone is not a confirmed interaction.',
  'Version 1 does not connect omeprazole exposure to the gastric acid pathway.':
    'This version does not connect omeprazole exposure to the gastric-acid path.',
  'Record only self-inhibition, excluding affected other drugs.':
    'Only the drug’s own inhibition is recorded. Other affected drugs are not named.',
  'Inhibition potency and time course are not calculated in the first version.':
    'Inhibition strength and time course are not calculated in this version.',
  'Exposure change stops at column 4. Attacks or other downstream events are not connected and direction is not automatically assigned.':
    'Exposure change stops at column 4. Seizure or other downstream results are not connected, and no direction is assigned automatically.',
  'Individual UGT isoenzymes are not split. Renal function context is not integrated into inference.':
    'Individual UGT isoforms are not separated. Renal-function context is not connected to inference.',
  'Record only self-substrate pathways. Do not display as a known interaction without verified transporter interaction records.':
    'Only the drug’s own substrate path is recorded. Until a reviewed transporter-interaction record exists, this is not shown as a known interaction.',
  'Efflux site not split. Original Na/K pump effect is not rewritten via this exposure.':
    'Efflux sites are not separated. The existing sodium-potassium pump action is not rewritten through this exposure.',
  'Shared enzymes or transporters do not constitute a proven interaction.':
    'A shared enzyme or transporter is not a confirmed interaction.',
  'Minor CYP pathways not fully constructed.':
    'Minor CYP pathways are not all built.',
  'Shared transporters are not listed as known interactions until combination records exist.':
    'Until a combination record exists, a shared transporter is not written as a known interaction.',
  'Original factor Xa action is not overwritten by this exposure.':
    'The existing factor Xa action is not rewritten through this exposure.',
  'Record only partial unchanged drug excretion via urine. Do not integrate into renal function context or convert proportions.':
    'Only partial parent-drug excretion in urine is recorded. Renal-function context is not connected, and no fraction is converted.',
  'unformed stool elimination':
    'Faecal excretion is not modelled.',
  'Record only self-renal transport pathways. Do not display as a known interaction without combination records.':
    'Only the drug’s own renal transport path is recorded. Until a combination record exists, this is not shown as a known interaction.',
  'Original complex I action is not overwritten by this exposure.':
    'The existing complex I action is not rewritten through this exposure.',
  'Source states statins undergo hepatic uptake via OATP1B1. Not displayed as a known interaction prior to combination records.':
    'The source states that statins can undergo hepatic uptake through OATP1B1. Until a combination record exists, this is not shown as a known interaction.',
  'Original HMG-CoA reductase action is not overwritten by this exposure.':
    'The existing HMG-CoA reductase action is not rewritten through this exposure.',
  'Version 1 does not calculate concentration, dose, effect size, or genotype.':
    'This version does not calculate concentration, dose, effect size, or genotype.',
  'Model provides qualitative comparison only.':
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
    .replace('Model provides qualitative comparison only.', '')
    .replace('Model provides qualitative comparison only', '')
    .trim();
  if (MEDICAL_TEXT_EN[withoutModelNote]) return MEDICAL_TEXT_EN[withoutModelNote];
  return trimmed;
}

export function findingStatusLabelEn(status: string): string {
  if (status === 'recorded') return 'Recorded interaction';
  if (status === 'unconfirmed') return 'Unconfirmed';
  return 'Unrecorded';
}
