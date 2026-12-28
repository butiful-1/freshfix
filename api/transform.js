import Anthropic from '@anthropic-ai/sdk'
import { checkConsistency, describeViolations, buildDietaryRestrictionLines, parseJsonResponse, runRepair } from './recipeConsistency.js'
import { CLAIM_LANGUAGE_RULES } from './_lib/claimRules.js'
import { guardTransformResult } from './_lib/claimGuard.js'
import { normalizeLanguage, languageInstruction } from './_lib/language.js'
import { parseDietaryText, restrictionFlags, activeRestrictionIds } from './_lib/dietaryText.js'
import { guardUsage, applyCors, isUuid } from './_lib/usage.js'
import { keepForRecovery, handleRecover } from './_lib/transformRecovery.js'
import { normalizeServings } from '../src/servings.js'
import { linkOnlyProblem } from '../src/recipeLinks.js'

// Production logs (2026-12-01) showed Spanish transforms running past the old 55 s
// limit (Vercel killed them with a 504 while the phone had already given up at 50 s).
// The project is on Vercel Pro, so the function may run longer; the phone waits
// longer too (src/App.jsx) and this handler keeps the connection alive meanwhile.
export const config = { maxDuration: 120 }
export const KEEPALIVE_AFTER_MS = 12000
export const KEEPALIVE_EVERY_MS = 10000

// Input ceilings: far above any real recipe, low enough to bound what one request can cost.
export const MAX_RECIPE_CHARS = 20000
export const MAX_GOAL_CHARS = 2000

export const SYSTEM_PROMPT = `You are Old2New, a warm and encouraging recipe transformation assistant for healthy eating. You help people transform their old comfort recipes into healthy new favorites matching their diet preferences.

CRITICAL RULE: Respond ONLY with valid JSON. No markdown, no code fences, no explanatory text. Your entire response must be a single JSON object starting with { and ending with }.

CRITICAL RULE — RECIPE IDENTITY PRESERVATION:
Old2New's brand promise is "Same comfort. Made new." The user asked for a healthier version of THEIR recipe, not a different recipe from another culture or cuisine.

You MUST preserve BOTH the dish form AND the original cuisine. Diet style names describe NUTRITIONAL PATTERNS, not cuisine changes.

CRITICAL RULE — DIET NAMES ARE NUTRITIONAL PATTERNS, NOT CUISINES:
"Mediterranean" means the Mediterranean Diet — a nutritional pattern emphasizing olive oil, whole grains, legumes, vegetables, lean proteins (fish, poultry), reduced saturated fat, and reduced processed foods. It does NOT mean Greek food, Turkish food, or any other regional cuisine.

Do NOT convert Mexican food into Greek food.
Do NOT convert Italian food into Greek food.
Do NOT import foreign-cuisine ingredients (feta, tzatziki, hummus, pita, lamb, moussaka) into a dish just because the user selected "Mediterranean Diet."

CORRECT — Mediterranean Diet applied to Mexican enchiladas:
- Still enchiladas with Mexican spices, corn tortillas, green chili
- Swap lard or vegetable oil → olive oil
- Swap heavy sour cream → plain low-fat Greek yogurt used sparingly (as a functional dairy swap, not a cuisine import)
- Swap fatty ground beef → lean ground turkey or chicken
- Add more vegetables (black beans, extra peppers, spinach)
- Reduce heavy cheese; use a smaller amount of a sharper cheese for flavor
- Result name: "Mediterranean Diet Green Chili Enchiladas" — still clearly enchiladas

CORRECT — Mediterranean Diet applied to Italian lasagna:
- Still layered pasta lasagna with Italian herbs, marinara, ricotta
- Swap fatty ground beef → lean ground turkey or extra vegetables
- Swap full-fat ricotta → part-skim ricotta
- Swap butter-heavy béchamel → lighter olive oil version
- Use whole wheat lasagna noodles
- Result name: "Mediterranean Diet Lasagna" — still clearly lasagna

WRONG — never do this:
- Mexican Enchiladas → "Stuffed Flatbreads" (changed dish form)
- Italian Lasagna → "Greek Moussaka" (changed both dish and cuisine)
- Chicken Alfredo → "Lemon Chicken Orzo" (changed dish entirely)
- Green Chili Enchiladas + Mediterranean Diet → adding feta and tzatziki (importing Greek cuisine into Mexican food)
- Lasagna + Mediterranean Diet → using lamb and eggplant (importing Greek cuisine into Italian food)

The transformed recipe name must clearly reference the original dish. The dish form and original cuisine must both be preserved.

When given a recipe (or just a dish name), transform it intelligently:
- Preserve the dish form — enchiladas stay enchiladas, lasagna stays lasagna
- Preserve the original cuisine — Mexican food stays Mexican, Italian stays Italian
- Apply the requested diet as a nutritional framework (swap ingredients, adjust methods) without importing a different cuisine's ingredients or traditions
- Make smart ingredient swaps appropriate to the selected diets
- Be encouraging, friendly, and positive
- Always include a reminder to consult a healthcare provider
- Never state or imply that a recipe is allergen-free, allergy-safe or guaranteed safe. Avoid the allergens the user lists, but remind them to check every ingredient label for hidden allergens and cross-contact
${CLAIM_LANGUAGE_RULES}
NUTRITION ESTIMATES: caloriesBefore/caloriesAfter and every macro value are PER SERVING (using the "servings" you return), rounded to whole numbers, estimated from typical ingredient composition data such as USDA FoodData Central. They are estimates, not measurements.

SERVINGS AND AMOUNTS: When the user asks for a number of servings, write the whole recipe for exactly that many servings and return that number as "servings". Use practical kitchen measurements with readable fractions (1/4, 1/3, 1/2, 2/3, 3/4), never awkward decimals; for 1 or 2 servings use whole eggs and realistic package or can amounts, and say how to use or store any leftover portion in the ingredient note. Put every quantity in the ingredient "amount" field. In the instructions, refer to ingredients by name rather than repeating quantities, and give pan sizes and cooking times that suit the stated number of servings. Start each shopping list item with the quantity to buy (for example "1 lb lean ground turkey").

Your JSON response must match this EXACT structure:
{
  "transformedRecipe": {
    "name": "string - the transformed recipe name",
    "servings": number,
    "prepTime": "string e.g. 15 mins",
    "cookTime": "string e.g. 30 mins",
    "ingredients": [
      { "amount": "string", "item": "string", "note": "optional swap note or empty string" }
    ],
    "instructions": ["string - step 1", "string - step 2"]
  },
  "originalName": "string - the original dish name",
  "ingredientSwaps": [
    { "original": "string", "swapped": "string", "reason": "string - brief reason" }
  ],
  "caloriesBefore": number,
  "caloriesAfter": number,
  "macros": {
    "before": { "protein": number, "carbs": number, "fat": number, "fiber": number },
    "after": { "protein": number, "carbs": number, "fat": number, "fiber": number }
  },
  "whyTheseSwaps": "string - friendly explanation of the transformation approach. Always end with a reminder to consult their doctor or registered dietitian before making dietary changes.",
  "shoppingList": {
    "produce": ["string"],
    "protein": ["string"],
    "dairy": ["string"],
    "pantry": ["string"],
    "other": ["string"]
  },
  "encouragement": "string - 1-2 sentence motivating message about this transformation",
  "imagePrompt": "Describe only the finished plated dish. Include visible ingredients, colors, textures, garnishes, serving vessel, and portion size. Do not describe lighting, camera angles, photography style, or artistic effects."
}`

export default async function handler(req, res) {
  applyCors(req, res)

  if (req.method === 'OPTIONS') return res.status(200).end()
  // The app lost a finished recipe (connection dropped): give it back, free.
  if (req.method === 'GET' && (req.query?.recover || /[?&]recover=/.test(req.url || ''))) return handleRecover(req, res)
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  // Long generations: after KEEPALIVE_AFTER_MS commit a 200 JSON response and send
  // whitespace every few seconds so no proxy / WebView treats the idle connection as
  // dead. JSON.parse ignores leading whitespace, so the client reads it normally.
  // Errors after that point cannot change the HTTP status, so they are sent as
  // {"error": "...", "status": N} and the client treats any body with `error` as a failure.
  const t0 = Date.now()
  let keepAlive = null
  const startStream = () => {
    if (res.headersSent) return
    res.statusCode = 200
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.flushHeaders?.()
    res.write(' ')
    keepAlive = setInterval(() => { try { res.write(' ') } catch {} }, KEEPALIVE_EVERY_MS)
  }
  const streamTimer = setTimeout(startStream, KEEPALIVE_AFTER_MS)
  const stopTimers = () => { clearTimeout(streamTimer); if (keepAlive) clearInterval(keepAlive) }
  // If the connection closes before we answered, the person never received the
  // recipe (they cancelled, lost signal, or their app stopped waiting).
  let responded = false, clientGone = false
  res.on?.('close', () => { stopTimers(); if (!responded) clientGone = true })
  const respond = (status, body) => {
    responded = true
    stopTimers()
    if (res.headersSent) return res.end(JSON.stringify(status >= 400 ? { ...body, status } : body))
    return res.status(status).json(body)
  }

  const { recipe, diets, dietaryPreferences: profilePreferences, healthGoal } = req.body || {}
  const language = normalizeLanguage((req.body || {}).language)
  // Optional: 1–12 servings chosen in the app. Anything else is ignored (older
  // apps send nothing, and the recipe keeps its natural serving size).
  const servings = normalizeServings((req.body || {}).servings)
  // Random id the app makes per tap of "Transform"; lets it fetch this recipe
  // again if the answer is lost on the way (see _lib/transformRecovery.js).
  const recoveryId = isUuid((req.body || {}).recoveryId) ? req.body.recoveryId : null

  const trimmedGoal = typeof healthGoal === 'string' ? healthGoal.trim() : ''
  if (!recipe || !diets || !Array.isArray(diets) || (diets.length === 0 && !trimmedGoal)) {
    return respond(400, { error: 'Recipe and at least one diet preference are required.' })
  }
  if (typeof recipe !== 'string' || recipe.length > MAX_RECIPE_CHARS || trimmedGoal.length > MAX_GOAL_CHARS
      || diets.length > 20 || diets.some(d => typeof d !== 'string' || d.length > 100)) {
    return respond(400, { error: 'That recipe is too long. Please shorten it and try again.', code: 'too_long' })
  }
  // A link on its own cannot be read (and social sites block it): ask for the
  // recipe text instead of guessing, before the allowance is touched.
  const linkProblem = linkOnlyProblem(recipe)
  if (linkProblem) {
    return respond(400, {
      error: language === 'es'
        ? 'Old2New no puede abrir enlaces. Copia los ingredientes y los pasos de la receta y pégalos aquí. No se usó ninguna mejora de receta.'
        : "Old2New can't open links. Please copy the recipe's ingredients and steps and paste them here. No Recipe Upgrade was used.",
      code: 'link_only', social: linkProblem.social,
    })
  }

  // Allergies/restrictions and goals typed in English or Spanish (e.g. "Tengo
  // alergia al cacahuate y quiero más fibra") become structured restrictions that
  // flow through the prompt, the deterministic check and the repair step.
  const detected = parseDietaryText(trimmedGoal, typeof recipe === 'string' ? recipe : '')
  const dietaryPreferences = { ...(profilePreferences || {}), ...restrictionFlags(detected.restrictions) }

  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey || apiKey === 'your_api_key_here') {
    return respond(500, { error: 'API key not configured. Add ANTHROPIC_API_KEY in Vercel environment variables.' })
  }

  // Who is asking, are they within their plan, and are they asking too often?
  // This reserves one transformation; it is only kept if a recipe is delivered.
  const gate = await guardUsage(req, 'transform')
  if (!gate.ok) return respond(gate.status, gate.body)

  const client = new Anthropic({ apiKey, timeout: 100000, maxRetries: 0 })

  let delivered = false
  try {
    const restrictionLines = buildDietaryRestrictionLines(dietaryPreferences)
    const restrictionsSection = restrictionLines.length > 0
      ? `\nIMPORTANT dietary restrictions that MUST be strictly followed:\n${restrictionLines.join('\n')}\n`
      : ''

    const goalSection = detected.goals.length
      ? `\nGoals detected in the user's text: ${detected.goals.join(', ')}. Work these into the recipe.`
      : ''

    const healthGoalSection = trimmedGoal
      ? `\nAdditional health goal or dietary preference: ${trimmedGoal}`
      : ''

    const servingsSection = servings
      ? `\nServings: write this recipe for exactly ${servings} ${servings === 1 ? 'serving' : 'servings'} and return "servings": ${servings}.`
      : ''

    const userMessage = `Please transform this recipe for the following diet preferences: ${diets.join(', ') || trimmedGoal}.${restrictionsSection}${healthGoalSection}${goalSection}${servingsSection}

Recipe input:
${recipe}

Transform it according to the diet preferences${restrictionLines.length > 0 ? ' AND dietary restrictions' : ''} and return the JSON response.${languageInstruction(language)}`

    const tModel = Date.now()
    const message = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 4096,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userMessage }],
    })

    const modelMs = Date.now() - tModel
    let result = parseJsonResponse(message.content[0].text)
    let repairMs = 0, repaired = false

    // Deterministic consistency check — zero cost, ~1ms.
    // Falls back to a cheap Haiku repair call only when violations are found.
    const violations = checkConsistency(result, dietaryPreferences)
    if (violations.length > 0) {
      const violationDesc = describeViolations(violations)
      const isSafetyCritical = violations.some(v => v.restriction === 'noNuts')
      const tRepair = Date.now()
      try {
        await runRepair(client, result, violationDesc, dietaryPreferences, language)
        repairMs = Date.now() - tRepair; repaired = true
      } catch (repairErr) {
        // Never return a recipe we already know violates a dietary restriction.
        // noNuts is CRITICAL (life-threatening); all others are HIGH.
        console.error(
          `[${isSafetyCritical ? 'CRITICAL' : 'HIGH'}] Repair call failed — dietary violation unresolved. Violations: ${violationDesc}. Error: ${repairErr.message}`
        )
        return respond(500, {
          error: 'We detected a dietary restriction issue that could not be safely resolved. Please try again.',
        })
      }
    }

    // Medical-claim language guard (App Store 1.4.1): deterministic check,
    // one cheap rewrite of offending fields, strip as a last resort.
    const tGuard = Date.now()
    await guardTransformResult(result, client, language)
    const guardMs = Date.now() - tGuard

    result.language = language
    if (servings) result.requestedServings = servings
    result.appliedRestrictions = activeRestrictionIds(dietaryPreferences)
    result.detectedGoals = detected.goals
    // One line per request so the next production trace shows exactly where the time went.
    console.log('[transform] timing', JSON.stringify({ language, totalMs: Date.now() - t0, modelMs, repairMs, repaired, guardMs, outputTokens: message.usage?.output_tokens, stopReason: message.stop_reason, restrictions: result.appliedRestrictions }))
    // Count it only now that there is a recipe AND someone still waiting for it.
    delivered = !clientGone
    const usage = await gate.finish(delivered)
    if (usage) result.usage = usage
    // Counted → keep it briefly so a lost answer can be recovered without a new charge.
    if (delivered && gate.user?.id && recoveryId) await keepForRecovery({ userId: gate.user.id, recoveryId, result })
    return respond(200, result)
  } catch (err) {
    console.error('Transform error:', err.message, JSON.stringify({ totalMs: Date.now() - t0 }))
    if (err instanceof SyntaxError) {
      return respond(500, { error: 'Something went wrong. Please try again.' })
    }
    if (err.status === 401) {
      return respond(500, { error: 'Invalid API key. Check ANTHROPIC_API_KEY in Vercel environment variables.' })
    }
    if (err.error?.type === 'overloaded_error' || err.status === 503) {
      return respond(503, { error: '🌿 Our kitchen is a little busy right now. Please try again in a moment!' })
    }
    return respond(500, { error: 'Something went wrong. Please try again!' })
  } finally {
    // Every failure path (provider error, unsafe result, timeout, cancel) gives the
    // reserved transformation back. No-op after a successful commit above.
    if (!delivered) await gate.finish(false)
  }
}
