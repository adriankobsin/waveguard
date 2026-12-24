import '@fontsource/inter/300.css'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import 'react-grid-layout/css/styles.css'
import 'leaflet/dist/leaflet.css'
import '@/index.css'

// Older versions kept a readable copy of the stored logins in every browser.
try {
  localStorage.removeItem('device-credentials-vault')
} catch {
  // Storage is blocked, so there is no copy either.
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <App />
)
