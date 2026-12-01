// Reads free-text dietary needs in English or Spanish ("Tengo alergia al
// cacahuate y quiero una receta con más fibra.") and returns
//   restrictions: restriction ids the recipe MUST avoid (explicit allergies,
//                 intolerances, "sin/without/free of ..."), mapped onto the same
//                 ids the deterministic consistency check already enforces
//   goals:        nutrition goals ("more fiber")
// Restrictions are only inferred from an explicit cue (allergy/intolerance/
// avoid/without/-free) in the same clause as the food term, so a dish name like
// "peanut butter cookies" alone is NOT treated as an allergy.

// Lowercase + strip diacritics so "maní"/"mani", "camarón"/"camaron" match.
export function fold(text) {
  return String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

// id -> folded term regex (English + regional Spanish).
const ALLERGENS = {
  noPeanuts: /\b(?:peanuts?|groundnuts?|cacahuat(?:e|es)|cacahuet(?:e|es)|manis?|mani)\b/,
  noNuts: /\b(?:tree\s*nuts?|nuts?|nueces|nuez|frutos?\s+secos?|almonds?|almendras?|cashews?|anacardos?|walnuts?|pecans?|pecanas?|hazelnuts?|avellanas?|pistachios?|pistachos?|macadamias?)\b/,
  dairyFree: /\b(?:dairy|lacteos?|milk|leche|lactose|lactosa|cheese|quesos?|butter|mantequilla|cream|crema)\b/,
  glutenFree: /\b(?:gluten|wheat|trigo|celiac|celiacos?|celiaquia|celiaca)\b/,
  noEggs: /\b(?:eggs?|huevos?)\b/,
  noShellfish: /\b(?:shellfish|mariscos?|shrimps?|prawns?|crabs?|lobsters?|camarones?|gambas?|cangrejos?|langostas?|langostinos?)\b/,
  noFish: /\b(?:fish|pescados?)\b/,
  // Bare "soy" is Spanish for "I am" ("soy alérgica"), so it only counts with an English cue.
  noSoy: /\b(?:soya|soja)\b|\b(?:allergic\s+to|allergy\s+to|intolerant\s+to|avoid|without|no|free\s+of)\s+soy\b|\bsoy(?:[-\s]free|\s+(?:allergy|intoleran\w*))\b/,
  noSesame: /\b(?:sesame|ajonjoli|sesamo)\b/,
  noPork: /\b(?:pork|cerdo|puerco)\b/,
  vegan: /\b(?:vegan|vegano|vegana|veganos|veganas)\b/,
}

// Cues that turn a food mention into a restriction.
const CUE = /\b(?:allerg\w*|alergi\w*|intoleran\w*|celiac\w*|celiaq\w*|avoid\w*|evit\w*|without|sin|free\s+of|libre\s+de|-?free|no\s+puedo|no\s+como|cant\s+eat|cannot\s+eat|can't\s+eat|do\s+not\s+eat|dont\s+eat|no\s+quiero|dont\s+want|do\s+not\s+want)\b/

// Goal phrases -> ids (goals are not restrictions).
const GOALS = {
  moreFiber: /\b(?:mas\s+fibra|more\s+fib(?:er|re)|high(?:er)?\s+fib(?:er|re)|fibra)\b|\bfib(?:er|re)\b/,
  moreProtein: /\b(?:mas\s+proteinas?|more\s+protein|high\s+protein|alta\s+en\s+proteinas?)\b/,
  lowerSugar: /\b(?:menos\s+azucar|less\s+sugar|low(?:er)?\s+sugar|bajo\s+en\s+azucar)\b/,
  lowerCalories: /\b(?:menos\s+calorias|fewer\s+calories|low(?:er)?\s+calorie|bajo\s+en\s+calorias)\b/,
  lowerSodium: /\b(?:menos\s+sodio|menos\s+sal|less\s+sodium|less\s+salt|low\s+sodium|bajo\s+en\s+sodio)\b/,
}

// Clause boundaries: punctuation, and goal connectors ("... y quiero ...").
const CLAUSE_SPLIT = /[.;!?\n]+|\b(?:y\s+quiero|y\s+necesito|y\s+me\s+gustaria|and\s+(?:i\s+)?want|and\s+(?:i\s+)?need|pero|but)\b/

export function parseDietaryText(...texts) {
  const folded = fold(texts.filter(Boolean).join('\n')).replace(/[’‘]/g, "'")
  const restrictions = []
  const goals = []
  for (const clause of folded.split(CLAUSE_SPLIT)) {
    if (!clause || !clause.trim()) continue
    if (CUE.test(clause)) {
      for (const [id, re] of Object.entries(ALLERGENS)) {
        if (re.test(clause) && !restrictions.includes(id)) restrictions.push(id)
      }
    }
  }
  for (const [id, re] of Object.entries(GOALS)) {
    if (re.test(folded)) goals.push(id)
  }
  return { restrictions, goals }
}

export const RESTRICTION_IDS = Object.keys(ALLERGENS)

export function restrictionFlags(ids) {
  const flags = {}
  for (const id of Array.isArray(ids) ? ids : []) if (RESTRICTION_IDS.includes(id)) flags[id] = true
  return flags
}

// Active restriction ids (profile toggles + detected) for display / persistence.
export function activeRestrictionIds(prefs) {
  return RESTRICTION_IDS.filter(id => prefs?.[id])
}
