const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const JSZip = require('jszip')
const { loadTs, root } = require('./helpers/load-ts.cjs')

const schema = loadTs('src/features/guides/schema.ts')
const pkg = loadTs('src/features/guides/package.ts')
const SAMPLE = fs.readFileSync(path.join(root, 'public/guides/epson-l3250/devnotes-guide-epson-l3250.zip'))
const PHOTO = fs.readFileSync(path.join(root, 'public/guides/epson-l3250/panel-epson-l3250.jpeg'))

// ── In-memory stand-ins for browser storage ────────────────────
function fakeIndexedDB() {
  const data = new Map()
  const req = (fn) => {
    const r = {}
    setTimeout(() => {
      try {
        r.result = fn()
        r.onsuccess?.()
      } catch (e) {
        r.error = e
        r.onerror?.()
      }
    })
    return r
  }
  const store = { put: (v, k) => req(() => data.set(k, v)), get: (k) => req(() => data.get(k)), delete: (k) => req(() => data.delete(k)) }
  const db = { transaction: () => ({ objectStore: () => store }), createObjectStore() {} }
  return { open: () => req(() => db), data }
}
function fakeLocalStorage() {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }
}

/** The real demo-mode data source (same owner/visibility rules as the app). */
function localSource(overrides = {}) {
  const localStorage = fakeLocalStorage()
  const mod = loadTs('src/features/notes/localSource.ts', {
    globals: { localStorage, indexedDB: fakeIndexedDB(), window: { addEventListener() {} } },
  })
  const source = mod.createLocalSource()
  return Object.assign(source, overrides)
}

async function signedInSource() {
  const s = localSource()
  await s.signIn('demo@devnotes.local', 'x')
  return s
}

function guideBlocks(markdown) {
  return schema.findGuideBlocks(markdown).map((b) => schema.parseGuideJson(b.json))
}

async function zipWith(files) {
  const zip = new JSZip()
  for (const [name, data] of Object.entries(files)) zip.file(name, data)
  return zip.generateAsync({ type: 'uint8array' })
}

async function sampleManifest() {
  const zip = await JSZip.loadAsync(SAMPLE)
  return JSON.parse(await zip.file('manifest.json').async('string'))
}

// ─────────────────────────────────────────────────────────────
// Schema
// ─────────────────────────────────────────────────────────────
const validGuide = () => ({
  version: 1,
  id: 'guide-1',
  title: 'Panel',
  image: { src: 'https://example.com/p.jpg', alt: 'Panel', width: 900, height: 1600 },
  markers: [{ id: 'stop', label: 'Stop', x: 82, y: 40, size: 9 }],
  actions: [{ id: 'clean', label: 'Cleaning', summary: 'Tahan Stop', markerIds: ['stop'], steps: [{ id: 's1', title: 'Tahan `Stop` ``` 5 detik' }], sources: [{ label: 'Epson', url: 'https://epson.com' }] }],
})

test('schema accepts a valid guide and normalises optional fields', () => {
  const r = schema.validateGuide(validGuide())
  assert.equal(r.ok, true, JSON.stringify(r.errors))
  assert.deepEqual([...r.data.actions[0].steps[0].markerIds], [])
  assert.equal(r.data.actions[0].steps[0].image, null)
  assert.equal(r.data.markers[0].description, '')
})

test('schema rejects scripts, local paths, bad coordinates, unknown markers and wrong versions', () => {
  const bad = (mutate) => {
    const g = validGuide()
    mutate(g)
    return schema.validateGuide(g)
  }
  for (const src of ['javascript:alert(1)', 'data:image/png;base64,AAAA', 'D:/Laragon/foto.jpg', 'file:///c/x.png', '//evil.example/x.png', 'https://x.test/a.png" onerror="x']) {
    const r = bad((g) => (g.image.src = src))
    assert.equal(r.ok, false, src)
  }
  assert.match(bad((g) => (g.image.src = 'D:/foto.jpg')).errors.join(), /file lokal/)
  assert.match(bad((g) => (g.markers[0].x = 140)).errors.join(), /markers\[0\]\.x/)
  assert.match(bad((g) => (g.actions[0].markerIds = ['nope'])).errors.join(), /penanda "nope" tidak ditemukan/)
  assert.match(bad((g) => (g.actions[0].sources[0].url = 'javascript:alert(1)')).errors.join(), /http/)
  assert.match(bad((g) => (g.version = 2)).errors.join(), /versi 2 tidak didukung/)
  assert.match(bad((g) => (g.markers.push({ ...g.markers[0] }))).errors.join(), /lebih dari sekali/)
})

test('fence round-trip survives backticks and is found only outside other code blocks', () => {
  const data = schema.validateGuide(validGuide()).data
  const fence = schema.serializeGuide(data)
  const md = `Intro\n\n${fence}\n\n\`\`\`md\n\`\`\`devnotes-guide\n{}\n\`\`\`\n\nEnd`
  const blocks = schema.findGuideBlocks(md)
  assert.equal(blocks.length, 1)
  assert.equal(md.slice(blocks[0].start, blocks[0].end), fence)
  const parsed = schema.parseGuideJson(blocks[0].json)
  assert.equal(parsed.ok, true)
  assert.equal(parsed.data.actions[0].steps[0].title, 'Tahan `Stop` ``` 5 detik')
  assert.match(schema.markdownWithoutGuideJson(md), /Cleaning Tahan Stop/)
  assert.doesNotMatch(schema.markdownWithoutGuideJson(md).split('```md')[0], /"version"/)
})

test('old notes without guide blocks are unchanged by guide helpers', () => {
  const old = '# Title\n\n```bash\nls -la\n```\n\n![x](https://a.b/c.png)\n'
  assert.deepEqual([...schema.findGuideBlocks(old)], [])
  assert.equal(schema.markdownWithoutGuideJson(old), old)
  assert.deepEqual([...pkg.splitBody(old).map((s) => s.type)], ['markdown'])
})

// ─────────────────────────────────────────────────────────────
// Package reading + validation
// ─────────────────────────────────────────────────────────────
test('sample Epson package is valid: photo, 8 markers, Cleaning highlights Stop with steps', async () => {
  const p = await pkg.readGuidePackage(SAMPLE, JSZip)
  assert.equal(p.ok, true, p.errors.join('\n'))
  assert.equal(JSON.stringify(p.stats), JSON.stringify( { guides: 1, markers: 8, actions: 5, steps: 25, images: 1 }))
  const guide = schema.parseGuideJson(schema.findGuideBlocks(p.markdown)[0].json, { allowAsset: true }).data
  assert.equal(guide.image.src, 'asset:images/panel-epson-l3250.jpeg')
  assert.deepEqual([...guide.actions.map((a) => a.label)], ['Cleaning', 'Nozzle check', 'Informasi / IP', 'Fotokopi', 'Wi-Fi'])
  const cleaning = guide.actions[0]
  assert.deepEqual([...cleaning.markerIds], ['stop'])
  assert.equal(guide.markers.find((m) => m.id === 'stop').label, 'Stop')
  assert.ok(cleaning.steps.length >= 4)
  assert.match(cleaning.steps.map((s) => s.body).join(' '), /Stop \(6\) sekitar 5 detik/)
  assert.ok(guide.image.crop && guide.image.crop.h < 20, 'photo is cropped to the panel')
  assert.notEqual(guide.id, 'guide-epson-l3250-panel', 'import gets a fresh guide id')
})

test('package errors are specific: missing manifest, bad JSON, version, missing asset, fake image, checksum', async () => {
  const m = await sampleManifest()
  const read = async (files) => pkg.readGuidePackage(await zipWith(files), JSZip)

  let r = await read({ 'panduan.html': '<script>alert(1)</script>' })
  assert.equal(r.ok, false)
  assert.match(r.errors[0], /manifest\.json tidak ditemukan.*HTML tidak diimpor/)

  r = await read({ 'manifest.json': '{ nope' })
  assert.match(r.errors[0], /bukan JSON yang valid/)

  r = await read({ 'manifest.json': JSON.stringify({ ...m, version: 9 }) })
  assert.match(r.errors[0], /versi paket 9 tidak didukung/)

  r = await read({ 'manifest.json': JSON.stringify(m) })
  assert.match(r.errors.join('\n'), /Aset hilang: "images\/panel-epson-l3250\.jpeg"/)

  r = await read({ 'manifest.json': JSON.stringify(m), 'images/panel-epson-l3250.jpeg': '<html>not an image</html>' })
  assert.match(r.errors.join('\n'), /bukan gambar yang dikenali/)

  const tampered = Buffer.from(PHOTO)
  tampered[tampered.length - 10] ^= 0xff
  r = await read({ 'manifest.json': JSON.stringify(m), 'images/panel-epson-l3250.jpeg': tampered })
  assert.match(r.errors.join('\n'), /checksum SHA-256 tidak cocok/)

  const unlisted = structuredClone(m)
  unlisted.assets = []
  r = await read({ 'manifest.json': JSON.stringify(unlisted), 'images/panel-epson-l3250.jpeg': PHOTO })
  assert.match(r.errors.join('\n'), /tidak tercantum di manifest\.assets/)

  const evil = structuredClone(m)
  evil.assets[0].path = '../../etc/passwd.jpg'
  r = await read({ 'manifest.json': JSON.stringify(evil) })
  assert.match(r.errors.join('\n'), /bukan path aset yang aman/)
})

test('HTML and scripts in a package are ignored with a warning, never imported as code', async () => {
  const m = await sampleManifest()
  m.note.body.push({ type: 'markdown', text: '<script>alert(1)</script><img src=x onerror=alert(1)>' })
  const r = await pkg.readGuidePackage(
    await zipWith({ 'manifest.json': JSON.stringify(m), 'images/panel-epson-l3250.jpeg': PHOTO, 'panduan.html': '<script>x</script>', 'app.js': 'x' }),
    JSZip,
  )
  assert.equal(r.ok, true, r.errors.join())
  assert.match(r.warnings.join('\n'), /HTML mentah tidak pernah ditampilkan atau dijalankan/)
  assert.match(r.warnings.join('\n'), /File lain diabaikan dan tidak dijalankan: panduan\.html, app\.js/)
})

// ─────────────────────────────────────────────────────────────
// Import into DevNotes storage (demo-mode source with real rules)
// ─────────────────────────────────────────────────────────────
test('import uploads the photo through DevNotes storage and links it into the guide', async () => {
  const source = await signedInSource()
  const preview = await pkg.readGuidePackage(SAMPLE, JSZip)
  const out = await pkg.importGuidePackage(preview, source)
  assert.equal(out.status, 'imported')
  const note = await source.getNote({ id: out.note.id })
  assert.equal(note.status, 'DRAFT')
  assert.equal(note.visibility, 'PRIVATE')
  assert.equal(note.note_type, 'GUIDE')
  assert.doesNotMatch(note.content_markdown, /devnotes-pending|asset:/)
  const [g] = guideBlocks(note.content_markdown)
  assert.equal(g.ok, true)
  assert.match(g.data.image.src, /^local-image:\/\/img-/)
  assert.equal(g.data.markers.length, 8)
  assert.ok(note.reading_time >= 1)
  assert.doesNotMatch(note.excerpt ?? '', /"version"/)
  assert.ok((await source.listCategories()).some((c) => c.name === 'Printer'))
})

test('repeated import does not duplicate; "import as copy" creates a second note', async () => {
  const source = await signedInSource()
  const preview = await pkg.readGuidePackage(SAMPLE, JSZip)
  const first = await pkg.importGuidePackage(preview, source)
  const again = await pkg.importGuidePackage(preview, source)
  assert.equal(again.status, 'exists')
  assert.equal(again.note.id, first.note.id)
  const count = async () => (await source.listNotes()).filter((n) => n.title.startsWith('Panduan Tombol Epson')).length
  assert.equal(await count(), 1)
  const copy = await pkg.importGuidePackage(preview, source, { asCopy: true })
  assert.equal(copy.status, 'imported')
  assert.equal(copy.note.slug, 'panduan-interaktif-epson-l3250-2')
  assert.equal(await count(), 2)
})

test('failed upload keeps the draft; retry resumes without creating another note', async () => {
  const source = await signedInSource()
  const realUpload = source.uploadImage
  let fail = true
  let attempts = 0
  source.uploadImage = async (...args) => {
    attempts++
    if (fail) throw new Error('Network error')
    return realUpload(...args)
  }
  const preview = await pkg.readGuidePackage(SAMPLE, JSZip)
  await assert.rejects(pkg.importGuidePackage(preview, source), /Draft sudah tersimpan.*Coba lagi/)
  const drafts = (await source.listNotes()).filter((n) => n.slug.startsWith('panduan-interaktif-epson'))
  assert.equal(drafts.length, 1)
  assert.match((await source.getNote({ id: drafts[0].id })).content_markdown, /devnotes-pending:\/\/images\/panel-epson-l3250\.jpeg/)

  fail = false
  const retry = await pkg.importGuidePackage(preview, source)
  assert.equal(retry.status, 'imported')
  assert.equal(retry.resumed, true)
  assert.equal(retry.note.id, drafts[0].id)
  assert.equal(attempts, 2)
  assert.doesNotMatch(retry.note.content_markdown, /devnotes-pending/)
  assert.equal((await source.listNotes()).filter((n) => n.slug.startsWith('panduan-interaktif-epson')).length, 1)
})

test('logged-out visitors cannot import, and nothing is created', async () => {
  const source = localSource()
  const before = (await source.listNotes()).length
  await assert.rejects(pkg.importGuidePackage(await pkg.readGuidePackage(SAMPLE, JSZip), source), /Masuk sebagai owner/)
  await source.signIn()
  assert.equal((await source.listNotes()).filter((n) => n.slug.startsWith('panduan-interaktif')).length, 0)
  assert.ok(before >= 0)
})

test('Private/Draft guides are hidden from visitors; Public+Published are readable but not writable', async () => {
  const source = await signedInSource()
  const { note } = await pkg.importGuidePackage(await pkg.readGuidePackage(SAMPLE, JSZip), source)
  await source.signOut()
  assert.equal(await source.getNote({ slug: note.slug }), null)
  assert.equal((await source.listNotes()).some((n) => n.id === note.id), false)

  await source.signIn()
  await source.updateNote(note.id, { visibility: 'PUBLIC' })
  await source.signOut()
  assert.equal(await source.getNote({ slug: note.slug }), null, 'public draft is still hidden')

  await source.signIn()
  await source.updateNote(note.id, { status: 'PUBLISHED' })
  await source.signOut()
  const visible = await source.getNote({ slug: note.slug })
  assert.ok(visible, 'public + published is visible')
  assert.equal(guideBlocks(visible.content_markdown)[0].ok, true)
  await assert.rejects(source.updateNote(note.id, { content_markdown: 'hacked' }), /sign in/)
  await assert.rejects(source.uploadImage(note.id, new File([PHOTO], 'x.jpg', { type: 'image/jpeg' })), /sign in/)
})

// ─────────────────────────────────────────────────────────────
// Export
// ─────────────────────────────────────────────────────────────
test('export → import round-trip keeps text, marker positions, actions, links and step order', async () => {
  const source = await signedInSource()
  const { note } = await pkg.importGuidePackage(await pkg.readGuidePackage(SAMPLE, JSZip), source)
  const full = await source.getNote({ id: note.id })
  const before = guideBlocks(full.content_markdown)[0].data

  const exported = await pkg.exportGuidePackage(full, {
    JSZip,
    category: 'Printer',
    loadImage: async (src) => {
      assert.match(src, /^local-image:\/\//)
      return new Blob([PHOTO], { type: 'image/jpeg' })
    },
  })
  assert.deepEqual([...exported.warnings], [])
  assert.equal(exported.fileName, 'panduan-interaktif-epson-l3250.devnotes-guide.zip')

  const again = await pkg.readGuidePackage(exported.blob, JSZip)
  assert.equal(again.ok, true, again.errors.join('\n'))
  const parsed = schema.parseGuideJson(schema.findGuideBlocks(again.markdown)[0].json, { allowAsset: true }).data
  const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b))
  same(parsed.markers, before.markers)
  same(parsed.actions.map((a) => [a.label, a.markerIds, a.steps.map((s) => s.title), a.sources]), before.actions.map((a) => [a.label, a.markerIds, a.steps.map((s) => s.title), a.sources]))
  same(parsed.image.crop, before.image.crop)
  assert.match(parsed.image.src, /^asset:images\/01-/)
  assert.match(again.markdown, /## 8\. Arti lampu/)

  // Into a second, empty installation.
  const other = await signedInSource()
  const moved = await pkg.importGuidePackage(again, other)
  assert.equal(moved.status, 'imported')
  assert.equal(guideBlocks(moved.note.content_markdown)[0].data.actions[0].label, 'Cleaning')
})

test('export keeps an external https image URL when it cannot be fetched, with a warning', async () => {
  const note = {
    title: 'X', slug: 'x', note_type: 'GUIDE', tags: [], cover_image: null,
    content_markdown: `Teks\n\n${schema.serializeGuide(schema.validateGuide(validGuide()).data)}\n`,
  }
  const out = await pkg.exportGuidePackage(note, { JSZip, loadImage: async () => { throw new Error('CORS') } })
  assert.equal(out.warnings.length, 1)
  assert.match(out.warnings[0], /alamat aslinya dipertahankan/)
  assert.equal(out.manifest.note.body[1].guide.image.src, 'https://example.com/p.jpg')
})
