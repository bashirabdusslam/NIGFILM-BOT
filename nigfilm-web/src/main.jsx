import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import FloatingSocial from './FloatingSocial.jsx'
import UploadDock from './UploadDock.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
    <FloatingSocial />
    <UploadDock />
  </StrictMode>,
)
