import { db } from './lib/db-bg'

// Background Service Worker - Tab Management & Coordination
console.log("Backgound.js initialized.......")

let flowTab: chrome.tabs.Tab | undefined
let isRunning = false
let currentImageIndex = 0
let totalImages = 0
let currentConfig: Record<string, unknown> | null = null

// --- Model Fallback State ---
const MODEL_FALLBACK_SEQUENCE = ['nano banana pro', 'nano banana 2', 'imagen 4']
let currentModelIndex = 0
let pendingFallbackRetry = false

const FLOW_BASE_URL = 'https://labs.google/fx/tools/flow'
const FLOW_PROJECT_PATH = '/fx/tools/flow/project/'

// ---------- Download listener ------------
let downloadedImages = 0
const downloadListener = (_items: chrome.downloads.DownloadItem) => { downloadedImages++ }

// Safe storage read with retry
async function getStorageDataSafely(index: number, maxRetries = 5) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const [images, promptsData] = await Promise.all([
      db.getImages<Record<string, unknown>>(),
      chrome.storage.local.get(['prompts']),
    ])
    const prompts = promptsData?.prompts
    if (Array.isArray(images) && images[index]) return { images, prompts }
    sendLogToPopup(`⚠️ Image ${index + 1} not ready (retry ${attempt}/${maxRetries})`, 'warning')
    await sleep(500 * attempt)
  }
  throw new Error(`Image ${index + 1} not available after retries`)
}

// ----------------------------------------------------------------------------
// SCRIPTING API
// ----------------------------------------------------------------------------

const INJECTED_HELPERS = () => {
  // @ts-ignore
  window.FlowBotHelpers = window.FlowBotHelpers || {
    // @ts-ignore
    getNodes: (sel, root = document) => {
      if (!sel) return []
      if (sel.startsWith('//')) {
        const res = document.evaluate(sel, root, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null)
        const els = []
        for (let i = 0; i < res.snapshotLength; i++) els.push(res.snapshotItem(i))
        return els
      }
      return root.querySelectorAll(sel)
    },
    // @ts-ignore
    getNode: (sel, root = document) => {
      if (!sel) return null
      if (sel.startsWith('//')) return document.evaluate(sel, root, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue
      return root.querySelector(sel)
    },
    // @ts-ignore
    wait: (ms) => new Promise(r => setTimeout(r, ms)),
    // @ts-ignore
    waitForMany: (sel, ms = 8000) => new Promise((res, rej) => {
      const start = Date.now()
      // @ts-ignore
      const t = setInterval(() => { const els = window.FlowBotHelpers.getNodes(sel, document); if (els.length > 0) { clearInterval(t); res(els) } if (Date.now() - start > ms) { clearInterval(t); rej(new Error('Timeout: ' + sel)) } }, 150)
    }),
    // @ts-ignore
    waitFor: (sel, ms = 8000) => new Promise((res, rej) => {
      const start = Date.now()
      // @ts-ignore
      const t = setInterval(() => { const el = window.FlowBotHelpers.getNode(sel, document); if (el) { clearInterval(t); res(el) } if (Date.now() - start > ms) { clearInterval(t); rej(new Error('Timeout: ' + sel)) } }, 150)
    }),
    // @ts-ignore
    radixClick: (el) => {
      if (!el) return
      const opts = { bubbles: true, cancelable: true, composed: true, isPrimary: true }
      el.dispatchEvent(new PointerEvent('pointerover', opts)); el.dispatchEvent(new PointerEvent('pointerenter', opts))
      el.dispatchEvent(new PointerEvent('pointerdown', opts)); el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
      el.dispatchEvent(new PointerEvent('pointerup', opts)); el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true })); el.click()
    },
    // @ts-ignore
    rightClick: (el) => { if (!el) return; el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, buttons: 2 })) },
    // @ts-ignore
    startHoverLoop: (el) => {
      if (!el) return null
      const rect = el.getBoundingClientRect()
      return setInterval(() => {
        const opts = { bubbles: true, cancelable: true, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }
        el.dispatchEvent(new PointerEvent('pointerover', opts)); el.dispatchEvent(new MouseEvent('mouseover', opts))
      }, 200)
    }
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ScriptingAPI = {
  async run(tabId: number, func: (...args: unknown[]) => unknown, args: unknown[] = []) {
    try {
      await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func: INJECTED_HELPERS })
      const results = await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func, args })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const firstResult = results?.[0] as any
      if (firstResult?.error) {
        const msg = `[ScriptingAPI] ❌ ${firstResult.error.message || JSON.stringify(firstResult.error)}`
        console.error(msg); sendLogToPopup(msg, 'error')
      }
      return results
    } catch (err) {
      const msg = `[ScriptingAPI] ❌ executeScript failed: ${(err as Error).message}`
      console.error(msg); sendLogToPopup(msg, 'error'); throw err
    }
  },

  click(tabId: number, selector: string) {
    return this.run(tabId, async (sel) => {
      // @ts-ignore
      const els = await window.FlowBotHelpers.waitForMany(sel, 10000)
      if (els && els.length > 0) els[0].click()
    }, [selector])
  },

  typeText(tabId: number, _selector: string, text: string) {
    return this.run(tabId, async (_sel, txt) => {
      const editor = document.querySelector('[data-slate-editor="true"]') as HTMLElement
      if (!editor) return
      const fire = () => {
        editor.focus()
        const zeroWidth = editor.querySelector('[data-slate-zero-width]')
        if (zeroWidth) { const range = document.createRange(); range.setStart(zeroWidth, 0); range.collapse(true); const s = window.getSelection()!; s.removeAllRanges(); s.addRange(range) }
        editor.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: txt as string }))
      }
      for (let attempt = 1; attempt <= 3; attempt++) {
        fire(); await new Promise(r => setTimeout(r, 600))
        if (editor.innerText?.trim().length > 0) return
        await new Promise(r => setTimeout(r, 400))
      }
    }, [_selector, text])
  },

  uploadImage(tabId: number, imgData: { data: string; name: string; type: string }) {
    return this.run(tabId, async (img) => {
      const i = img as { data: string; name: string; type: string }
      const blob = await fetch(i.data).then(r => r.blob())
      const file = new File([blob], i.name, { type: i.type || 'image/jpeg' })
      const dt = new DataTransfer(); dt.items.add(file)
      await new Promise(r => setTimeout(r, 500))
      const prompt = document.querySelector('[contenteditable="true"]') as HTMLElement
      if (!prompt) return
      prompt.focus(); await new Promise(r => setTimeout(r, 500))
      prompt.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }))
      await new Promise(r => setTimeout(r, 2000))
      const agreeBtn = document.querySelector('.sc-f4d64728-5.khyiIg') as HTMLElement
      if (agreeBtn) agreeBtn.click()
    }, [imgData])
  },

  changeModal(tabId: number, sels: Record<string, string>, modal: string) {
    return this.run(tabId, async (s, targetModal) => {
      const sel = s as Record<string, string>; const mName = targetModal as string
      // @ts-ignore
      const { getNode, getNodes, wait, radixClick, waitFor } = window.FlowBotHelpers
      const configBtn = getNode(sel.configTrigger, document) as HTMLElement
      if (!configBtn) return
      radixClick(configBtn)
      let menu: Element; try { menu = await waitFor('[role="menu"][data-state="open"]', 6000) } catch { return }
      const modelBtn = getNode(sel.modelModalButton, menu) as HTMLElement
      if (modelBtn) {
        const cur = modelBtn.innerText?.trim().toLowerCase() || ''; const tgt = (mName || '').toLowerCase()
        if (!cur.includes(tgt)) {
          radixClick(modelBtn); await wait(3000)
          const items = Array.from(getNodes(sel.modelMenuItem)) as HTMLElement[]
          const match = items.find(i => i.innerText?.toLowerCase().includes(tgt))
          if (match) { radixClick(match); await wait(600) } else { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(300) }
        }
      }
      await wait(300); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    }, [sels, modal])
  },

  applyConfig(tabId: number, config: Record<string, unknown>, sels: Record<string, string>) {
    return this.run(tabId, async (cfg, s) => {
      const conf = cfg as Record<string, unknown>; const sel = s as Record<string, string>
      // @ts-ignore
      const { getNode, getNodes, wait, radixClick, waitFor } = window.FlowBotHelpers
      const clickTab = async (menu: Element, value: string) => {
        const tabs = Array.from(menu.querySelectorAll('.flow_tab_slider_trigger')) as HTMLElement[]
        const tab = tabs.find(t => t.id?.endsWith(`-trigger-${value}`) || t.getAttribute('aria-controls')?.endsWith(`-content-${value}`))
        if (!tab) return false
        if (tab.getAttribute('data-state') === 'active' || tab.getAttribute('aria-selected') === 'true') return true
        radixClick(tab); await wait(600); return true
      }
      const configBtn = getNode(sel.configTrigger, document) as HTMLElement; if (!configBtn) return
      radixClick(configBtn)
      let menu: Element; try { menu = await waitFor('[role="menu"][data-state="open"]', 6000) } catch { return }
      await wait(1000)
      await clickTab(menu, conf.mode as string); await wait(2000)
      if (conf.mode === 'VIDEO' && conf.subject) { await clickTab(menu, conf.subject as string); await wait(2000) }
      if (conf.ratio) { await clickTab(menu, conf.ratio as string); await wait(2000) }
      if (conf.count) { await clickTab(menu, String(conf.count)); await wait(2000) }
      const modelBtn = (getNode(sel.modelModalButton, menu) || getNode(sel.modelModalButton, document)) as HTMLElement
      if (modelBtn) {
        const cur = modelBtn.innerText?.trim().toLowerCase() || ''; const tgt = ((conf.aiModel as string) || '').toLowerCase()
        if (!cur.includes(tgt)) {
          radixClick(modelBtn); await wait(3000)
          const items = Array.from(getNodes(sel.modelMenuItem)) as HTMLElement[]
          const match = items.find(i => i.innerText?.toLowerCase().includes(tgt))
          if (match) { radixClick(match); await wait(600) } else { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(300) }
        }
      }
      await wait(300); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(500)
    }, [config, sels])
  },

  selectImage(tabId: number, selectors: Record<string, string>, imageName: string) {
    return this.run(tabId, async (imgName, sels) => {
      try {
        const sel = sels as Record<string, string>
        // @ts-ignore
        const { waitFor, radixClick, wait } = window.FlowBotHelpers
        const plusBtn = await waitFor(sel.plusButton, 8000); radixClick(plusBtn)
        await waitFor('[role="dialog"][data-state="open"]', 8000); await wait(2000)
        const target = await waitFor(sel.imageSelectionBox)
        if (target) { const img = (target as Element).querySelector('img'); radixClick(img) }
      } catch (err) { throw err }
    }, [imageName, selectors])
  },

  downloadImage(tabId: number, src: string, option: string, selectors: Record<string, string>) {
    return this.run(tabId, async (src, option, sels) => {
      let btnHoverLoop: ReturnType<typeof setInterval> | undefined
      try {
        const sel = sels as Record<string, string>
        // @ts-ignore
        const { waitForMany, wait, radixClick, rightClick, startHoverLoop, waitFor } = window.FlowBotHelpers
        const cells = Array.from(await waitForMany(sel.imageCell)) as HTMLImageElement[]
        if (!cells.length) throw new Error('No image cells found')
        const target = cells.find(el => el.src === src); if (!target) throw new Error('No target image found')
        target.scrollIntoView(); await wait(400); rightClick(target)
        const downloadBtn = await waitFor(sel.downloadModalButton); btnHoverLoop = startHoverLoop(downloadBtn); radixClick(downloadBtn)
        const buttons = Array.from(await waitForMany(sel.downloadQualityButtons)) as HTMLElement[]
        let selected = buttons.find(a => a.innerText.toLowerCase().includes((option as string).toLowerCase()))
        if (!selected) selected = buttons.find(a => a.innerText.toLowerCase().includes('1k'))
        if (!selected) throw new Error('Quality buttons not found')
        radixClick(selected)
      } catch (err) { throw err } finally { if (btnHoverLoop) clearInterval(btnHoverLoop) }
    }, [src, option, selectors])
  },

  startOverlay(tabId: number) {
    return this.run(tabId, async () => {
      const o = document.createElement('div'); o.id = 'flowbot-overlay'
      o.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;z-index:999999;background:transparent;pointer-events:all'
      document.body.appendChild(o)
    })
  },

  removeOverlay(tabId: number) {
    return this.run(tabId, async () => { const o = document.getElementById('flowbot-overlay'); if (o) o.remove() })
  }
}

// ----------------------------------------------------------------------------
// MAIN MESSAGE LISTENER
// ----------------------------------------------------------------------------

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const tabId = sender.tab?.id as number
  const ok = (p: Promise<unknown>) => { p.then(() => sendResponse({ ok: true })).catch((e) => sendResponse({ ok: false, error: (e as Error).message })); return true }

  if (message.action === 'UPLOAD_IN_MAIN_WORLD') return ok(ScriptingAPI.uploadImage(tabId, message.imageData))
  if (message.action === 'TYPE_PROMPT_IN_MAIN_WORLD') return ok(ScriptingAPI.typeText(tabId, message.selector, message.prompt))
  if (message.action === 'CLICK_IN_MAIN_WORLD') return ok(ScriptingAPI.click(tabId, message.selector))
  if (message.action === 'ENSURE_MODEL_IN_MAIN_WORLD') return ok(ScriptingAPI.changeModal(tabId, message.selectors, message.modal))
  if (message.action === 'APPLY_CONFIG_IN_MAIN_WORLD') { ScriptingAPI.applyConfig(tabId, message.config, message.selectors).then(() => sendResponse({ ok: true, done: true })).catch((e) => sendResponse({ ok: false, error: (e as Error).message })); return true }
  if (message.action === 'SELECT_IMAGE_IN_MAIN_WORLD') return ok(ScriptingAPI.selectImage(tabId, message.selectors, message.imageName))
  if (message.action === 'DOWNLOAD_IMAGE_IN_MAIN_WORLD') return ok(ScriptingAPI.downloadImage(tabId, message.src, message.option, message.selectors))
  if (message.action === 'START_OVERLAY_IN_MAIN_WORLD') return ok(ScriptingAPI.startOverlay(tabId))
  if (message.action === 'REMOVE_OVERLAY_IN_MAIN_WORLD') return ok(ScriptingAPI.removeOverlay(tabId))

  if (message.action === 'START_GENERATION') { startGeneration(message.data, message.resume === true) }
  if (message.action === 'STOP_GENERATION') { stopGeneration() }
  if (message.action === 'CONTENT_LOG') { sendLogToPopup(message.text, message.type) }
  if (message.action === 'TASK_COMPLETE') { handleTaskComplete(message.data) }
  if (message.action === 'TASK_ERROR') { handleTaskError(message.data, message.error) }
  if (message.action === 'DOWNLOAD_IMAGE') { chrome.downloads.download({ url: message.url, filename: message.filename, saveAs: false }) }
  if (message.action === 'ACTIVATE_ME') { chrome.tabs.update(sender.tab!.id!, { active: true }) }
  if (message.action === 'GET_TAB_ID') { sendResponse(sender.tab?.id) }

  if (message.action === 'DETECT_AND_REDOWNLOAD') {
        const customFilename = message.filename; const timeout = 120000; let responded = false
        const timer = setTimeout(() => { if (responded) return; responded = true; chrome.downloads.onDeterminingFilename.removeListener(interceptor); sendResponse({ success: false, error: 'Timeout' }) }, timeout)
        function interceptor(downloadItem: chrome.downloads.DownloadItem, suggest: (s?: chrome.downloads.FilenameSuggestion) => void) {
          if (responded) return
          suggest({ filename: customFilename, conflictAction: 'uniquify' })
          chrome.downloads.onDeterminingFilename.removeListener(interceptor)
          responded = true; clearTimeout(timer)
          sendLogToPopup(`📂 Saved as: ${customFilename}`, 'info')
          sendResponse({ success: true, downloadId: downloadItem.id })
        }
        chrome.downloads.onDeterminingFilename.addListener(interceptor); return true
      }

  if (message.action === 'CREATE_DOWNLOAD_LISTENER') { chrome.downloads.onCreated?.addListener(downloadListener) }

  if (message.action === 'WAIT_FOR_EXPECTED_DOWNLOADS') {
        const { expectedImages, timeout = 300000 } = message
        sendLogToPopup(`Waiting for ${expectedImages - downloadedImages} more images to download`, 'info')
        const start = Date.now()
        const timer = setInterval(() => {
          if (downloadedImages >= expectedImages || Date.now() - start > timeout) {
            const temp = downloadedImages; downloadedImages = 0
            chrome.downloads.onCreated.removeListener(downloadListener); clearInterval(timer); sendResponse({ downloadedImages: temp })
          }
        }, 500); return true
  }
})

// Start Generation
async function startGeneration(data: Record<string, unknown>, resume = false) {
  sendLogToPopup('Catching START signal (step 1)...', 'info')
  try {
    if (isRunning) {
      sendLogToPopup('⚠️ Background script is currently stuck running a previous generation! Restarting state...', 'warning')
      isRunning = false // Force reset to recover
    }
    const saved = resume ? await loadProgress() : null
    isRunning = true
    totalImages = data.imageCount as number
    currentImageIndex = saved ? (saved as Record<string, unknown>).currentImageIndex as number : 0
    
    // Safely parse aiModel without blindly calling toLowerCase
    const aiModelTarget = typeof (data.config as Record<string, unknown>)?.aiModel === 'string'
      ? ((data.config as Record<string, unknown>).aiModel as string).toLowerCase() : ''
    
    currentModelIndex = MODEL_FALLBACK_SEQUENCE.findIndex(m => m === aiModelTarget)
    if (currentModelIndex === -1) currentModelIndex = 0
    pendingFallbackRetry = false
    if (data.config) currentConfig = data.config as Record<string, unknown>
    sendLogToPopup(resume ? `▶️ Resuming from image ${currentImageIndex + 1}/${totalImages}` : '🚀 Starting generation', 'success')
    sendProgressToPopup(currentImageIndex, totalImages)
    await saveProgress(); await processNextImage() 
  } catch (e) { sendLogToPopup(`❌ Error: ${(e as Error).message}`, 'error'); stopGeneration() }
}

// Tab helpers
function waitForFlowLogin(tabId: number, timeout = 300000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now()
    const interval = setInterval(async () => {
      try {
        const tab = await chrome.tabs.get(tabId)
        if (tab.url?.includes('labs.google') && !tab.url.includes('accounts.google')) { clearInterval(interval); resolve() }
        if (Date.now() - start > timeout) { clearInterval(interval); reject(new Error('Login timeout')) }
      } catch (e) { clearInterval(interval); reject(e) }
      sendLogToPopup('Waiting for login', 'info')
    }, 3000)
  })
}

function waitForProjectUrl(tabId: number, timeout = 30000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now()
    const interval = setInterval(async () => {
      try {
        const tab = await chrome.tabs.get(tabId)
        if (tab.url?.includes(FLOW_PROJECT_PATH)) { clearInterval(interval); resolve() }
        if (Date.now() - start > timeout) { clearInterval(interval); reject(new Error('Timeout waiting for project URL')) }
      } catch (e) { clearInterval(interval); reject(e) }
    }, 1000)
  })
}

async function ensureFlowTab(): Promise<number> {
  if (flowTab?.id) {
    try { const tab = await chrome.tabs.get(flowTab.id); if (tab?.url?.includes('labs.google')) return flowTab.id } catch { /* gone */ }
  }
  const tabs = await chrome.tabs.query({ url: 'https://labs.google/*' })
  if (tabs.length > 0 && tabs[0].id) { flowTab = tabs[0]; return flowTab.id! }
  const newWindow = await chrome.windows.create({ url: FLOW_BASE_URL, focused: false });
  if (newWindow && newWindow.tabs && newWindow.tabs.length > 0) {
    flowTab = newWindow.tabs[0];
  } else {
    throw new Error('Failed to create new window');
  }
  await sleep(3000);
  return flowTab.id as number;
}

async function waitForTabReady(tabId: number, timeout = 30000): Promise<void> {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    try {
      const results = await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func: () => document.readyState })
      if (results?.[0]?.result === 'complete') return
    } catch { /* ignore */ }
    await sleep(500)
  }
}

async function navigateToNewProject(tabId: number): Promise<void> {
  sendLogToPopup('🌐 Navigating to Flow...', 'info')
  await chrome.tabs.update(tabId, { url: FLOW_BASE_URL }); await sleep(3000); await waitForTabReady(tabId, 30000); await sleep(2000)
  const tab = await chrome.tabs.get(tabId)
  if (tab.url?.includes('accounts.google.com') || tab.url?.includes('/signin')) {
    sendLogToPopup('🔐 Login required...', 'warning')
    chrome.runtime.sendMessage({ action: 'SHOW_LOGIN_MODAL' })
    await waitForFlowLogin(tabId); chrome.runtime.sendMessage({ action: 'HIDE_LOGIN_MODAL' }); await sleep(2000); await waitForTabReady(tabId, 30000); await sleep(2000)
  }
  sendLogToPopup('🖱️ Clicking New Project...', 'info')
  const results = await chrome.tabs.sendMessage(tabId, { action: 'CLICK_NEW_PROJECT' })
  if (!results?.success) throw new Error('Failed to click New Project button')
  await waitForProjectUrl(tabId, 30000); await sleep(2000)
  sendLogToPopup('✅ New project opened', 'success')
}

async function processNextImage(): Promise<void> {
  if (!isRunning) return
  if (currentImageIndex >= totalImages) { await handleGenerationComplete(); return }
  sendProgressToPopup(currentImageIndex, totalImages)
  sendLogToPopup(`\n🖼️ Processing image ${currentImageIndex + 1}/${totalImages}...`, 'info')
  try {
    const tabId = await ensureFlowTab(); await navigateToNewProject(tabId)
    const { images, prompts } = await getStorageDataSafely(currentImageIndex)
    const image = images[currentImageIndex] as Record<string, string>
    const effectiveModel = MODEL_FALLBACK_SEQUENCE[currentModelIndex]
    const config = currentConfig ? { ...currentConfig, aiModel: effectiveModel } : { aiModel: effectiveModel }
    await chrome.tabs.sendMessage(tabId, {
      action: 'GENERATE_IMAGE_BATCH',
      data: { image, imageName: image.name, imageIndex: currentImageIndex, prompts: Array.isArray(prompts) ? prompts : [], config, isFirst: true, key: `img_${currentImageIndex}` },
    })
  } catch (error) {
    sendLogToPopup(`❌ Error processing image ${currentImageIndex + 1}: ${(error as Error).message}`, 'error')
    currentImageIndex++; await saveProgress(); await processNextImage()
  }
}

async function handleTaskComplete(data: Record<string, unknown>): Promise<void> {
  const fallbackResult = data?.fallbackResult as string | null
  if (fallbackResult === 'RETRY_SAME') {
    if (currentModelIndex < MODEL_FALLBACK_SEQUENCE.length - 1) {
      currentModelIndex++; sendLogToPopup(`🔀 Falling back to ${MODEL_FALLBACK_SEQUENCE[currentModelIndex]} — retrying...`, 'warning'); pendingFallbackRetry = true
    } else { sendLogToPopup('⚠️ All models exhausted — skipping', 'warning'); currentImageIndex++; pendingFallbackRetry = false }
  } else if (fallbackResult === 'SKIP_TO_NEXT') {
    if (currentModelIndex < MODEL_FALLBACK_SEQUENCE.length - 1) { currentModelIndex++; sendLogToPopup(`🔀 Switching to ${MODEL_FALLBACK_SEQUENCE[currentModelIndex]} for next images`, 'warning') }
    currentImageIndex++; pendingFallbackRetry = false
  } else { currentImageIndex++; pendingFallbackRetry = false }
  sendProgressToPopup(currentImageIndex, totalImages); await saveProgress(); await processNextImage()
}

async function handleTaskError(data: Record<string, unknown>, error: Record<string, string>): Promise<void> {
  const msg = error?.message || 'Unknown error'
  if (msg.includes('LOGIN_REQUIRED')) {
    sendLogToPopup('🔐 Login required...', 'warning'); chrome.runtime.sendMessage({ action: 'SHOW_LOGIN_MODAL' })
    try { const tabId = await ensureFlowTab(); await waitForFlowLogin(tabId); chrome.runtime.sendMessage({ action: 'HIDE_LOGIN_MODAL' }); sendLogToPopup('✅ Logged in — retrying...', 'success'); await processNextImage() }
    catch (e) { sendLogToPopup(`❌ Login failed: ${(e as Error).message}`, 'error'); stopGeneration() }
    return
  }
  sendLogToPopup(`❌ Error on image ${(data?.imageIndex as number) + 1}: ${msg}`, 'error')
  currentImageIndex++; await saveProgress(); await processNextImage()
}

async function handleGenerationComplete(): Promise<void> {
  isRunning = false; await chrome.storage.local.remove('progress')
  sendLogToPopup('🎉 All images processed!', 'success'); chrome.runtime.sendMessage({ action: 'COMPLETE' }).catch(() => { })
}

function stopGeneration(): void { isRunning = false; saveProgress(); sendLogToPopup('⏹️ Generation stopped', 'warning') }

async function saveProgress(): Promise<void> {
  await chrome.storage.local.set({ progress: { currentImageIndex, totalImages, status: isRunning ? 'running' : 'paused', modelIndex: currentModelIndex } })
}

async function loadProgress(): Promise<Record<string, unknown> | null> {
  const stored = await chrome.storage.local.get('progress')
  return (stored.progress as Record<string, unknown>) || null
}

function sendLogToPopup(text: string, type = 'info'): void { chrome.runtime.sendMessage({ action: 'LOG', text, type }).catch(() => { }) }
function sendProgressToPopup(current: number, total: number): void { chrome.runtime.sendMessage({ action: 'PROGRESS_UPDATE', current, total }).catch(() => { }) }
function sleep(ms: number): Promise<void> { return new Promise(r => setTimeout(r, ms)) }

export { }
