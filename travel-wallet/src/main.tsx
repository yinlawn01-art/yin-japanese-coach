import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import Widget from './Widget.tsx'
import { isWidgetRoute } from './widgetPath.ts'

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isWidgetRoute() ? <Widget /> : <App />}
  </StrictMode>,
)
