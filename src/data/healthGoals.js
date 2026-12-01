// Neutral, characteristic-based definitions of each transformation goal.
// Shown next to the goal chips (Home / Onboarding), in About → Supported
// Diets, and on the References page. Each definition describes the eating
// PATTERN the goal applies to a recipe — never a medical outcome — and names
// the source topics that back it (see healthSources.js).
// `id` is the stable English value sent to the API and used for topic lookups;
// never translate it. Display text: t(goal.labelKey) / t(goal.definitionKey).
// `definition` stays as the English fallback.
export const HEALTH_GOALS = [
  {
    id: 'GLP-1 Friendly',
    labelKey: 'diets.glp1.label',
    definitionKey: 'diets.glp1.definition',
    icon: '💊',
    definition: 'Builds the recipe around lean protein, fiber-rich vegetables and whole grains with smaller, less greasy portions and less added sugar — an eating pattern many people choose when their appetite is reduced, including while taking a GLP-1 medication. It is a cooking style, not medical treatment; follow your prescriber\'s and dietitian\'s advice.',
    topics: ['glp1-friendly', 'high-protein', 'fiber', 'portions'],
  },
  {
    id: 'Keto',
    labelKey: 'diets.keto.label',
    definitionKey: 'diets.keto.definition',
    icon: '🥑',
    definition: 'Keeps carbohydrates very low and uses fats and protein for most calories, replacing flour, sugar and starchy ingredients with lower-carbohydrate alternatives.',
    topics: ['keto', 'low-sugar'],
  },
  {
    id: 'Mediterranean',
    labelKey: 'diets.mediterranean.label',
    definitionKey: 'diets.mediterranean.definition',
    icon: '🫒',
    definition: 'Applies the Mediterranean dietary pattern: olive oil instead of butter or lard, more vegetables and legumes, whole grains, fish and poultry over red and processed meat, and less saturated fat and added sugar — while keeping your dish and its cuisine.',
    topics: ['mediterranean', 'saturated-fat'],
  },
  {
    id: 'High Protein',
    labelKey: 'diets.highProtein.label',
    definitionKey: 'diets.highProtein.definition',
    icon: '💪',
    definition: 'Raises the protein per serving with leaner cuts, legumes, eggs, Greek yogurt, cottage cheese or higher-protein grains, without turning the dish into something else.',
    topics: ['high-protein'],
  },
  {
    id: 'Low Sugar',
    labelKey: 'diets.lowSugar.label',
    definitionKey: 'diets.lowSugar.definition',
    icon: '🍬',
    definition: 'Reduces added sugars — syrups, sweetened sauces, refined sweeteners — using fruit, spices or FDA-permitted sugar substitutes where sweetness is needed.',
    topics: ['low-sugar', 'sweeteners'],
  },
  {
    id: 'Low Calorie',
    labelKey: 'diets.lowCalorie.label',
    definitionKey: 'diets.lowCalorie.definition',
    icon: '🔥',
    definition: 'Lowers the estimated calories per serving by trimming added fats and sugars and adding volume from vegetables, while keeping portions satisfying.',
    topics: ['low-calorie', 'portions'],
  },
  {
    id: 'Diabetic Friendly',
    labelKey: 'diets.diabetic.label',
    definitionKey: 'diets.diabetic.definition',
    icon: '❤️',
    definition: 'Follows general diabetes eating guidance: more fiber and non-starchy vegetables, whole grains instead of refined ones, lean protein, and less added sugar and saturated fat. "Friendly" describes the recipe\'s ingredient profile; it does not mean a recipe is safe or suitable for any individual — carbohydrate needs vary and your care team sets your targets.',
    topics: ['diabetic-friendly', 'fiber', 'low-sugar', 'glycemic-index'],
  },
]

export const GOAL_BY_ID = Object.fromEntries(HEALTH_GOALS.map(g => [g.id, g]))

// Topics to cite for a list of selected goals (plus the nutrition-estimate
// methodology, which applies to every transformed recipe).
export function topicsForGoals(goalIds = []) {
  const topics = new Set(['nutrition-estimates'])
  for (const id of goalIds) for (const t of GOAL_BY_ID[id]?.topics || []) topics.add(t)
  return [...topics]
}
