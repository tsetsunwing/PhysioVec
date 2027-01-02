/**
 * Library-building scope: maps the hospital drug catalogue categories (藥物類別,
 * HA/BNF-style, 88 values) to PhysioVec system groups and build batches.
 * batch 1 = clearest physiology; 2 = next; 3 = later; 'special' = not modelled as causal graph.
 * Data only. Never add drug- or node-specific logic elsewhere based on this file.
 */
export type LibraryBatch = 1 | 2 | 3 | 'special';

export interface DrugClassGroup {
  id: string;
  nameZh: string;
  batch: LibraryBatch;
  catalogueClasses: string[];
}

export const DRUG_CLASS_GROUPS: DrugClassGroup[] = [
  { id: 'cardiovascular', nameZh: 'Cardiovascular', batch: 1, catalogueClasses: ['HYPERTENSION AND HEART FAILURE', 'BETA-ADRENOCEPTOR BLOCKING DRUGS', 'NITRATES / CALCIUM-CHANNEL BLOCKERS / AND OTHER ANTIANGINAL DRUGS', 'ANTI-ARRHYTHMIC DRUGS', 'POSITIVE INOTROPIC DRUGS', 'STABLE ANGINA / ACUTE CORONARY SYNDROMES / AND FIBRINOLYSIS', 'MISCELLANEOUS (CARDIOVASCULAR SYSTEM)'] },
  { id: 'diuretic-renal', nameZh: 'Diuretics and kidney', batch: 1, catalogueClasses: ['DIURETICS'] },
  { id: 'lipid', nameZh: 'Blood lipids', batch: 1, catalogueClasses: ['LIPID-REGULATING DRUGS'] },
  { id: 'coagulation', nameZh: 'Coagulation', batch: 1, catalogueClasses: ['ANTICOAGULANTS AND PROTAMINE', 'ANTIPLATELET DRUGS', 'ANTIFIBRINOLYTIC DRUGS AND HAEMOSTATICS', 'LOCAL SCLEROSANTS'] },
  { id: 'respiratory', nameZh: 'Respiration', batch: 1, catalogueClasses: ['BRONCHODILATORS', 'CROMOGLICATE AND RELATED THERAPY AND LEUKOTRIENE RECEPTOR ANTAGONISTS', 'SYMPATHOMIMETICS', 'MUCOLYTICS', 'COUGH PREPARATIONS', 'RESPIRATORY STIMULANTS AND PULMONARY SURFACTANTS', 'MISCELLANEOUS (RESPIRATORY SYSTEM)'] },
  { id: 'endocrine-diabetes', nameZh: 'Diabetes and endocrinology', batch: 1, catalogueClasses: ['DRUGS USED IN DIABETES', 'THYROID AND ANTITHYROID DRUGS', 'CORTICOSTEROIDS', 'OTHER ENDOCRINE DRUGS', 'HYPOTHALAMIC AND PITUITARY HORMONES AND ANTI-OESTROGENS', 'MISCELLANEOUS (ENDOCRINE SYSTEM)'] },
  { id: 'fluid-electrolyte', nameZh: 'Fluid and electrolytes', batch: 1, catalogueClasses: ['FLUIDS AND ELECTROLYTES', 'MINERALS'] },
  { id: 'psychiatric', nameZh: 'Central: Psychiatry', batch: 2, catalogueClasses: ['DRUGS USED IN PSYCHOSES AND RELATED DISORDERS', 'ANTIDEPRESSANT DRUGS', 'HYPNOTICS AND ANXIOLYTICS', 'CNS STIMULANTS AND OTHER DRUGS USED FOR ATTENTION DEFICIT HYPERACTIVITY DISORDER', 'DRUGS USED IN SUBSTANCE DEPENDENCE', 'DRUGS FOR DEMENTIA'] },
  { id: 'neurology', nameZh: 'Central: Neurology', batch: 2, catalogueClasses: ['ANTIEPILEPTICS', 'DRUGS USED IN PARKINSONISM AND RELATED DISORDERS', 'DRUGS USED IN NEUROMUSCULAR DISORDERS', 'MISCELLANEOUS (CENTRAL NERVOUS SYSTEM)'] },
  { id: 'pain-anaesthesia', nameZh: 'Pain and anesthesia.', batch: 2, catalogueClasses: ['ANALGESICS', 'GENERAL ANAESTHESIA', 'LOCAL ANAESTHESIA', 'LOCAL ANAESTHETICS', 'MISCELLANEOUS (ANAESTHESIA)'] },
  { id: 'gi', nameZh: 'Gastrointestinal tract', batch: 2, catalogueClasses: ['DYSPEPSIA AND GASTRO-OESOPHAGEAL REFLUX DISEASE', 'ANTISECRETORY DRUGS AND MUCOSAL PROTECTANTS', 'ANTISPASMODICS AND OTHER DRUGS ALTERING GUT MOTILITY', 'LAXATIVES', 'CHRONIC BOWEL DISORDERS', 'ACUTE DIARRHOEA', 'DRUGS AFFECTING INTESTINAL SECRETIONS', 'DRUGS USED IN NAUSEA AND VERTIGO'] },
  { id: 'uro-obgyn', nameZh: 'Urology and obstetrics/gynecology', batch: 2, catalogueClasses: ['DRUGS FOR GENITO-URINARY DISORDERS', 'DRUGS USED IN OBSTETRICS', 'SEX HORMONES', 'CONTRACEPTIVES', 'TREATMENT OF VAGINAL AND VULVAL CONDITIONS', 'MISCELLANEOUS (OBSTETRICS / GYNAECOLOGY / AND URINARY-TRACT DISORDERS)'] },
  { id: 'bone-rheum', nameZh: 'Bone and rheumatology.', batch: 2, catalogueClasses: ['DRUGS AFFECTING BONE METABOLISM', 'DRUGS USED IN RHEUMATIC DISEASES AND GOUT', 'DRUGS FOR THE RELIEF OF SOFT-TISSUE INFLAMMATION'] },
  { id: 'allergy-immune', nameZh: 'Allergy and immunology', batch: 2, catalogueClasses: ['ANTIHISTAMINES / HYPOSENSITISATION AND ALLERGIC EMERGENCIES', 'DRUGS AFFECTING THE IMMUNE RESPONSE', 'IMMUNOGLOBULINS'] },
  { id: 'anti-infective', nameZh: 'Anti-infection', batch: 3, catalogueClasses: ['ANTIBACTERIAL DRUGS', 'ANTIVIRAL DRUGS', 'ANTIFUNGAL DRUGS', 'ANTIPROTOZOAL DRUGS', 'ANTHELMINTICS'] },
  { id: 'oncology', nameZh: 'Tumor', batch: 3, catalogueClasses: ['CYTOTOXIC DRUGS', 'SEX HORMONES AND HORMONE ANTAGONISTS IN MALIGNANT DISEASE'] },
  { id: 'eye-ent', nameZh: 'EENT', batch: 3, catalogueClasses: ['TREATMENT OF GLAUCOMA', 'MYDRIATICS AND CYCLOPLEGICS', 'ANTI-INFECTIVE EYE PREPARATIONS', 'MISCELLANEOUS OPHTHALMIC PREPARATIONS', 'MISCELLANEOUS (EYE)', 'DRUGS ACTING ON THE EAR', 'DRUGS ACTING ON THE NOSE', 'DRUGS ACTING ON THE OROPHARYNX', 'SYSTEMIC NASAL DECONGESTANTS', 'MISCELLANEOUS (EAR / NOSE / AND OROPHARYNX)'] },
  { id: 'skin-topical', nameZh: 'Skin and local', batch: 3, catalogueClasses: ['PREPARATIONS FOR ECZEMA AND PSORIASIS', 'TOPICAL CORTICOSTEROIDS', 'CORTICOSTEROIDS AND OTHER ANTI-INFLAMMATORY PREPARATIONS', 'ANTI-INFECTIVE SKIN PREPARATIONS', 'EMOLLIENT AND BARRIER PREPARATIONS', 'ACNE AND ROSACEA', 'MISCELLANEOUS (SKIN)', 'TOPICAL LOCAL ANAESTHETICS AND ANTIPRURITICS', 'LOCAL PREPARATIONS FOR ANAL AND RECTAL DISORDERS', 'TOPICAL CIRCULATORY PREPARATIONS'] },
  { id: 'nutrition-blood', nameZh: 'Nutrition and blood', batch: 3, catalogueClasses: ['ANAEMIAS AND SOME OTHER BLOOD DISORDERS', 'VITAMINS', 'INTRAVENOUS NUTRITION', 'ORAL NUTRITION', 'MISCELLANEOUS (NUTRITION AND BLOOD)', 'ANTIFIBROTICS'] },
  { id: 'non-causal', nameZh: 'Non-causal model', batch: 'special', catalogueClasses: ['VACCINES AND ANTISERA', 'RADIOPHARMACEUTICALS', 'OXYGEN', 'DRUGS USED IN EMERGENCY TREATMENT OF POISONING', 'MISCELLANEOUS ITEMS', 'SKIN CLEANSERS / ANTISEPTICS / AND DESLOUGHING AGENTS'] },
];
