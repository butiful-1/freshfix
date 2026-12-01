// ─────────────────────────────────────────────────────────────────────────
// HEALTH & NUTRITION SOURCE REGISTRY
// ─────────────────────────────────────────────────────────────────────────
// Every health-related statement, diet-style definition and nutrition number
// in Old2New points at one or more of these entries (App Store Guideline
// 1.4.1). Each entry is a primary or authoritative source: U.S. government
// agencies (USDA, FDA, NIH, CDC), recognized professional bodies, or
// peer-reviewed research. No blogs, no supplier pages.
//
// `topics` are the keys the UI uses to pull the right sources next to a
// recommendation (see SourcesLink.jsx). `accessed` is the date the link was
// last verified to resolve (scripts/check-health-links.mjs).

export const SOURCE_TOPICS = {
  'nutrition-estimates': 'How nutrition values are estimated',
  'diabetic-friendly':   'Diabetic Friendly',
  'glp1-friendly':       'GLP-1 Friendly',
  'mediterranean':       'Mediterranean',
  'high-protein':        'High Protein',
  'keto':                'Keto',
  'low-sugar':           'Low Sugar & added sugar',
  'low-calorie':         'Low Calorie & weight management',
  'fiber':               'Fiber',
  'sodium':              'Sodium',
  'saturated-fat':       'Saturated fat & heart health',
  'portions':            'Portions & serving sizes',
  'allergens':           'Food allergens',
  'sweeteners':          'Sugar substitutes',
  'anti-inflammatory':   'Anti-inflammatory eating',
  'glycemic-index':      'Glycemic index',
}

export const HEALTH_SOURCES = [
  {
    id: 'usda-fdc',
    org: 'U.S. Department of Agriculture, Agricultural Research Service',
    title: 'FoodData Central',
    url: 'https://fdc.nal.usda.gov/',
    subject: 'Reference nutrient composition of foods — the basis for calorie and macronutrient estimates.',
    topics: ['nutrition-estimates', 'high-protein', 'fiber'],
    accessed: '2026-10-08',
  },
  {
    id: 'dga-2020-2025',
    org: 'U.S. Department of Agriculture & U.S. Department of Health and Human Services',
    title: 'Dietary Guidelines for Americans, 2020–2025',
    url: 'https://www.dietaryguidelines.gov/',
    subject: 'Healthy dietary patterns; limits on added sugars (<10% of calories), saturated fat (<10% of calories) and sodium (<2,300 mg/day); the Healthy Mediterranean-Style dietary pattern; protein foods and whole grains.',
    topics: ['mediterranean', 'low-sugar', 'saturated-fat', 'sodium', 'high-protein', 'fiber', 'portions', 'low-calorie', 'diabetic-friendly', 'glp1-friendly'],
    accessed: '2026-10-08',
  },
  {
    id: 'fda-daily-value',
    org: 'U.S. Food and Drug Administration',
    title: 'Daily Value on the Nutrition and Supplement Facts Labels',
    url: 'https://www.fda.gov/food/nutrition-facts-label/daily-value-nutrition-and-supplement-facts-labels',
    subject: 'Daily Values used on food labels (e.g. fiber 28 g, added sugars 50 g, sodium 2,300 mg, saturated fat 20 g, protein 50 g, based on a 2,000-calorie diet).',
    topics: ['nutrition-estimates', 'fiber', 'low-sugar', 'sodium', 'saturated-fat', 'portions'],
    accessed: '2026-10-08',
  },
  {
    id: 'fda-label-guide',
    org: 'U.S. Food and Drug Administration',
    title: 'How to Understand and Use the Nutrition Facts Label',
    url: 'https://www.fda.gov/food/nutrition-facts-label/how-understand-and-use-nutrition-facts-label',
    subject: 'Serving size, calories, nutrients to get less of (saturated fat, sodium, added sugars) and more of (fiber, protein).',
    topics: ['nutrition-estimates', 'portions', 'fiber', 'low-sugar', 'sodium', 'saturated-fat'],
    accessed: '2026-10-08',
  },
  {
    id: 'fda-added-sugars',
    org: 'U.S. Food and Drug Administration',
    title: 'Added Sugars on the Nutrition Facts Label',
    url: 'https://www.fda.gov/food/nutrition-facts-label/added-sugars-nutrition-facts-label',
    subject: 'What counts as added sugar and why it is listed separately from total sugars.',
    topics: ['low-sugar', 'diabetic-friendly'],
    accessed: '2026-10-08',
  },
  {
    id: 'fda-sodium',
    org: 'U.S. Food and Drug Administration',
    title: 'Sodium in Your Diet',
    url: 'https://www.fda.gov/food/nutrition-education-resources-materials/sodium-your-diet',
    subject: 'Sodium limits, where dietary sodium comes from, and how to use labels to reduce it.',
    topics: ['sodium', 'saturated-fat'],
    accessed: '2026-10-08',
  },
  {
    id: 'fda-sweeteners',
    org: 'U.S. Food and Drug Administration',
    title: 'Aspartame and Other Sweeteners in Food',
    url: 'https://www.fda.gov/food/food-additives-petitions/aspartame-and-other-sweeteners-food',
    subject: 'Regulatory status of high-intensity sweeteners and sugar alcohols, including monk fruit extract, stevia and erythritol.',
    topics: ['sweeteners', 'low-sugar', 'diabetic-friendly', 'keto'],
    accessed: '2026-10-08',
  },
  {
    id: 'fda-food-allergies',
    org: 'U.S. Food and Drug Administration',
    title: 'Food Allergies',
    url: 'https://www.fda.gov/food/food-labeling-nutrition/food-allergies',
    subject: 'The major food allergens, allergen labeling, and why ingredient labels must always be checked.',
    topics: ['allergens'],
    accessed: '2026-10-08',
  },
  {
    id: 'ecfr-101-9',
    org: 'U.S. Government Publishing Office (Electronic Code of Federal Regulations)',
    title: '21 CFR § 101.9 — Nutrition labeling of food',
    url: 'https://www.ecfr.gov/current/title-21/chapter-I/subchapter-B/part-101/subpart-A/section-101.9',
    subject: 'Official rounding rules and tolerances for calories and nutrients on U.S. food labels.',
    topics: ['nutrition-estimates'],
    accessed: '2026-10-08',
  },
  {
    id: 'niddk-diabetes-diet',
    org: 'National Institute of Diabetes and Digestive and Kidney Diseases (NIH)',
    title: 'Healthy Living with Diabetes',
    url: 'https://www.niddk.nih.gov/health-information/diabetes/overview/healthy-living-with-diabetes',
    subject: 'General eating guidance for people with diabetes: carbohydrate awareness, fiber, lean protein, healthy fats, limiting added sugars and sodium; work with your healthcare team.',
    topics: ['diabetic-friendly', 'low-sugar', 'fiber', 'glycemic-index'],
    accessed: '2026-10-08',
  },
  {
    id: 'cdc-diabetes-meal-planning',
    org: 'Centers for Disease Control and Prevention',
    title: 'Diabetes Meal Planning',
    url: 'https://www.cdc.gov/diabetes/healthy-eating/diabetes-meal-planning.html',
    subject: 'The Diabetes Plate approach: half non-starchy vegetables, a quarter lean protein, a quarter carbohydrate foods.',
    topics: ['diabetic-friendly', 'portions'],
    accessed: '2026-10-08',
  },
  {
    id: 'cdc-fiber',
    org: 'Centers for Disease Control and Prevention',
    title: 'Fiber: The Carb That Helps You Manage Diabetes',
    url: 'https://www.cdc.gov/diabetes/healthy-eating/fiber-helps-diabetes.html',
    subject: 'Why dietary fiber matters, recommended intakes, and high-fiber food choices.',
    topics: ['fiber', 'diabetic-friendly'],
    accessed: '2026-10-08',
  },
  {
    id: 'ada-glycemic-index',
    org: 'American Diabetes Association',
    title: 'Understanding Carbs',
    url: 'https://diabetes.org/food-nutrition/understanding-carbs',
    subject: 'Carbohydrate types, fiber, sugar and how carbohydrate choices fit a diabetes eating plan; notes on glycemic index and its limits.',
    topics: ['glycemic-index', 'diabetic-friendly', 'low-sugar'],
    accessed: '2026-10-08',
  },
  {
    id: 'ada-standards-2025',
    org: 'American Diabetes Association',
    title: '5. Facilitating Positive Health Behaviors and Well-being to Improve Health Outcomes: Standards of Care in Diabetes—2025 (Diabetes Care 48, Suppl. 1, S86–S127; PubMed Central)',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11635047/',
    subject: 'Professional clinical guidance, including Section 5 on nutrition therapy and the role of individualized medical nutrition therapy.',
    topics: ['diabetic-friendly'],
    accessed: '2026-10-08',
  },
  {
    id: 'niddk-weight-medications',
    org: 'National Institute of Diabetes and Digestive and Kidney Diseases (NIH)',
    title: 'Prescription Medications to Treat Overweight & Obesity',
    url: 'https://www.niddk.nih.gov/health-information/weight-management/prescription-medications-treat-overweight-obesity',
    subject: 'Overview of GLP-1 receptor agonist medications, how they affect appetite, and the role of a healthcare provider in treatment.',
    topics: ['glp1-friendly'],
    accessed: '2026-10-08',
  },
  {
    id: 'medlineplus-diabetic-diet',
    org: 'MedlinePlus (U.S. National Library of Medicine)',
    title: 'Diabetic Diet',
    url: 'https://medlineplus.gov/diabeticdiet.html',
    subject: 'Plain-language overview of eating with diabetes from the National Library of Medicine, with links to NIH and CDC guidance.',
    topics: ['diabetic-friendly', 'low-sugar'],
    accessed: '2026-10-08',
  },
  {
    id: 'medlineplus-glp1',
    org: 'MedlinePlus (U.S. National Library of Medicine)',
    title: 'Semaglutide Injection — drug information',
    url: 'https://medlineplus.gov/druginfo/meds/a618008.html',
    subject: 'Patient-level information on GLP-1 medication use, common gastrointestinal side effects, and the instruction to follow the prescriber\'s meal-plan advice.',
    topics: ['glp1-friendly'],
    accessed: '2026-10-08',
  },
  {
    id: 'medlineplus-mediterranean',
    org: 'MedlinePlus (U.S. National Library of Medicine)',
    title: 'Mediterranean diet',
    url: 'https://medlineplus.gov/ency/patientinstructions/000110.htm',
    subject: 'Definition of the Mediterranean eating pattern: vegetables, fruits, whole grains, legumes, nuts, olive oil, fish; less red meat, sweets and saturated fat.',
    topics: ['mediterranean', 'saturated-fat'],
    accessed: '2026-10-08',
  },
  {
    id: 'predimed-2018',
    org: 'Estruch R. et al., New England Journal of Medicine 378:e34 (2018) — PubMed record',
    title: 'Primary Prevention of Cardiovascular Disease with a Mediterranean Diet Supplemented with Extra-Virgin Olive Oil or Nuts (PREDIMED)',
    url: 'https://pubmed.ncbi.nlm.nih.gov/29897866/',
    subject: 'Peer-reviewed randomized trial of the Mediterranean dietary pattern.',
    topics: ['mediterranean'],
    accessed: '2026-10-08',
  },
  {
    id: 'medlineplus-saturated-fat',
    org: 'MedlinePlus (U.S. National Library of Medicine)',
    title: 'Facts about saturated fats',
    url: 'https://medlineplus.gov/ency/patientinstructions/000838.htm',
    subject: 'Why swapping saturated fats (butter, lard, fatty meats) for unsaturated fats (olive oil, nuts, fish) is recommended for heart health.',
    topics: ['saturated-fat', 'mediterranean'],
    accessed: '2026-10-08',
  },
  {
    id: 'nasem-dri-macronutrients',
    org: 'National Academies of Sciences, Engineering, and Medicine',
    title: 'Dietary Reference Intakes for Energy, Carbohydrate, Fiber, Fat, Fatty Acids, Cholesterol, Protein, and Amino Acids (2005)',
    url: 'https://nap.nationalacademies.org/catalog/10490',
    subject: 'Reference intakes: protein RDA 0.8 g/kg body weight; fiber 14 g per 1,000 kcal; acceptable macronutrient distribution ranges.',
    topics: ['high-protein', 'fiber', 'nutrition-estimates', 'keto'],
    accessed: '2026-10-08',
  },
  {
    id: 'paddon-jones-2008',
    org: 'Paddon-Jones D. et al., American Journal of Clinical Nutrition 87(5):1558S–1561S (2008)',
    title: 'Protein, weight management, and satiety',
    url: 'https://doi.org/10.1093/ajcn/87.5.1558S',
    subject: 'Peer-reviewed review of dietary protein and satiety.',
    topics: ['high-protein', 'glp1-friendly'],
    accessed: '2026-10-08',
  },
  {
    id: 'statpearls-keto',
    org: 'StatPearls, National Library of Medicine (NCBI Bookshelf)',
    title: 'Ketogenic Diet',
    url: 'https://www.ncbi.nlm.nih.gov/books/NBK499830/',
    subject: 'Definition of the ketogenic dietary pattern (very low carbohydrate, high fat), uses, and cautions.',
    topics: ['keto'],
    accessed: '2026-10-08',
  },
  {
    id: 'niddk-weight-eating',
    org: 'National Institute of Diabetes and Digestive and Kidney Diseases (NIH)',
    title: 'Healthy Eating & Physical Activity for Weight Management',
    url: 'https://www.niddk.nih.gov/health-information/weight-management/adult-overweight-obesity/eating-physical-activity',
    subject: 'Calorie balance, portion sizes and food choices for weight management.',
    topics: ['low-calorie', 'portions'],
    accessed: '2026-10-08',
  },
  {
    id: 'cdc-healthy-weight',
    org: 'Centers for Disease Control and Prevention',
    title: 'Healthy Eating for a Healthy Weight',
    url: 'https://www.cdc.gov/healthy-weight-growth/healthy-eating/index.html',
    subject: 'Calories, nutrient-dense foods and realistic eating patterns for weight management.',
    topics: ['low-calorie'],
    accessed: '2026-10-08',
  },
  {
    id: 'myplate',
    org: 'U.S. Department of Agriculture',
    title: 'MyPlate',
    url: 'https://www.myplate.gov/',
    subject: 'Plate-based guidance for portions and food-group balance.',
    topics: ['portions'],
    accessed: '2026-10-08',
  },
  {
    id: 'nccih-turmeric',
    org: 'National Center for Complementary and Integrative Health (NIH)',
    title: 'Turmeric',
    url: 'https://www.nccih.nih.gov/health/turmeric',
    subject: 'What is and is not known about turmeric/curcumin; evidence for health effects is limited.',
    topics: ['anti-inflammatory'],
    accessed: '2026-10-08',
  },
  {
    id: 'nccih-antiinflammatory',
    org: 'National Center for Complementary and Integrative Health (NIH)',
    title: 'Nutritional Approaches for Musculoskeletal Pain and Inflammation: What the Science Says',
    url: 'https://www.nccih.nih.gov/health/providers/digest/nutritional-approaches-for-musculoskeletal-pain-and-inflammation-science',
    subject: 'NIH summary of the evidence on foods and supplements claimed to be anti-inflammatory; evidence for most is limited.',
    topics: ['anti-inflammatory'],
    accessed: '2026-10-08',
  },
  {
    id: 'nhlbi-dash',
    org: 'National Heart, Lung, and Blood Institute (NIH)',
    title: 'DASH Eating Plan',
    url: 'https://www.nhlbi.nih.gov/health/dash-eating-plan',
    subject: 'Heart-healthy eating pattern: vegetables, fruits, whole grains, low-fat dairy, lean protein; limits on sodium, saturated fat and added sugars.',
    topics: ['sodium', 'saturated-fat', 'low-sugar'],
    accessed: '2026-10-08',
  },
  {
    id: 'ada-food-labels',
    org: 'American Diabetes Association',
    title: 'How to Read Nutrition Labels: Carbs, Fiber, and Total Carbohydrates',
    url: 'https://diabetes.org/food-nutrition/reading-food-labels/making-sense-food-labels',
    subject: 'Reading total carbohydrate, fiber and added sugar on labels when planning meals with diabetes.',
    topics: ['diabetic-friendly', 'fiber', 'low-sugar', 'nutrition-estimates'],
    accessed: '2026-10-08',
  },
]

export function sourcesForTopics(topics = []) {
  const wanted = new Set(topics)
  const list = HEALTH_SOURCES.filter(s => s.topics.some(t => wanted.has(t)))
  // Keep registry order (most general first) but put exact-topic matches first.
  return list
}

export function sourceById(id) {
  return HEALTH_SOURCES.find(s => s.id === id) || null
}

// Localized display text for the registry. `t` is the function from useI18n().
// Source titles, organizations and URLs are intentionally NOT translated; only
// the explanatory subject line and the topic labels are.
export function localizedSubject(source, t) {
  const key = `results.source.${source.id}.subject`
  const text = t(key)
  return text === key ? source.subject : text
}

export function localizedTopic(topic, t) {
  const key = `results.topic.${topic}`
  const text = t(key)
  return text === key ? (SOURCE_TOPICS[topic] || topic) : text
}
