import { db } from './lib/db-bg'

// Background Service Worker - Tab Management & Coordination
console.log("Backgound.js initialized.......")

let flowTab: number | undefined
let isRunning = false
let currentImageIndex = 0
let totalImages = 0
let promptCounts = 0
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
      const rect = el.getBoundingClientRect()
      const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2
      const pOpts = { bubbles: true, cancelable: true, composed: true, isPrimary: true, clientX: cx, clientY: cy, pointerId: 1, pointerType: 'mouse' }
      const mOpts = { bubbles: true, cancelable: true, composed: true, clientX: cx, clientY: cy, button: 0, buttons: 1 }
      el.dispatchEvent(new PointerEvent('pointerover', pOpts))
      el.dispatchEvent(new PointerEvent('pointerenter', pOpts))
      el.dispatchEvent(new MouseEvent('mouseover', mOpts))
      el.dispatchEvent(new MouseEvent('mouseenter', mOpts))
      el.dispatchEvent(new PointerEvent('pointerdown', pOpts))
      el.dispatchEvent(new MouseEvent('mousedown', mOpts))
      el.dispatchEvent(new PointerEvent('pointerup', pOpts))
      el.dispatchEvent(new MouseEvent('mouseup', mOpts))
      el.dispatchEvent(new MouseEvent('click', mOpts))
      el.click()
    },
    // @ts-ignore
    forceClick: (el) => {
      if (!el) return
      // Strategy 1: React fiber direct call
      const fiberKey = Object.keys(el).find(k => k.startsWith('__reactFiber') || k.startsWith('__reactInternalInstance'))
      const propsKey = Object.keys(el).find(k => k.startsWith('__reactProps'))
      if (propsKey && el[propsKey]?.onClick) {
        try { el[propsKey].onClick({ type: 'click', target: el, currentTarget: el, bubbles: true, cancelable: true, defaultPrevented: false, preventDefault: () => {}, stopPropagation: () => {}, nativeEvent: { isTrusted: true }, isTrusted: true }) } catch(e) {}
      }
      // Strategy 2: radixClick
      // @ts-ignore
      window.FlowBotHelpers.radixClick(el)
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
      console.log("Found els", els)
      if (!els || els.length === 0) { console.warn('No elements found for selector:', sel); return }
      const el = els[0]
      // @ts-ignore
      window.FlowBotHelpers.forceClick(el)
      console.log("Send Button Clicked via forceClick")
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
  if (isRunning) return;

  const saved = resume ? await loadProgress() : null;

  isRunning = true;
  totalImages = data.imageCount as number;
  currentImageIndex = saved ? (saved as Record<string, unknown>).currentImageIndex as number : 0;
  
  if (Array.isArray(data.prompts)) {
    promptCounts = data.prompts.length;
  } else {
    promptCounts = 0;
  }

  // Always reset model to config value on start or resume
  const aiModelTarget = typeof (data.config as Record<string, unknown>)?.aiModel === 'string'
      ? ((data.config as Record<string, unknown>).aiModel as string).toLowerCase() : ''
  currentModelIndex = MODEL_FALLBACK_SEQUENCE.findIndex(
    m => m === aiModelTarget
  );
  if (currentModelIndex === -1) currentModelIndex = 0; // fallback if not found
  pendingFallbackRetry = false;
  
  if (data.config) {
    currentConfig = data.config as Record<string, unknown>; // aiModel from config is always the starting model
  }

  sendLogToPopup(resume ? `▶️ Resuming from image ${currentImageIndex + 1}/${totalImages}` : '🚀 Starting generation', 'success');

  // Show initial progress
  sendProgressToPopup(currentImageIndex, totalImages);

  try {
    await saveProgress();
    await processNextImage();
  } catch (error) {
    sendLogToPopup(`❌ Error: ${(error as Error).message}`, "error");
    chrome.runtime.sendMessage({ action: "ERROR", text: (error as Error).message }).catch(() => { });
    stopGeneration();
  }
}

// ----------------------------------------------------------------------------
// FLOW TAB MANAGEMENT
// ----------------------------------------------------------------------------

function waitForFlowLogin(tabId: number, timeout = 300000): Promise<void> { // 5 min timeout
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const interval = setInterval(async () => {
      try {
        const tab = await chrome.tabs.get(tabId);
        // Back on Flow domain = login complete
        if (tab?.url && tab.url.includes('labs.google') && !tab.url.includes('accounts.google')) {
          clearInterval(interval);
          resolve();
        }
        if (Date.now() - start > timeout) {
          clearInterval(interval);
          reject(new Error('Login timeout: Please log in within 5 minutes'));
        }
      } catch (e) {
        clearInterval(interval);
        reject(e);
      }
      sendLogToPopup("Waiting for login", "info");
    }, 3000);
  });
}

function waitForProjectUrl(tabId: number, timeout = 30000): Promise<string> {
  return new Promise((resolve, reject) => {
    const start = Date.now();

    const interval = setInterval(async () => {
      try {
        const tab = await chrome.tabs.get(tabId);
        if (tab?.url && tab.url.includes(FLOW_PROJECT_PATH) && tab.status === 'complete') {
          clearInterval(interval);
          resolve(tab.url);
        }
        if (Date.now() - start > timeout) {
          clearInterval(interval);
          reject(new Error('Timeout waiting for Flow project URL'));
        }
      } catch (e) {
        clearInterval(interval);
        reject(e);
      }
    }, 500);
  });
}

async function clickNewProject(tabId: number) {
  for (let i = 0; i < 10; i++) {
    try {
      const response = await chrome.tabs.sendMessage(tabId, { action: "CLICK_NEW_PROJECT" });
      if (response && response.success) {
        sendLogToPopup("✓ New project button clicked", "info");
        return;
      } else {
        throw new Error(response?.error || "New project button not found");
      }
    } catch (err) {
      if (i === 9) throw new Error(`Failed to click new project: ${(err as Error).message}`);
      await sleep(500);
    }
  }
}

async function openFlowTab() {
  flowTab = undefined;
  sendLogToPopup("🔧 Opening Flow tab...", "info");

  const win = await chrome.windows.create({
    url: FLOW_BASE_URL,
    focused: false,
  });
  if (!win || !win.tabs || win.tabs.length === 0) throw new Error("Failed to open flow tab");
  const tab = win.tabs[0];
  flowTab = tab.id;
  if (!flowTab) throw new Error("Missing tab id");

  await waitForTabsReady(flowTab);

  // Check for login redirect
  const tabInfo = await chrome.tabs.get(flowTab);
  if (tabInfo.url && (tabInfo.url.includes('accounts.google.com') || tabInfo.url.includes('/signin'))) {
    // Bring tab to front so user can log in
    chrome.tabs.update(flowTab, { active: true });
    sendLogToPopup("⚠️ Flow requires login. Please sign in on the Flow tab.", "warning");
    chrome.runtime.sendMessage({ action: "SHOW_LOGIN_MODAL" }).catch(() => { });

    try {
      await waitForFlowLogin(flowTab);
    } catch (e) {
      chrome.runtime.sendMessage({ action: "HIDE_LOGIN_MODAL" }).catch(() => { });
      throw new Error("LOGIN_REQUIRED: " + (e as Error).message);
    }

    chrome.runtime.sendMessage({ action: "HIDE_LOGIN_MODAL" }).catch(() => { });
    sendLogToPopup("✓ Login detected. Continuing...", "success");
    await waitForTabsReady(flowTab);
  }

  // Verify content script is ready
  await verifyContentScriptReady(flowTab);

  // Click New Project → triggers navigation to project URL
  sendLogToPopup("🆕 Creating new Flow project...", "info");
  await clickNewProject(flowTab);

  // Wait for the tab to arrive at the project URL
  await waitForProjectUrl(flowTab);
  await waitForTabsReady(flowTab);
  await verifyContentScriptReady(flowTab);

  sendLogToPopup("✓ Flow project page ready", "success");
}

async function updateFlowTab() {
  sendLogToPopup("🔄 Creating new Flow project for next image...", "info");
  if (!flowTab) return;

  chrome.tabs.update(flowTab, { url: FLOW_BASE_URL });
  await waitForTabsReady(flowTab);
  await verifyContentScriptReady(flowTab);

  await clickNewProject(flowTab);

  await waitForProjectUrl(flowTab);
  await waitForTabsReady(flowTab);
  await verifyContentScriptReady(flowTab);

  sendLogToPopup("✓ Flow project page ready", "success");
}

async function closeTabs() {
  if (flowTab) {
    chrome.tabs.remove(flowTab).catch(() => { });
    flowTab = undefined;
  }
}

function waitForTabsReady(tabId: number, { timeout = 60000, pollInterval = 1000 } = {}) {
  return new Promise((resolve, reject) => {
    const start = Date.now();

    async function checkTabs() {
      try {
        const tab = await chrome.tabs.get(tabId);
        if (!tab || tab.status !== "complete") return retry();
        resolve(true);
      } catch (err) {
        return retry();
      }
    }

    function retry() {
      if (Date.now() - start > timeout) {
        reject(new Error("Timeout: Tab did not become ready"));
        return;
      }
      setTimeout(checkTabs, pollInterval);
    }

    checkTabs();
  });
}

function generateKey() {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

async function verifyContentScriptReady(tabId: number, maxRetries = 10) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const response = await chrome.tabs.sendMessage(tabId, { action: "CHECK_TAB_READY" });
      if (response && response.ready) {
        sendLogToPopup("✓ Content script ready", "info");
        return true;
      }
    } catch (error) {
      // Content script not ready yet
    }
    await sleep(500);
  }
  throw new Error("Content script failed to load");
}

// ----------------------------------------------------------------------------
// MAIN PROCESSING LOOP
// ----------------------------------------------------------------------------

async function processNextImage(): Promise<void> {
  const MAX_RETRIES_PER_IMAGE = 3;
  const failedImages: Array<{ index: number, error: string }> = [];
  let localCount = 1;
  while (true) {
    // Stop condition
    if (!isRunning || currentImageIndex >= totalImages) {
      await chrome.storage.local.remove('progress');

      if (failedImages.length > 0) {
        sendLogToPopup(
          `\n⚠️ Summary: ${failedImages.length} image(s) failed:\n${failedImages.map(f => `  • Image ${f.index + 1}: ${f.error}`).join('\n')}`,
          "warning",
        );
      }

      sendLogToPopup("🎉 All images processed!", "success");
      chrome.runtime.sendMessage({ action: "COMPLETE" }).catch(() => { });
      stopGeneration(true);
      return;
    }

    const imageNumber = currentImageIndex + 1;
    let imageSuccess = false;
    let lastError: Error | null = null;

    sendLogToPopup(`\n${"=".repeat(50)}`, "info");
    sendLogToPopup(`🖼️  PROCESSING IMAGE ${imageNumber}/${totalImages}`, "success");
    sendLogToPopup(`${"=".repeat(50)}`, "info");
    chrome.runtime.sendMessage({ action: "STATUS", text: `Processing image ${imageNumber}/${totalImages}...` }).catch(() => { });

    // RETRY LOOP for each image
    for (let retry = 0; retry < MAX_RETRIES_PER_IMAGE; retry++) {
      try {
        if (retry > 0) {
          sendLogToPopup(`🔄 Retry ${retry}/${MAX_RETRIES_PER_IMAGE - 1} for image ${imageNumber}`, "warning");
          await closeTabs();
        }

        if (!flowTab) {
          await closeTabs();
          await openFlowTab();
        } else {
          await updateFlowTab();
        }

        const { images, prompts } = await getStorageDataSafely(currentImageIndex);
        const currentImage = images[currentImageIndex] as Record<string, string>;
        const tabId = flowTab as number;

        const key = generateKey();
        const taskKey = `task_${key}`;

        sendLogToPopup(`\n🧪 Processing batch of ${promptCounts} prompt(s)...`, "info");

        await chrome.storage.session.set({
          [taskKey]: {
            tabId,
            imageIndex: currentImageIndex,
            totalPrompts: promptCounts,
            status: "pending",
            createdAt: Date.now(),
          },
        });

        if (pendingFallbackRetry && currentConfig) {
          const currentModel = currentConfig.aiModel as string;
          const newModal = currentModel === "nano banana pro" ? "nano banana 2" : "imagen 4";
          currentConfig.aiModel = newModal;
        }

        chrome.tabs.sendMessage(tabId, {
          action: "GENERATE_IMAGE_BATCH",
          data: {
            image: currentImage,
            prompts: Array.isArray(prompts) ? prompts : [],
            imageIndex: currentImageIndex,
            imageName: currentImage.name,
            key,
            config: currentConfig,
            isFirst: localCount === 1 || pendingFallbackRetry,
          },
        });

        if (pendingFallbackRetry) {
          pendingFallbackRetry = false;
        }

        const result = await waitForTask(key);

        if (!result.success) {
          throw new Error(result.error || "Batch processing failed");
        } else {
          sendLogToPopup(`✅ Batch complete! (${promptCounts} variations)`, "success");
        }

        await clearSessionTasks();
        imageSuccess = true;
        localCount++;
        sendProgressToPopup(currentImageIndex + 1, totalImages);
        break; // Success — exit retry loop

      } catch (error) {
        lastError = error as Error;
        sendLogToPopup(`⚠️ Attempt ${retry + 1} failed: ${(error as Error).message}`, "warning");

        if ((error as Error).message.includes("LOGIN_REQUIRED")) {
          sendLogToPopup("❌ Fatal error: Login required. Please log in and restart.", "error");
          chrome.runtime.sendMessage({ action: "ERROR", text: "Please log into Google and restart generation" }).catch(() => { });
          stopGeneration();
          return;
        }

        if (retry < MAX_RETRIES_PER_IMAGE - 1) {
          const backoffTime = 5000;
          sendLogToPopup(`⏳ Waiting ${backoffTime}ms before retry...`, "info");
          await sleep(backoffTime);
          localCount++;
        }
      }
    }

    // After all retries
    if (!imageSuccess) {
      failedImages.push({
        index: currentImageIndex,
        error: lastError?.message || "Unknown error"
      });
      sendLogToPopup(`❌ Image ${imageNumber} failed after ${MAX_RETRIES_PER_IMAGE} attempts. Continuing to next image...`, "error");
    }

    if (pendingFallbackRetry) {
      sendLogToPopup(`🔁 Retrying same image (index ${currentImageIndex + 1}) with lower model...`, "warning");
    } else {
      currentImageIndex++;
    }
    
    await saveProgress();

    if (currentImageIndex < totalImages) {
      sendLogToPopup("⏳ Preparing for next image...", "info");
      await sleep(3000);
    }
  }
}

function waitForTask(key: string): Promise<{ success: boolean; error?: string }> {
  return new Promise((resolve) => {
    const taskKey = `task_${key}`;
    const interval = setInterval(async () => {
      const result = await chrome.storage.session.get(taskKey);
      const task = result[taskKey] as Record<string, unknown>;
      if (task?.status === "done") {
        clearInterval(interval);
        resolve({ success: true });
      }
      if (task?.status === "error") {
        clearInterval(interval);
        resolve({ success: false, error: task.error as string });
      }
    }, 1000);
  });
}

async function stopGeneration(skipSave = false): Promise<void> {
  if (!skipSave) {
    await saveProgress();
  }
  await closeTabs();
  await clearSessionTasks();
  sendLogToPopup("⏹️  Bot stopped", "warning");
  isRunning = false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sendProgressToPopup(current: number, total: number): void {
  chrome.runtime.sendMessage({ action: "PROGRESS_UPDATE", current, total }).catch(() => { });
}

function sendLogToPopup(text: string, type = "info"): void {
  chrome.runtime.sendMessage({ action: "LOG", text: text, type: type }).catch(() => { });
}

async function handleTaskComplete(data: Record<string, unknown>): Promise<void> {
  if (data.fallbackResult) {
    const reason = data.fallbackResult as string;
    if (currentModelIndex < MODEL_FALLBACK_SEQUENCE.length - 1) {
      currentModelIndex++;
      const newModel = MODEL_FALLBACK_SEQUENCE[currentModelIndex];
      if (currentConfig) currentConfig = { ...currentConfig, aiModel: newModel };
      sendLogToPopup(`⚠️ Rate limit hit. Auto-switching model to: ${newModel.toUpperCase()}`, "warning");
      if (reason === "RETRY_SAME") {
        pendingFallbackRetry = true;
        sendLogToPopup(`🔁 Will retry same image with ${newModel}`, "warning");
      } else {
        sendLogToPopup(`⏭️ Will continue to next image with ${newModel}`, "info");
      }
    } else {
      sendLogToPopup(`ℹ️ Rate limit hit but already on last model (${MODEL_FALLBACK_SEQUENCE[currentModelIndex]}). Continuing...`, "warning");
    }
  }

  const taskKey = `task_${data.key}`;
  await chrome.storage.session.set({
    [taskKey]: { status: "done", completedAt: Date.now() },
  });
}

async function handleTaskError(data: Record<string, unknown>, error: Record<string, string>): Promise<void> {
  const taskKey = `task_${data.key}`;
  await chrome.storage.session.set({
    [taskKey]: {
      status: "error",
      error: error?.message || "Unknown error",
      completedAt: Date.now(),
    },
  });
}

async function clearSessionTasks(): Promise<void> {
  const all = await chrome.storage.session.get(null);
  const taskKeys = Object.keys(all).filter((k) => k.startsWith("task_"));
  await chrome.storage.session.remove(taskKeys);
}

async function saveProgress(): Promise<void> {
  await chrome.storage.local.set({
    progress: {
      currentImageIndex,
      totalImages,
      promptCounts,
      status: isRunning ? "running" : "stopped",
      modelIndex: currentModelIndex
    },
  });
}

async function loadProgress(): Promise<Record<string, unknown> | null> {
  const { progress } = await chrome.storage.local.get("progress");
  return progress as Record<string, unknown> || null;
}

export { }
