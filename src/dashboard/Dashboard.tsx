import { useState, useEffect, useCallback } from 'react'
import { toast } from 'sonner'
import type { ImageData, ConsoleLogEntry, ProgressState, GenerationConfig } from '@/types'
import { db } from '@/lib/db'
import Navbar from './components/Navbar'
import SubjectImages from './components/SubjectImages'
import GenerationConfigSection from './components/GenerationConfig'
import PromptsSection from './components/PromptsSection'
import ControlButtons from './components/ControlButtons'
import ProgressConsole from './components/ProgressConsole'
import FlowLoginModal from './components/FlowLoginModal'

const DEFAULT_CONFIG: GenerationConfig = {
  mode: 'IMAGE',
  folderName: '',
  ratio: 'LANDSCAPE',
  count: 2,
  aiModel: 'nano banana pro',
  quality: '1k',
}

const DEFAULT_PROMPTS = ['', '', '', '', '']

function makeLog(text: string, type: ConsoleLogEntry['type']): ConsoleLogEntry {
  return { id: `${Date.now()}_${Math.random()}`, text, type, timestamp: new Date().toLocaleTimeString() }
}

export default function Dashboard() {
  const [selectedImages, setSelectedImages] = useState<ImageData[]>([])
  const [config, setConfig] = useState<GenerationConfig>(DEFAULT_CONFIG)
  const [prompts, setPrompts] = useState<string[]>(DEFAULT_PROMPTS)
  const [isRunning, setIsRunning] = useState(false)
  const [hasResume, setHasResume] = useState(false)
  const [logs, setLogs] = useState<ConsoleLogEntry[]>([
    makeLog('✨ Flow Bot Ready', 'success'),
    makeLog('📌 Step 1: Select images (folder or files)', 'info'),
    makeLog('📌 Step 2: Enter all prompts for different variations', 'info'),
    makeLog('📌 Step 3: Click Start Generation', 'info'),
  ])
  const [progress, setProgress] = useState<ProgressState | null>(null)
  const [status, setStatus] = useState('')
  const [showLogin, setShowLogin] = useState(false)

  const addLog = useCallback((text: string, type: ConsoleLogEntry['type'] = 'info') => {
    setLogs(prev => [...prev, makeLog(text, type)])
  }, [])

  // Check resume state on mount
  useEffect(() => {
    const init = async () => {
      const stored = await chrome.storage.local.get('progress')
      const progress = stored.progress as { status: string; currentImageIndex: number; totalImages: number } | undefined
      if (progress && progress.status !== 'completed') {
        setHasResume(true)
        setStatus(`⏸ Paused at image ${progress.currentImageIndex + 1}/${progress.totalImages}`)
      } else {
        await chrome.storage.local.remove('progress')
        // Restore images from IndexedDB
        try {
          const stored = await db.getImages<ImageData>()
          if (stored && stored.length > 0) {
            setSelectedImages(stored)
            addLog(`Restored ${stored.length} images from storage`, 'info')
          }
        } catch (e) { console.error('Error checking DB:', e) }
      }
    }
    init()
  }, [addLog])

  // Listen for messages from background script
  useEffect(() => {
    const handler = (message: Record<string, unknown>) => {
      if (message.action === 'LOG') { addLog(message.text as string, (message.type as ConsoleLogEntry['type']) || 'info') }
      if (message.action === 'STATUS') { setStatus(message.text as string) }
      if (message.action === 'COMPLETE') {
        setIsRunning(false); setHasResume(false)
        setStatus('✓ Generation complete!')
        setProgress(null)
        addLog('='.repeat(50), 'info')
        addLog('✓ ALL IMAGES GENERATED SUCCESSFULLY!', 'success')
        addLog('='.repeat(50), 'info')
        toast.success('Complete!', { description: 'All images generated successfully!' })
        chrome.storage.local.remove('progress')
      }
      if (message.action === 'ERROR') {
        setIsRunning(false); setStatus('✗ Error occurred')
        setProgress(null)
        addLog(`✗ ERROR: ${message.text}`, 'error')
        toast.error('Error Occurred', { description: message.text as string })
      }
      if (message.action === 'PROGRESS_UPDATE') {
        setProgress({ current: message.current as number, total: message.total as number })
      }
      if (message.action === 'SHOW_LOGIN_MODAL') { setShowLogin(true) }
      if (message.action === 'HIDE_LOGIN_MODAL') { setShowLogin(false) }
      if (message.action === 'MODEL_CHANGED') {
        setConfig(prev => ({ ...prev, aiModel: message.model as string }))
      }
    }

    chrome.runtime.onMessage.addListener(handler)
    return () => chrome.runtime.onMessage.removeListener(handler)
  }, [addLog])

  const canStart = selectedImages.length > 0 && prompts.some(p => p.trim() !== '')

  const buildGenerationData = async () => {
    const validPrompts = prompts.filter(p => p.trim() !== '')
    await chrome.storage.local.set({ prompts: validPrompts })
    return { imageCount: selectedImages.length, prompts: validPrompts, config }
  }

  const startGeneration = async () => {
    if (isRunning) return
    setIsRunning(true); setHasResume(false)
    setStatus('▶ Starting generation...')
    addLog('='.repeat(50), 'info')
    addLog('▶ STARTING FLOW IMAGE GENERATION BOT', 'success')
    addLog('='.repeat(50), 'info')
    toast.info('Generation Started', { description: 'Processing your images with AI...' })
    const data = await buildGenerationData()
    addLog(`📝 Loaded ${data.prompts.length} prompts`, 'info')
    addLog(` Processing ${selectedImages.length} images`, 'info')
    addLog(`⚙️ Config: ${config.mode} | ratio=${config.ratio} | count=×${config.count} | model=${config.aiModel}`, 'info')
    chrome.runtime.sendMessage({ action: 'START_GENERATION', data })
    console.log("Message Send....")
  }

  const stopGeneration = async () => {
    setIsRunning(false); setStatus('')
    setProgress(null)
    addLog('■ Generation stopped by user', 'warning')
    toast.warning('Generation Stopped', { description: 'Process paused. You can resume later.' })
    chrome.runtime.sendMessage({ action: 'STOP_GENERATION' })
    await new Promise(r => setTimeout(r, 300))
    // Re-check resume state
    const storedResume = await chrome.storage.local.get('progress')
    const resumeProgress = storedResume.progress as { status: string; currentImageIndex: number; totalImages: number } | undefined
    if (resumeProgress && resumeProgress.status !== 'completed') {
      setHasResume(true)
      setStatus(`⏸ Paused at image ${resumeProgress.currentImageIndex + 1}/${resumeProgress.totalImages}`)
    }
  }

  const resumeGeneration = async () => {
    setHasResume(false); setIsRunning(true)
    setStatus('▶ Starting generation...')
    const images = await db.getImages<ImageData>()
    const validPrompts = prompts.filter(p => p.trim() !== '')
    await chrome.storage.local.set({ prompts: validPrompts })
    addLog(`📝 Loaded ${validPrompts.length} prompts`, 'info')
    addLog(` Processing ${images.length} images`, 'info')
    chrome.runtime.sendMessage({ action: 'START_GENERATION', resume: true, data: { imageCount: images.length, prompts: validPrompts, config } })
  }

  const restartFresh = async () => {
    await chrome.storage.local.remove('progress')
    setHasResume(false); setStatus('')
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', fontFamily: "'Google Sans', 'Roboto', system-ui, sans-serif", color: 'var(--text)' }}>
      <Navbar />
      <div style={{ maxWidth: 760, margin: '0 auto', padding: '20px 16px 40px' }}>
        <SubjectImages selectedImages={selectedImages} onImagesChange={setSelectedImages} />
        <GenerationConfigSection config={config} onChange={setConfig} />
        <PromptsSection prompts={prompts} onChange={setPrompts} />
        <ControlButtons
          isRunning={isRunning}
          hasResume={hasResume}
          canStart={canStart}
          onStart={startGeneration}
          onStop={stopGeneration}
          onResume={resumeGeneration}
          onRestart={restartFresh}
        />
        <ProgressConsole logs={logs} progress={progress} status={status} />
      </div>
      <FlowLoginModal visible={showLogin} />
    </div>
  )
}
