/**
 * Common diagnostic tests ordered in Bangladesh, with short names doctors type.
 * Curated list (names only); `a` = aliases matched while typing.
 */
export interface DiagnosticTest { name: string; group: string; a?: string[] }

const t = (group: string, rows: (string | [string, ...string[]])[]): DiagnosticTest[] =>
  rows.map((r) => (typeof r === "string" ? { name: r, group } : { name: r[0], group, a: r.slice(1) }));

export const DIAGNOSTIC_TESTS: DiagnosticTest[] = [
  ...t("Haematology", [
    ["CBC", "complete blood count", "cbc with esr"], ["ESR", "erythrocyte sedimentation rate"], ["Hb%", "haemoglobin", "hemoglobin"],
    ["Platelet count"], ["TC, DC", "total count", "differential count"], ["PBF", "peripheral blood film"], ["Reticulocyte count"],
    ["Blood grouping & Rh typing", "blood group"], ["BT, CT", "bleeding time", "clotting time"], ["PT/INR", "prothrombin time", "inr"],
    ["APTT", "aptt"], ["D-dimer"], ["Fibrinogen"], ["Hb electrophoresis", "thalassemia"], ["Malaria parasite (MP)", "mp", "ict malaria"],
    ["Serum ferritin", "ferritin"], ["Serum iron, TIBC", "iron", "tibc"], ["Vitamin B12"], ["Folic acid", "folate"], ["Coombs test", "dct", "ict"],
  ]),
  ...t("Diabetes", [
    ["FBS", "fasting blood sugar", "fasting glucose"], ["RBS", "random blood sugar"], ["2HABF", "2 hours after breakfast", "pp sugar", "ppbs"],
    ["HbA1c", "glycated haemoglobin"], ["OGTT", "oral glucose tolerance"], ["Urine for sugar"], ["Serum insulin (fasting)", "insulin"], ["C-peptide"],
  ]),
  ...t("Kidney", [
    ["S. creatinine", "serum creatinine", "creatinine"], ["Blood urea", "urea", "bun"], ["S. electrolytes", "electrolytes", "na k cl"],
    ["eGFR"], ["S. uric acid", "uric acid"], ["Urine R/M/E", "urine routine", "urine re", "urine rme"], ["Urine C/S", "urine culture"],
    ["Urine ACR", "albumin creatinine ratio", "microalbumin"], ["24 hr urinary protein", "urine protein"], ["S. calcium", "calcium"],
    ["S. phosphate", "phosphate"], ["S. magnesium", "magnesium"], ["Urine for pregnancy test", "pregnancy test", "upt"],
  ]),
  ...t("Liver", [
    ["SGPT (ALT)", "sgpt", "alt"], ["SGOT (AST)", "sgot", "ast"], ["S. bilirubin", "bilirubin"], ["Alkaline phosphatase", "alp"],
    ["LFT", "liver function test"], ["S. albumin", "albumin"], ["Total protein", "s. protein"], ["GGT", "gamma gt"],
    ["HBsAg", "hepatitis b"], ["Anti-HCV", "hepatitis c"], ["Anti-HAV IgM", "hepatitis a"], ["Anti-HEV IgM", "hepatitis e"], ["HBV DNA viral load"],
  ]),
  ...t("Lipid & cardiac", [
    ["Lipid profile", "fasting lipid profile", "cholesterol"], ["S. cholesterol"], ["S. triglyceride", "tg"], ["Troponin I", "trop i"],
    ["CK-MB", "ckmb"], ["NT-proBNP", "bnp"], ["ECG", "ekg"], ["Echocardiography", "echo"], ["ETT", "exercise tolerance test", "stress test"],
    ["Holter monitoring"], ["ABPM", "24 hr bp"], ["Coronary angiogram", "cag"],
  ]),
  ...t("Thyroid & hormones", [
    ["TSH"], ["FT4", "free t4"], ["FT3", "free t3"], ["T3, T4, TSH", "thyroid function", "tft"], ["Anti-TPO"],
    ["S. prolactin", "prolactin"], ["LH, FSH", "lh", "fsh"], ["S. testosterone", "testosterone"], ["Estradiol (E2)"], ["Progesterone"],
    ["Beta-hCG", "bhcg"], ["S. cortisol", "cortisol"], ["Vitamin D (25-OH)", "vit d"], ["PTH", "parathyroid hormone"], ["AMH"],
  ]),
  ...t("Infection & serology", [
    ["Widal test", "widal"], ["Blood C/S", "blood culture"], ["Typhidot", "typhoid igm"], ["Dengue NS1 Ag", "ns1", "dengue"],
    ["Dengue IgM/IgG", "dengue antibody"], ["CRP", "c reactive protein"], ["Procalcitonin"], ["ASO titre", "aso"], ["RA test", "rheumatoid factor", "ra factor"],
    ["Anti-CCP"], ["ANA"], ["Anti-dsDNA"], ["VDRL", "syphilis"], ["TPHA"], ["HIV 1+2", "hiv"], ["Chikungunya IgM"], ["Febrile antigen"],
    ["Mantoux test", "mt", "tuberculin"], ["Sputum for AFB", "afb"], ["GeneXpert MTB/RIF", "genexpert"], ["Sputum C/S"], ["Throat swab C/S"],
    ["Pus C/S", "wound swab"], ["Stool R/M/E", "stool routine", "stool re"], ["Stool C/S"], ["Stool for OBT", "occult blood"], ["H. pylori Ag (stool)", "h pylori"],
    ["COVID-19 RT-PCR", "covid"], ["Kala-azar rK39", "rk39"], ["Leptospira IgM"], ["Brucella"],
  ]),
  ...t("Imaging", [
    ["Chest X-ray P/A view", "cxr", "x ray chest"], ["X-ray KUB", "kub"], ["X-ray L/S spine", "lumbar spine x ray"], ["X-ray cervical spine"],
    ["X-ray knee joint", "knee x ray"], ["X-ray PNS", "pns"], ["X-ray abdomen erect"], ["USG of whole abdomen", "usg", "ultrasound abdomen"],
    ["USG of lower abdomen"], ["USG of HBS", "hbs"], ["USG of KUB"], ["USG of pregnancy profile", "obstetric usg", "pregnancy usg"],
    ["TVS", "transvaginal"], ["USG of thyroid"], ["USG of breast"], ["Doppler study", "doppler"], ["CT scan of brain", "ct brain"],
    ["CT scan of chest", "hrct"], ["CT scan of abdomen"], ["MRI of brain", "mri brain"], ["MRI of L/S spine", "mri spine"], ["MRI of knee"],
    ["Mammography"], ["DEXA scan", "bone density"], ["OPG", "dental x ray"],
  ]),
  ...t("Endoscopy & others", [
    ["Upper GI endoscopy", "endoscopy", "ugie"], ["Colonoscopy"], ["Sigmoidoscopy"], ["Spirometry", "pft", "lung function"], ["EEG"],
    ["NCS", "nerve conduction"], ["EMG"], ["FNAC"], ["Biopsy & histopathology", "histopathology"], ["Pap smear", "via"], ["Semen analysis"],
    ["Audiometry", "pta"], ["Tympanometry"], ["Visual acuity", "va"], ["Fundoscopy"], ["IOP", "intraocular pressure"],
  ]),
  ...t("Tumour markers", [
    ["PSA", "prostate specific antigen"], ["CEA"], ["CA-125", "ca 125"], ["CA 19-9"], ["AFP", "alpha fetoprotein"], ["CA 15-3"],
  ]),
];

/** Prefix/contains match on name and aliases, best first. */
export function searchTests(q: string, limit = 10): DiagnosticTest[] {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  const score = (x: DiagnosticTest) => {
    const names = [x.name.toLowerCase(), ...(x.a ?? [])];
    if (names.some((n) => n === s)) return 0;
    if (names.some((n) => n.startsWith(s))) return 1;
    if (names.some((n) => n.split(/[\s,/()-]+/).some((w) => w.startsWith(s)))) return 2;
    if (names.some((n) => n.includes(s))) return 3;
    return 9;
  };
  return DIAGNOSTIC_TESTS.map((x) => [score(x), x] as const).filter(([sc]) => sc < 9)
    .sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length).slice(0, limit).map(([, x]) => x);
}
