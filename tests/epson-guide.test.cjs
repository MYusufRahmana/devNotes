const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

function load(file, dependencies = {}) {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(code, {
    exports, File, fetch, Error,
    require: name => {
      if (name in dependencies) return dependencies[name]
      throw new Error(`Unexpected dependency: ${name}`)
    },
  })
  return exports
}
const markdown = load('src/lib/markdown.ts')
const { insertEpsonGuide } = load('src/features/notes/epsonGuide.ts', { '@/lib/markdown': markdown })
const text = fs.readFileSync('public/guides/epson-l3250/panduan-epson-l3250.md', 'utf8')
const photo = fs.readFileSync('public/guides/epson-l3250/panel-epson-l3250.jpeg')

function setup() {
  let note = null
  const calls = { create: 0, upload: 0, update: 0, fetch: 0 }
  const source = {
    getUser: async () => ({ id: 'owner' }),
    getNote: async () => note,
    createNote: async input => { calls.create++; note = { ...input, id: 'note-1' }; return note },
    uploadImage: async (id, file) => {
      calls.upload++
      assert.equal(id, 'note-1')
      assert.equal(file.type, 'image/jpeg')
      assert.equal(file.size, photo.length)
      return 'https://storage.example/panel.jpeg'
    },
    updateNote: async (id, patch) => { calls.update++; note = { ...note, ...patch }; return note },
  }
  const fetchAsset = async url => {
    calls.fetch++
    return url.endsWith('.md') ? new Response(text) : new Response(photo, { headers: { 'Content-Type': 'image/jpeg' } })
  }
  return { source, calls, fetchAsset, current: () => note, edit: content => { note.content_markdown = content } }
}

test('imports the complete guide as a private draft with an uploaded inline photo', async () => {
  const h = setup()
  const note = await insertEpsonGuide(h.source, '/guides/epson-l3250/', h.fetchAsset)
  assert.equal(note.note_type, 'GUIDE')
  assert.equal(note.status, 'DRAFT')
  assert.equal(note.visibility, 'PRIVATE')
  assert.equal(h.calls.create, 1)
  assert.equal(h.calls.upload, 1)
  assert.match(note.content_markdown, /!\[.*\]\(https:\/\/storage.example\/panel.jpeg/)
  assert.doesNotMatch(note.content_markdown, /devnotes-pending:|> Untuk DevNotes:/)
  assert.match(note.content_markdown, /## 9\./)
})

test('opening an existing guide does not create duplicates, reupload, or overwrite edits', async () => {
  const h = setup()
  await insertEpsonGuide(h.source, '/', h.fetchAsset)
  h.edit('My edited guide with https://storage.example/panel.jpeg')
  const note = await insertEpsonGuide(h.source, '/', h.fetchAsset)
  assert.equal(h.calls.create, 1)
  assert.equal(h.calls.upload, 1)
  assert.equal(note.content_markdown, 'My edited guide with https://storage.example/panel.jpeg')
})

test('failed upload keeps the draft and retry resumes without creating another note', async () => {
  const h = setup()
  const upload = h.source.uploadImage
  h.source.uploadImage = async () => { throw new Error('Offline') }
  await assert.rejects(insertEpsonGuide(h.source, '/', h.fetchAsset), /Draft panduan sudah tersimpan/)
  assert.equal(h.calls.create, 1)
  assert.match(h.current().content_markdown, /devnotes-pending:/)
  h.source.uploadImage = upload
  const note = await insertEpsonGuide(h.source, '/', h.fetchAsset)
  assert.equal(h.calls.create, 1)
  assert.match(note.content_markdown, /https:\/\/storage.example\/panel.jpeg/)
})

test('a missing photo or logged-out user does not create a partial note', async () => {
  const h = setup()
  await assert.rejects(insertEpsonGuide(h.source, '/', async () => new Response('', { status: 404 })), /Foto panduan belum tersedia/)
  assert.equal(h.calls.create, 0)
  h.source.getUser = async () => null
  await assert.rejects(insertEpsonGuide(h.source, '/', h.fetchAsset), /Masuk sebagai owner/)
  assert.equal(h.calls.fetch, 0)
})

test('preserves edits made while the photo is uploading', async () => {
  const h = setup()
  const upload = h.source.uploadImage
  h.source.uploadImage = async (...args) => {
    h.edit(h.current().content_markdown + '\nMy extra instructions')
    return upload(...args)
  }
  const note = await insertEpsonGuide(h.source, '/', h.fetchAsset)
  assert.match(note.content_markdown, /My extra instructions/)
  assert.doesNotMatch(note.content_markdown, /devnotes-pending:/)
})
