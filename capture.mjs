import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const runtime = join(process.env.HOME, '.local/share/omgithub-playwright')
const require = createRequire(join(runtime, 'package.json'))
const { chromium } = require('playwright')
const url = process.env.CAPTURE_URL
const output = process.env.CAPTURE_DIR
if (!url || !output) throw new Error('CAPTURE_URL and CAPTURE_DIR are required.')
try {
  const parsed = new URL(url)
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('CAPTURE_URL must use HTTP or HTTPS.')
} catch (error) {
  throw new Error(`Invalid CAPTURE_URL: ${error.message}`)
}

const configPath = join(runtime, process.platform === 'darwin' ? 'metal.json' : 'linux.json')
const config = JSON.parse(readFileSync(configPath, 'utf8'))
if (process.platform === 'linux') {
  process.env.DISPLAY ||= ':' + readFileSync(join(runtime, 'display'), 'utf8').trim()
}
const transient = error => Object.assign(error instanceof Error ? error : new Error(String(error)), { exitCode: 75 })
let browser
let exitCode = 0
try {
  browser = await chromium.launch({ ...config.browser.launchOptions, timeout: 30000 }).catch(error => { throw transient(error) })
  for (const [name, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
    let page
    try {
      page = await browser.newPage({ viewport: { width, height } }).catch(error => { throw transient(error) })
      page.setDefaultTimeout(30000)
      const pageErrors = []
      const badResponses = []
      page.on('pageerror', error => pageErrors.push(error.message))
      page.on('response', response => {
        if (response.status() >= 400 && new URL(response.url()).origin === new URL(url).origin) {
          badResponses.push(`${response.status()} ${response.url()}`)
        }
      })
      const response = await page.goto(url, { waitUntil: 'load', timeout: 45000 }).catch(error => { throw transient(error) })
      if (!response?.ok()) {
        const status = response?.status()
        const temporary = !response || [408, 429, 500, 502, 503, 504].includes(status)
        throw Object.assign(new Error(`Preview navigation returned HTTP ${status ?? 'no response'}`), { exitCode: temporary ? 75 : 1 })
      }
      try {
        await page.locator('#content').waitFor({ state: 'visible', timeout: 15000 })
        await page.waitForFunction(() => {
          const content = document.querySelector('#content')
          return document.fonts.status === 'loaded' && Boolean(content?.textContent?.trim())
        }, undefined, { timeout: 15000 })
      } catch (error) {
        throw new Error(`Rendered app did not become ready: ${error.message}`)
      }
      await page.waitForTimeout(500)
      if (pageErrors.length) throw new Error(`Page rendering error: ${pageErrors.join('; ')}`)
      if (badResponses.length) throw new Error(`Failed same-origin resources: ${badResponses.join('; ')}`)
      await page.screenshot({ path: join(output, `final-${name}.png`), fullPage: true, timeout: 30000 }).catch(error => { throw transient(error) })
      console.log(`Captured ${name} (${width}x${height}) at ${url}`)
    } catch (error) {
      exitCode = error.exitCode || 1
      throw error
    } finally {
      await page?.close().catch(error => {
        if (!exitCode) exitCode = 75
        console.error(`Could not close capture page: ${error.message}`)
      })
    }
  }
} catch (error) {
  exitCode ||= error.exitCode || 1
  console.error(error)
} finally {
  await browser?.close().catch(error => {
    if (!exitCode) exitCode = 75
    console.error(`Could not close capture browser: ${error.message}`)
  })
}
process.exitCode = exitCode
