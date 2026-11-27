/**
 * Browser test for interactive guides (demo mode, no Supabase needed).
 *
 *   npm run build && npx vite preview --port 4173 &
 *   BASE_URL=http://localhost:4173 node tests/e2e/interactive-guide.e2e.mjs
 *
 * Requires Playwright (`npm i -D playwright` + `npx playwright install chromium`)
 * when run outside the DevNotes CI image.
 */
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

// require() also finds a globally installed Playwright (NODE_PATH).
const { chromium } = createRequire(import.meta.url)('playwright')

const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const here = dirname(fileURLToPath(import.meta.url))
const shots = process.env.SHOTS ?? join(here, 'screenshots')
mkdirSync(shots, { recursive: true })
const SAMPLE = join(here, '..', '..', 'public/guides/epson-l3250/devnotes-guide-epson-l3250.zip')
const PHOTO = join(here, '..', '..', 'public/guides/epson-l3250/panel-epson-l3250.jpeg')

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
const step = (name) => console.log(`• ${name}`)

// ── Sign in (demo owner) ──────────────────────────────────────
step('sign in as demo owner')
await page.goto(`${BASE}/login`)
await page.getByRole('button', { name: 'Continue as owner' }).click()
await page.waitForURL((u) => !u.pathname.startsWith('/login'))

// ── Old notes still open as before ────────────────────────────
step('old sample note renders as before')
await page.goto(`${BASE}/notes`)
const firstNote = page.locator('a[href^="/notes/"]').first()
const oldHref = await firstNote.getAttribute('href')
await page.goto(`${BASE}${oldHref}`)
await page.locator('article h1').waitFor()
assert.equal(await page.locator('.guide-block').count(), 0)
assert.ok((await page.locator('.prose-note').innerText()).length > 50)

// ── Import the sample package through the UI ──────────────────
step('import sample package with preview + validation')
await page.goto(`${BASE}/settings#guide-package`)
await page.locator('input[type=file][accept*=".zip"]').setInputFiles(SAMPLE)
const dialog = page.getByRole('dialog', { name: 'Impor paket panduan' })
await dialog.getByText(/Paket valid: 1 panduan, 8 penanda, 5 tindakan/).waitFor()
await dialog.locator('.guide-block img').first().waitFor()
await page.screenshot({ path: join(shots, '01-import-preview.png') })
// Double click must not create two notes.
const importBtn = dialog.getByRole('button', { name: 'Impor', exact: true })
await importBtn.dblclick()
await page.waitForURL(/\/notes\/panduan-interaktif-epson-l3250$/)

// ── Photo, markers, Cleaning → Stop highlighted + steps ───────
step('reader shows photo and markers; Cleaning highlights Stop')
const guide = page.locator('.guide-block')
await guide.locator('.guide-stage img').waitFor()
assert.equal(await guide.locator('.guide-marker').count(), 8)
await guide.getByRole('button', { name: 'Cleaning', exact: true }).click()
assert.equal(await guide.getByRole('button', { name: 'Cleaning', exact: true }).getAttribute('aria-pressed'), 'true')
const hi = guide.locator('.guide-marker.is-hi')
assert.equal(await hi.count(), 1)
assert.match(await hi.getAttribute('aria-label'), /Penanda 6: Stop/)
await guide.getByText('Langkah 1 dari 5').waitFor()
await guide.getByRole('heading', { name: 'Pastikan printer siap' }).waitFor()
await guide.getByRole('button', { name: 'Berikutnya' }).click()
await guide.getByRole('button', { name: 'Berikutnya' }).click()
await guide.getByRole('heading', { name: 'Tahan Stop ±5 detik' }).waitFor()
assert.match(await guide.locator('.guide-marker.is-hi').first().getAttribute('aria-label'), /Stop/)
await guide.getByRole('button', { name: 'Tandai selesai' }).click() // marks step 3, moves to 4
await guide.getByText('Langkah 4 dari 5').waitFor()
await guide.scrollIntoViewIfNeeded()
await page.screenshot({ path: join(shots, '02-cleaning-stop.png') })

step('clicking a marker explains it; "Tampilkan semua" clears highlight')
await guide.locator('.guide-marker').nth(2).click()
await guide.getByText(/Tekan sekali: laporan koneksi/).waitFor()
await guide.getByRole('button', { name: 'Tampilkan semua' }).click()
assert.equal(await guide.locator('.guide-marker.is-hi').count(), 0)
await guide.getByRole('button', { name: 'Cleaning', exact: true }).click()

step('reload keeps note and per-device progress')
await page.reload()
await guide.locator('.guide-stage img').waitFor()
assert.equal(await guide.getByRole('button', { name: 'Cleaning', exact: true }).getAttribute('aria-pressed'), 'true')
await guide.getByText('Langkah 4 dari 5').waitFor()
await guide.getByText('1 selesai', { exact: false }).waitFor()
await guide.getByRole('button', { name: 'Ulangi panduan' }).click()
await guide.getByText('Langkah 1 dari 5').waitFor()

step('re-import is detected; no duplicate note')
await page.goto(`${BASE}/settings#guide-package`)
await page.locator('input[type=file][accept*=".zip"]').setInputFiles(SAMPLE)
await dialog.getByRole('button', { name: 'Impor', exact: true }).click()
await dialog.getByText(/sudah ada/).waitFor()
await dialog.getByRole('button', { name: 'Batal' }).click()
const count = await page.evaluate(() => JSON.parse(localStorage.getItem('devnotes:local:v1')).notes.filter((n) => n.slug.startsWith('panduan-interaktif-epson')).length)
assert.equal(count, 1)

// ── Dark mode + phone layout ──────────────────────────────────
step('dark mode and phone width')
await page.emulateMedia({ colorScheme: 'dark' })
await page.setViewportSize({ width: 390, height: 844 })
await page.goto(`${BASE}/notes/panduan-interaktif-epson-l3250`)
await guide.locator('.guide-stage img').waitFor()
await guide.getByRole('button', { name: 'Cleaning', exact: true }).click()
await guide.scrollIntoViewIfNeeded()
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
assert.ok(overflow <= 1, `no horizontal scroll on phone (overflow ${overflow}px)`)
assert.equal(await page.evaluate(() => document.documentElement.classList.contains('dark')), true)
await page.screenshot({ path: join(shots, '03-phone-dark.png') })
await page.setViewportSize({ width: 1280, height: 900 })

// ── Keyboard ─────────────────────────────────────────────────
step('keyboard: actions and markers are reachable buttons')
await page.goto(`${BASE}/notes/panduan-interaktif-epson-l3250`)
await guide.getByRole('button', { name: 'Fotokopi' }).focus()
await page.keyboard.press('Enter')
assert.equal(await guide.locator('.guide-marker.is-hi').count(), 2)

// ── Build a guide in the editor without code ──────────────────
step('create a guide from the editor (no code)')
await page.goto(`${BASE}/new?type=guide`)
await page.getByLabel('Title').fill('Panduan router uji')
await page.getByRole('button', { name: 'Sisipkan panduan interaktif' }).click()
const ed = page.getByRole('dialog', { name: 'Panduan interaktif' })
await ed.getByLabel('Judul panduan (opsional)').fill('Router depan')
await ed.locator('input[type=file]').setInputFiles(PHOTO)
await ed.locator('.guide-stage img').first().waitFor()
// Click on the photo to add two markers.
const stage = ed.locator('.guide-stage').first()
const box = await stage.boundingBox()
await stage.click({ position: { x: box.width * 0.3, y: box.height * 0.4 } })
await stage.click({ position: { x: box.width * 0.8, y: box.height * 0.4 } })
await ed.getByLabel('Nama penanda 1').fill('Reset')
await ed.getByLabel('Deskripsi penanda 1').fill('Lubang kecil di belakang')
await ed.getByLabel('Nama penanda 2').fill('WPS')
// Drag marker 2 a bit, then nudge with keyboard.
const m2 = ed.locator('.guide-marker').nth(1)
const b2 = await m2.boundingBox()
await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2)
await page.mouse.down()
await page.mouse.move(b2.x + b2.width / 2 - 40, b2.y + b2.height / 2 + 20, { steps: 5 })
await page.mouse.up()
await m2.focus()
await page.keyboard.press('ArrowRight')
await ed.getByRole('button', { name: 'Tambah tindakan' }).click()
await ed.getByLabel('Nama tombol tindakan 1').fill('Reset pabrik')
await ed.locator('label').filter({ hasText: 'Reset' }).first().click() // link marker 1
await ed.getByLabel('Judul langkah 1').fill('Tekan lubang reset 10 detik')
await ed.getByRole('button', { name: 'Tambah langkah' }).click()
await ed.getByLabel('Judul langkah 2').fill('Tunggu lampu berkedip')
await ed.getByLabel('Catatan penting langkah 2').fill('Jangan cabut daya')
// Live preview reacts.
await ed.locator('.prose-note').getByRole('button', { name: 'Reset pabrik' }).click()
await ed.locator('.prose-note').getByText('Langkah 1 dari 2').waitFor()
await page.screenshot({ path: join(shots, '04-editor.png') })
await ed.getByRole('button', { name: 'Simpan ke catatan' }).click()
await ed.waitFor({ state: 'detached' })
await page.getByText('Saved', { exact: true }).waitFor({ timeout: 10000 })
const content = await page.getByLabel('Note content (Markdown)').inputValue()
assert.match(content, /```devnotes-guide/)
assert.match(content, /"label": "Reset pabrik"/)

step('saved guide works after reload')
await page.reload()
await page.getByRole('button', { name: /Edit “Router depan”/ }).waitFor()
await page.getByRole('button', { name: 'Preview' }).first().click()
const pv = page.locator('.guide-block')
await pv.getByRole('button', { name: 'Reset pabrik' }).click()
assert.match(await pv.locator('.guide-marker.is-hi').getAttribute('aria-label'), /Penanda 1: Reset/)
await pv.getByRole('button', { name: 'Berikutnya' }).click()
await pv.getByText('Jangan cabut daya').waitFor()

step('edit existing guide from preview')
await pv.getByRole('button', { name: 'Edit panduan' }).click()
await ed.getByLabel('Nama penanda 2').fill('Tombol WPS')
await ed.getByRole('button', { name: 'Simpan ke catatan' }).click()
await page.getByText('Saved', { exact: true }).waitFor({ timeout: 10000 })
await pv.getByRole('button', { name: 'Penanda 2: Tombol WPS' }).waitFor()

step('export the imported note as package and re-validate')
await page.goto(`${BASE}/notes/panduan-interaktif-epson-l3250`)
await page.getByRole('button', { name: 'More actions' }).click()
const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Ekspor paket panduan (.zip)' }).click()])
const exported = join(shots, 'exported.zip')
await download.saveAs(exported)
await page.goto(`${BASE}/settings#guide-package`)
await page.locator('input[type=file][accept*=".zip"]').setInputFiles(exported)
await dialog.getByText(/Paket valid: 1 panduan, 8 penanda, 5 tindakan, 25 langkah, 1 gambar/).waitFor()
await dialog.getByRole('button', { name: 'Batal' }).click()

step('visitor (signed out) cannot see the private draft')
await page.evaluate(() => localStorage.removeItem('devnotes:local:session'))
await page.goto(`${BASE}/notes/panduan-interaktif-epson-l3250`)
await page.getByText(/not found|tidak ditemukan|couldn.t find/i).first().waitFor()

const relevant = errors.filter((e) => !/favicon|Failed to load resource/.test(e))
assert.deepEqual(relevant, [], relevant.join('\n'))
await browser.close()
console.log('All interactive guide browser checks passed.')
