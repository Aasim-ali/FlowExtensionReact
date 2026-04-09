// Flow Content Script — TypeScript port of content.js
// Handles interaction with Google Labs Flow

console.log('🤖 Flow Bot Content Script Loaded')

// ----------------------------------------------------------------------------
// UTILITIES
// ----------------------------------------------------------------------------

function log(message: string, type = 'info') {
  chrome.runtime.sendMessage({ action: 'CONTENT_LOG', text: message, type }).catch(() => {})
}

async function sleep(ms: number): Promise<void> {
  const jitter = Math.random() * 1000
  return new Promise((resolve) => setTimeout(resolve, ms + jitter))
}

function waitForElement(selector: string, timeout = 10000, parent: Element | null = null): Promise<Element> {
  return new Promise((resolve, reject) => {
    const startTime = Date.now()
    const interval = setInterval(() => {
      if (parent) parent.scrollIntoView({ behavior: 'smooth' })
      let element: Element | null = null
      if (selector.startsWith('//')) {
        element = document.evaluate(selector, parent || document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue as Element
      } else {
        element = (parent || document).querySelector(selector)
      }
      if (element) { clearInterval(interval); resolve(element) }
      if (Date.now() - startTime > timeout) { clearInterval(interval); reject(new Error(`Element not found: ${selector}`)) }
    }, 200)
  })
}

function gaussianRandom(min: number, max: number): number {
  let u = 0, v = 0
  while (u === 0) u = Math.random()
  while (v === 0) v = Math.random()
  let num = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v)
  num = num / 10.0 + 0.5
  if (num > 1 || num < 0) return gaussianRandom(min, max)
  return Math.floor(num * (max - min + 1) + min)
}

const randomSleep = async (min: number, max: number) => {
  const ms = gaussianRandom(min, max)
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function activateMe() {
  await chrome.runtime.sendMessage({ action: 'ACTIVATE_ME' })
}

function generateKey(): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

// ----------------------------------------------------------------------------
// PROMPT RULES
// ----------------------------------------------------------------------------

const PROMPT_RULES = `

CRITICAL RULES — FOLLOW EXACTLY, NO EXCEPTIONS:
⚠️ DO NOT change, alter, deform, replace, or obscure the subject IN ANY WAY.
⚠️ PRESERVE the subject's exact shape, structure, materials, colors, textures, and every fine detail — 100% identical to the reference image.
⚠️ ONLY change the background or environment around the subject.
⚠️ The subject must remain PIXEL-PERFECT and UNCHANGED.
If you change the subject in any way, the output is WRONG.`

// ----------------------------------------------------------------------------
// PROVIDERS
// ----------------------------------------------------------------------------

class AutomationProvider {
  isProcessing = false
  async generateImage(_data: unknown): Promise<void> {
    throw new Error('generateImage() must be implemented by concrete provider')
  }
}

interface GenerationData {
  image: { data: string; name: string; type: string }
  imageName: string
  imageIndex: number
  prompts: string[]
  config: {
    aiModel?: string
    count?: number
    mode?: string
    subject?: string
    ratio?: string
    quality?: string
    folderName?: string
  }
  isFirst: boolean
  key: string
}

class FlowProvider extends AutomationProvider {
  private SELECTORS = {
    newProjectButton: '//button[contains(translate(., "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz"), "new project")]',
    fileDropArea: '//div[@data-testid="virtuoso-scroller"]',
    generatedImage: 'img[alt="Generated image"]',
    configTrigger: '//button[@aria-haspopup="menu" and contains(translate(., "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz"), "x")]',
    modelModalButton: 'button[aria-haspopup="menu"]',
    modelMenuItem: '[role="menuitem"]',
    promptInput: '//div[@data-slate-editor="true" or @contenteditable="true"]',
    submitButton: '//button[.//i[contains(text(), "arrow_forward")]]',
    imageContainer: '//div[@data-testid="virtuoso-scroller"]',
    plusButton: '//button[.//i[contains(text(), "add_2")]]',
    failedImage: '//div[@data-tile-id][.//i[contains(@class, "google-symbols") and text()="warning"] and .//div[text()="Failed"] and not(ancestor::div[@data-tile-id])]',
    retryButton: '//button[.//i[contains(text(), "refresh")]]',
    imageSelectionBox: '//div[@data-index="0" and @data-item-index="0" and @data-known-size="56"]',
    downloadQualityButtons: '//button[@role="menuitem"][contains(., "1K") or contains(., "2K") or contains(., "4K")]',
    downloadModalButton: '//div[@role="menuitem"]//div[contains(text(), "Download")]',
  }

  private data!: GenerationData
  private subjectImageSrc = ''
  private baselineFailedIds = new Set<string>()

  async typeTextDelayBasedOnModal(): Promise<number> {
    const aiModel = this.data.config?.aiModel?.toLowerCase() || 'nano banana pro'
    if (aiModel.includes('imagen 4')) return 5000
    if (aiModel.includes('nano banana 2')) return 5000 * (((this.data?.config?.count || 2) + 1) / 2)
    if (aiModel.includes('veo')) return 60000 * ((this.data?.config?.count || 2) + 1)
    if (aiModel.includes('nano banana pro')) return 15000 * ((this.data?.config?.count || 2) + 1)
    return 10000
  }

  async generateImageBatch(data: GenerationData): Promise<void> {
    if (window.location.href.includes('accounts.google.com') || window.location.href.includes('/signin')) {
      const error = new Error('LOGIN_REQUIRED: Page redirected to Google login')
      log(error.message, 'error')
      chrome.runtime.sendMessage({ action: 'TASK_ERROR', error: { message: error.message, stack: error.stack, url: window.location.href }, data: { imageIndex: data.imageIndex, key: data.key } })
      return
    }

    if (this.isProcessing) { log('Already processing, skipping...', 'warning'); return }
    this.isProcessing = true
    this.data = data

    try {
      log(`🚀 Starting batch generation with ${data.prompts.length} prompt(s)`, 'info')
      this.baselineFailedIds = new Set(this.getFailedImages().map(el => (el as HTMLElement).dataset.tileId || ''))

      await chrome.runtime.sendMessage({ action: 'START_OVERLAY_IN_MAIN_WORLD' })

      log('📤 Uploading subject image...', 'info')
      await this.uploadImage(data.image)
      log('✓ Image uploaded', 'success')

      if (data.isFirst) {
        log('🔧 Applying generation config...', 'info')
        await this.applyConfig(data.config)
        log('✓ Config applied', 'success')
      }

      log(`🔄 Submitting ${data.prompts.length} prompt(s) sequentially...`, 'info')
      for (let i = 0; i < data.prompts.length; i++) {
        if (i !== 0) {
          log(`🔘 Clicking Add button for image selection ${i + 1}...`, 'info')
          await this.selectSubjectImage(data.imageName)
          log('✓ Add button clicked', 'success')
        }

        const prompt = data.prompts[i]
        log(`📝 [${i + 1}/${data.prompts.length}] Typing prompt: "${prompt.substring(0, 50)}..."`, 'info')
        await this.typePrompt(prompt)
        log(`✓ Prompt ${i + 1} typed`, 'success')

        log(`🔘 Clicking Generate for prompt ${i + 1}...`, 'info')
        await this.clickGenerate()
        log(`✓ Generation ${i + 1} started`, 'success')

        const expectedCount = (this.data.config.count || 2) * (i + 1)
        const result = await this.waitAfterSend(expectedCount)
        await randomSleep(1000, 3000)

        if ((result as { hasRateLimit?: boolean } | undefined)?.hasRateLimit) {
          await this.changeModal(expectedCount)
        }
      }

      log(`✅ All ${data.prompts.length} prompt(s) submitted!`, 'success')

      const cfgCount = this.data.config?.count ?? 2
      const expectedImageCount = data.prompts.length * parseInt(String(cfgCount), 10)
      log(`\n⏳ Waiting and downloading ${expectedImageCount} image(s) progressively...`, 'info')

      const key = generateKey()
      const { actualDownloads, fallbackResult } = await this.waitForAndDownloadImages(expectedImageCount, async (img, index) => {
        log(`📥 Downloading image ${index + 1}/${expectedImageCount}...`, 'info')
        await this.downloadImage(data.imageName, data.imageIndex, img, key)
        log(`✓ Image ${index + 1} downloaded`, 'success')
      })

      const downloadResult = await chrome.runtime.sendMessage({ action: 'WAIT_FOR_EXPECTED_DOWNLOADS', expectedImages: actualDownloads })
      log(`✅ ${downloadResult?.downloadedImages || 0} images downloaded successfully!`, 'success')

      if (fallbackResult) log(`🔀 Sending model fallback signal: ${fallbackResult}`, 'warning')

      chrome.runtime.sendMessage({
        action: 'TASK_COMPLETE',
        data: { imageIndex: data.imageIndex, key: data.key, totalProcessed: data.prompts.length, fallbackResult },
      })

    } catch (error) {
      log(`❌ Batch Error: ${(error as Error).message}`, 'error')
      chrome.runtime.sendMessage({
        action: 'TASK_ERROR',
        error: { message: (error as Error).message || 'Unknown error', stack: (error as Error).stack, url: window.location.href },
        data: { imageIndex: data.imageIndex, key: data.key },
      })
    } finally {
      await chrome.runtime.sendMessage({ action: 'REMOVE_OVERLAY_IN_MAIN_WORLD' })
      this.isProcessing = false
    }
  }

  async uploadImage(subjectImageData: { data: string; name: string; type: string }): Promise<void> {
    await sleep(3000); await activateMe()
    log('⏳ Waiting for file drop area...', 'info')
    await waitForElement(this.SELECTORS.fileDropArea, 30000)
    await chrome.runtime.sendMessage({ action: 'UPLOAD_IN_MAIN_WORLD', imageData: subjectImageData, fileDropSelector: this.SELECTORS.fileDropArea })
    log('⏳ Waiting for image preview...', 'info')
    const image = await waitForElement(this.SELECTORS.generatedImage, 60000) as HTMLImageElement
    await sleep(3000)
    log('✓ Image uploaded', 'success')
    this.subjectImageSrc = image.src
  }

  async applyConfig(config: GenerationData['config']): Promise<void> {
    if (!config) { log('No config provided, skipping', 'info'); return }
    const response = await chrome.runtime.sendMessage({
      action: 'APPLY_CONFIG_IN_MAIN_WORLD', config,
      selectors: { configTrigger: this.SELECTORS.configTrigger, modelModalButton: this.SELECTORS.modelModalButton, modelMenuItem: this.SELECTORS.modelMenuItem },
    })
    if (response && !response.ok) throw new Error(`applyConfig failed: ${response.error}`)
  }

  async changeModal(expected: number): Promise<void> {
    const isNeeded = (this.data.prompts.length * (this.data.config.count || 2) + 1) >= expected
    if (!isNeeded) return
    log('🔄 Changing model...', 'info')
    const currentModal = this.data.config?.aiModel?.toLowerCase() || ''
    if (currentModal === 'imagen 4') return
    let newModal = currentModal.includes('pro') ? 'nano banana 2' : 'imagen 4'
    log(`🔄 Changing model to ${newModal}...`, 'info')
    const response = await chrome.runtime.sendMessage({
      action: 'ENSURE_MODEL_IN_MAIN_WORLD',
      selectors: { configTrigger: this.SELECTORS.configTrigger, modelModalButton: this.SELECTORS.modelModalButton, modelMenuItem: this.SELECTORS.modelMenuItem },
      modal: newModal,
    })
    if (response && !response.ok) log('Model change failed', 'error')
    this.data.config.aiModel = newModal
    await chrome.runtime.sendMessage({ action: 'MODEL_CHANGED', model: newModal })
    log('Model changed successfully', 'success')
    await sleep(3000)
  }

  async selectSubjectImage(imageName: string): Promise<void> {
    await chrome.runtime.sendMessage({
      action: 'SELECT_IMAGE_IN_MAIN_WORLD',
      selectors: { plusButton: this.SELECTORS.plusButton, imageSelectionBox: this.SELECTORS.imageSelectionBox },
      imageName,
    })
  }

  async typePrompt(prompt: string): Promise<void> {
    await chrome.runtime.sendMessage({ action: 'TYPE_PROMPT_IN_MAIN_WORLD', prompt, selector: this.SELECTORS.promptInput })
    await sleep(2000)
  }

  async clickGenerate(): Promise<void> {
    await chrome.runtime.sendMessage({ action: 'CLICK_IN_MAIN_WORLD', selector: this.SELECTORS.submitButton })
  }

  async waitAfterSend(expectedCount: number): Promise<unknown> {
    const aiModel = this.data.config?.aiModel?.toLowerCase() || 'nano banana pro'
    if (!aiModel.includes('pro')) {
      const sleepTime = await this.typeTextDelayBasedOnModal()
      log(`⏱️ Waiting ${sleepTime}ms before next prompt...`, 'info')
      await sleep(sleepTime); return
    }
    log(`Waiting for ${expectedCount} images in pro modal...`, 'info')
    const timeout = 30000 * (this.data.config?.count || 2)
    const start = Date.now()
    return new Promise((resolve) => {
      const interval = setInterval(() => {
        if (Date.now() - start > timeout) { clearInterval(interval); resolve(undefined); return }
        const images = Array.from(document.querySelectorAll(this.SELECTORS.generatedImage)).filter(img => !(img as HTMLImageElement).src.includes(this.subjectImageSrc))
        const failedImages = this.getFailedImages().filter(el => !(this.baselineFailedIds && this.baselineFailedIds.has((el as HTMLElement).dataset.tileId || '')))
        if (images.length >= expectedCount || failedImages.length + images.length >= expectedCount) { clearInterval(interval); resolve(undefined) }
      }, 500)
    })
  }

  isVisible = (element: Element): boolean => {
    if (!element) return false
    const rect = element.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return false
    if (rect.top >= window.innerHeight || rect.bottom <= 0 || rect.left >= window.innerWidth || rect.right <= 0) return false
    const s = window.getComputedStyle(element)
    if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) === 0) return false
    return true
  }

  isHiddenByLoadingLayer = (child: Element, tileEl: Element): boolean => {
    let node = child.parentElement
    while (node && node !== tileEl && node !== document.body) {
      if ((node as HTMLElement).style.opacity === '0' || (node as HTMLElement).style.display === 'none' || (node as HTMLElement).style.visibility === 'hidden') return true
      node = node.parentElement
    }
    return false
  }

  getFailedImages = (): Element[] => {
    const result = document.evaluate(this.SELECTORS.failedImage, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null)
    return Array.from({ length: result.snapshotLength }, (_, i) => result.snapshotItem(i) as Element)
      .filter(el => {
        if (!this.isVisible(el)) return false
        const warningIcon = el.querySelector('i.google-symbols')
        if (!warningIcon) return false
        const failedDiv = Array.from(el.querySelectorAll('div')).find(div => div.textContent?.trim() === 'Failed')
        if (!failedDiv) return false
        if (this.isHiddenByLoadingLayer(warningIcon, el)) return false
        if (this.isHiddenByLoadingLayer(failedDiv, el)) return false
        return true
      })
  }

  async waitForAndDownloadImages(expectedCount: number, onImageReady: (img: HTMLImageElement, index: number) => Promise<void>): Promise<{ actualDownloads: number; fallbackResult: string | null }> {
    const aiModel = this.data.config?.aiModel?.toLowerCase() || 'nano banana pro'
    const getPerItemTime = () => {
      if (aiModel.includes('imagen 4')) return 15000
      if (aiModel.includes('nano banana 2')) return 35000
      if (aiModel.includes('veo')) return 180000
      if (aiModel.includes('nano banana pro')) return 60000
      return 10000
    }
    const timeout = expectedCount * getPerItemTime() + 60000
    const start = Date.now()
    const processedImages = new Set<string>()
    const failedImages = new Set<string>()
    const queuedImages: { img: HTMLImageElement; index: number }[] = []
    let isDownloading = false
    let totalProcessed = 0
    let totalQueued = 0
    let scanStopped = false
    let hasCreatedListener = false
    let actualDownloads = 0
    let resolved = false
    let fallbackResult: string | null = null

    return new Promise((resolve) => {
      let scanInterval: ReturnType<typeof setInterval>

      const processQueue = async () => {
        if (isDownloading) return
        isDownloading = true
        if (!hasCreatedListener) { hasCreatedListener = true; await chrome.runtime.sendMessage({ action: 'CREATE_DOWNLOAD_LISTENER' }) }
        while (queuedImages.length > 0) {
          const { img, index } = queuedImages.shift()!
          try { await onImageReady(img, index); actualDownloads++ } catch (e) { log(`❌ Download error for image ${index + 1}: ${(e as Error).message}`, 'error') }
          totalProcessed++
        }
        isDownloading = false
        checkCompletion()
      }

      const checkCompletion = () => {
        if (resolved) return
        if (totalProcessed >= expectedCount) {
          resolved = true; log(`✅ All ${expectedCount} image(s) fully processed!`, 'success')
          if (scanInterval) clearInterval(scanInterval); resolve({ actualDownloads, fallbackResult })
        } else if (scanStopped && !isDownloading && queuedImages.length === 0) {
          resolved = true; log(`⏱ Scan stopped. Processed ${totalProcessed}/${expectedCount} images.`, 'warning')
          if (scanInterval) clearInterval(scanInterval); resolve({ actualDownloads, fallbackResult })
        }
      }

      scanInterval = setInterval(() => {
        if (Date.now() - start > timeout) { clearInterval(scanInterval); scanStopped = true; log('🛑 Scan stopped (timeout).', 'warning'); checkCompletion(); return }
        const images = Array.from(document.querySelectorAll(this.SELECTORS.generatedImage)).filter(img => !(img as HTMLImageElement).src.includes(this.subjectImageSrc)) as HTMLImageElement[]
        let newlyFound = false
        for (const img of images) {
          if (!processedImages.has(img.src) && img.complete && img.naturalWidth > 0) {
            processedImages.add(img.src); queuedImages.push({ img, index: totalQueued }); totalQueued++; newlyFound = true
          }
        }
        const failedResults = this.getFailedImages().filter(el => !(this.baselineFailedIds && this.baselineFailedIds.has((el as HTMLElement).dataset.tileId || '')))
        let newlyFailedCount = 0
        failedResults.forEach(el => { const id = (el as HTMLElement).dataset.tileId; if (id && !failedImages.has(id)) { failedImages.add(id); newlyFailedCount++ } })
        const rateLimitFailed = failedResults.filter(el => el.textContent?.includes('too quickly'))
        if (newlyFailedCount > 0) log(`⚠️ ${newlyFailedCount} new failed image(s) (total failed: ${failedImages.size}/${expectedCount})`, 'warning')
        const totalAccountedFor = totalQueued + failedImages.size
        if (totalAccountedFor >= expectedCount && !scanStopped) {
          clearInterval(scanInterval); scanStopped = true
          const halfFailed = failedImages.size >= expectedCount / 2
          if (failedImages.size > 0 && rateLimitFailed.length > 0) {
            fallbackResult = halfFailed ? 'RETRY_SAME' : 'SKIP_TO_NEXT'
            log(halfFailed ? `🔁 >= Half images failed. Rate limit. Retrying with lower model.` : `⏭️ < Half failed. Will switch model for next image.`, 'warning')
          }
          log('🛑 Scan complete. Waiting for downloads...', 'info')
          if (newlyFound || queuedImages.length > 0) processQueue(); checkCompletion(); return
        }
        log(`Found ${totalQueued}/${expectedCount} | Downloaded: ${totalProcessed}/${expectedCount} | Failed: ${failedImages.size}`)
        if (newlyFound) { log(`🔍 Scanning... Queued: ${totalQueued}/${expectedCount}`, 'info'); processQueue() }
        checkCompletion()
      }, 2000)
    })
  }

  async downloadImage(originalImageName: string, imgIndex: number, img: HTMLImageElement, folderKey: string): Promise<void> {
    if (!img) throw new Error('Image not found')
    const uniqueKey = generateKey()
    const baseName = originalImageName.replace(/\.[^/.]+$/, '')
    const customFolder = this.data.config?.folderName
    let finalFolderName: string
    if (customFolder) {
      const match = customFolder.match(/^(.*?)(\d+)\s*$/)
      if (match) { const prefix = match[1]; const startNum = parseInt(match[2], 10); finalFolderName = `${prefix}${startNum + imgIndex}` }
      else { finalFolderName = imgIndex === 0 ? customFolder : `${customFolder} ${imgIndex + 1}` }
    } else { finalFolderName = `${baseName}_flow_${imgIndex + 1}_${folderKey}` }
    const filename = `${finalFolderName}/${baseName}_flow_${uniqueKey}.jpg`
    log(`📁 Will save to: ${filename}`, 'info')
    const interceptPromise = chrome.runtime.sendMessage({ action: 'DETECT_AND_REDOWNLOAD', filename })
    await new Promise(r => setTimeout(r, 200))
    await chrome.runtime.sendMessage({
      action: 'DOWNLOAD_IMAGE_IN_MAIN_WORLD', src: img.src,
      option: this.data.config?.quality ?? '2k',
      selectors: { imageCell: this.SELECTORS.generatedImage, downloadQualityButtons: this.SELECTORS.downloadQualityButtons, downloadModalButton: this.SELECTORS.downloadModalButton }
    })
    const interceptResult = await interceptPromise
    if (interceptResult?.success) log(`✅ Saved as: ${filename}`, 'success')
    else log(`⚠️ Filename interceptor missed (${interceptResult?.error || 'timeout'}).`, 'warning')
  }
}

// ----------------------------------------------------------------------------
// MAIN LISTENER
// ----------------------------------------------------------------------------

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.action === 'CLICK_NEW_PROJECT') {
    chrome.runtime.sendMessage({ action: 'CLICK_IN_MAIN_WORLD', selector: '//button[contains(translate(., "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz"), "new project")]' })
      .then(() => sendResponse({ success: true }))
      .catch(() => sendResponse({ success: false, error: 'click failed' }))
    return true
  }

  if (message.action === 'GENERATE_IMAGE_BATCH') {
    const provider = new FlowProvider()
    provider.generateImageBatch(message.data)
  }

  if (message.action === 'CHECK_TAB_READY') {
    sendResponse({ ready: document.readyState === 'complete', loading: !document.querySelector('.loader, .loading, [data-loading="true"]') })
  }
})
