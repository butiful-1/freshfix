import { generateFoodImage } from './_lib/generateFoodImage.js'
import { guardUsage, applyCors } from './_lib/usage.js'

export const config = { maxDuration: 60 }

export const MAX_IMAGE_PROMPT_CHARS = 4000

export default async function handler(req, res) {
  applyCors(req, res)

  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const { imagePrompt, transformId } = req.body || {}
  if (!imagePrompt || typeof imagePrompt !== 'string') return res.status(400).json({ error: 'imagePrompt is required' })
  if (imagePrompt.length > MAX_IMAGE_PROMPT_CHARS) return res.status(400).json({ error: 'imagePrompt is too long', code: 'too_long' })

  if (!process.env.OPENAI_API_KEY) return res.status(500).json({ error: 'OPENAI_API_KEY not configured' })
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return res.status(500).json({ error: 'Storage not configured' })
  }

  // Image generation has its own limits and never counts as a transformation, so
  // "Retry image" can never charge a second recipe. `transformId` (the usage id the
  // recipe response carried) ties retries to one recipe: three images per recipe.
  const gate = await guardUsage(req, 'image', { parentId: transformId })
  if (!gate.ok) return res.status(gate.status).json(gate.body)

  let ok = false
  try {
    const { imageUrl, imagePrompt: fullPrompt, imageModel, imageGeneratedAt } = await generateFoodImage(imagePrompt)
    ok = true
    await gate.finish(true)
    return res.json({ imageUrl, imagePrompt: fullPrompt, imageModel, imageGeneratedAt })
  } catch (err) {
    console.error('[Old2New] Image generation error:', err.message)
    return res.status(500).json({ error: 'Image generation failed. Recipe saved without image.' })
  } finally {
    if (!ok) await gate.finish(false)     // a failed image leaves the retry available
  }
}
