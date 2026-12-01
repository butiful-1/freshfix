import { StrictMode, useLayoutEffect } from 'react'
import { isNativeApp } from './authRedirect'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { I18nProvider } from './i18n/index.jsx'

// Native app: let the phone shell fill the screen (see .native .app in index.css)
if (isNativeApp()) document.documentElement.classList.add('native')

const GA_ID = import.meta.env.VITE_GA_MEASUREMENT_ID
if (import.meta.env.PROD && GA_ID) {
  const s = document.createElement('script')
  s.async = true
  s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`
  document.head.appendChild(s)
  window.dataLayer = window.dataLayer || []
  window.gtag = function () { window.dataLayer.push(arguments) }
  window.gtag('js', new Date())
  window.gtag('config', GA_ID)
}

// React takes over from the pre-bundle "Opening your account…" message painted
// by the inline boot script in index.html (it hides #root until this runs).
// Done in a layout effect — after React's first commit has replaced the
// prerendered public page, before the browser paints — so that page never shows.
function BootHandoff({ children }) {
  useLayoutEffect(() => { document.documentElement.removeAttribute('data-session-boot') }, [])
  return children
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <I18nProvider>
      <BootHandoff>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </BootHandoff>
    </I18nProvider>
  </StrictMode>
)
