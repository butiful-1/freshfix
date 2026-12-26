// Vercel Routing Middleware: recipe link previews for social-media crawlers.
// Everything else (and every normal visitor) passes straight through to the app.
// See src/linkPreview.js.
import { handlePreviewRequest } from './src/linkPreview.js'

export default async function middleware(request) {
  return handlePreviewRequest(request)
}
