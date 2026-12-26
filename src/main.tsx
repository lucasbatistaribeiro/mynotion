import { createRoot } from 'react-dom/client'
import '@xyflow/react/dist/style.css'
import './theme.css'
import './ui/ui.css'
import './app/app.css'
import './ui/card.css'
import './editor/editor.css'
import './editor/table.css'
import './editor/page-head.css'
import './canvas/canvas.css'
import './timeline/timeline.css'
import { App } from './app/App'

createRoot(document.getElementById('root')!).render(<App />)
