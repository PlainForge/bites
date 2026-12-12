import '@fontsource-variable/gabarito'
import './styles.css'
import { LazyMotion, MotionConfig } from 'motion/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'

const loadMotion = () => import('./motionFeatures').then((m) => m.default)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LazyMotion features={loadMotion} strict>
      <MotionConfig reducedMotion="user" transition={{ type: 'spring', stiffness: 420, damping: 26 }}>
        <App />
      </MotionConfig>
    </LazyMotion>
  </StrictMode>,
)
