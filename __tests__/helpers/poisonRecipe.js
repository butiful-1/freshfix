// A saved recipe with a recognizable secret in every PRIVATE field. Tests assert
// that none of these strings can reach any public output (API, preview, copy).
export const SECRETS = {
  userId: 'SECRET-USER-11111111-aaaa',
  email: 'secret.person@example.com',
  originalRecipe: 'SECRET-TYPED-TEXT my diabetic mother needs this',
  originalName: 'SECRET-ORIGINAL-NAME Grandma Rose',
  restriction: 'SECRET-RESTRICTION',
  goal: 'SECRET-HEALTH-GOAL type 2 diabetes',
  why: 'SECRET-WHY since you told us about your kidney disease',
  encouragement: 'SECRET-ENCOURAGEMENT you can beat your diagnosis',
  imagePrompt: 'SECRET-IMAGE-PROMPT',
  usageId: 'SECRET-USAGE-ID',
  shopping: 'SECRET-SHOPPING',
  model: 'SECRET-MODEL',
}

export const IMAGE = 'https://hjtwpyauadgfhdurbmdr.supabase.co/storage/v1/object/public/recipe-images/3266aca8-2a0f-4466-baf8-75d12e8d9ff7.png'

export function poisonRecipe(overrides = {}) {
  return {
    user_id: SECRETS.userId,
    email: SECRETS.email,
    originalRecipe: SECRETS.originalRecipe,
    originalName: SECRETS.originalName,
    appliedRestrictions: [SECRETS.restriction, 'noPeanuts'],
    detectedGoals: [SECRETS.goal],
    whyTheseSwaps: SECRETS.why,
    encouragement: SECRETS.encouragement,
    imagePrompt: SECRETS.imagePrompt,
    usageId: SECRETS.usageId,
    imageModel: SECRETS.model,
    imageGeneratedAt: '2026-12-01T00:00:00Z',
    shoppingList: { produce: [SECRETS.shopping] },
    profile: { plan: 'family', stripe_customer: 'cus_SECRET' },
    language: 'en',
    diets: ['High Protein', 'Diabetic Friendly'],
    caloriesBefore: 320,
    caloriesAfter: 148,
    macros: { before: { protein: 6, carbs: 30, fat: 14, fiber: 1 }, after: { protein: 12, carbs: 18, fat: 6, fiber: 3, secret: SECRETS.model } },
    ingredientSwaps: [{ original: 'butter', swapped: 'olive oil', reason: 'less saturated fat', extra: SECRETS.model }],
    imageUrl: IMAGE,
    transformedRecipe: {
      name: 'High Protein Brazilian Cheese Bread',
      servings: 12, prepTime: '15 mins', cookTime: '25 mins',
      ingredients: [{ amount: '2 cups', item: 'tapioca flour', note: '', hidden: SECRETS.model }, { amount: '1 cup', item: 'cottage cheese', note: 'swap for half the cheese' }],
      instructions: ['Heat oven to 400°F.', 'Mix and bake.'],
      chefNotes: SECRETS.model,
    },
    ...overrides,
  }
}

export function expectNoSecrets(value) {
  const s = typeof value === 'string' ? value : JSON.stringify(value)
  for (const [k, secret] of Object.entries(SECRETS)) {
    if (s.includes(secret)) throw new Error(`private field "${k}" leaked: ${secret}`)
  }
  if (s.includes('cus_SECRET')) throw new Error('billing data leaked')
  if (/noPeanuts/.test(s)) throw new Error('dietary restriction leaked')
}
