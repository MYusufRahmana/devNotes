const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const { randomUUID } = require('node:crypto')

function setup(upload) {
  class Textarea {
    constructor() { this._value = 'Intro'; this.selectionStart = this.selectionEnd = 5; this.isConnected = true }
    get value() { return this._value }
    set value(v) { this._value = v }
    focus() {}
    setSelectionRange(s, e) { this.selectionStart = s; this.selectionEnd = e }
  }
  const ta = new Textarea()
  const changes = [], errors = []
  const jsx = (type, props) => ({ type, props })
  const react = {
    forwardRef: fn => fn,
    useRef: value => ({ current: value }),
    useState: value => [value, () => {}],
    useLayoutEffect: () => {},
    useImperativeHandle: (ref, build) => { ref.current = build() },
  }
  const code = ts.transpileModule(fs.readFileSync('src/components/editor/NoteEditor.tsx', 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const exports = {}
  vm.runInNewContext(code, {
    exports, Error, crypto: { randomUUID }, HTMLTextAreaElement: Textarea,
    document: { activeElement: ta },
    require: name => {
      if (name === 'react') return react
      if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx }
      if (name === 'lucide-react') return { ImagePlus: () => null }
      if (name === '@/lib/uploads') return { validateImage: file => file.type === 'image/png' ? null : 'Invalid image' }
      if (name === '@/lib/utils') return { cn: () => '', modKey: 'Ctrl' }
      if (name === './commands') return { insertBlock: (el, text) => {
        el.value = el.value.slice(0, el.selectionStart) + '\n\n' + text + '\n\n' + el.value.slice(el.selectionEnd)
        el.setSelectionRange(el.value.length, el.value.length)
      } }
      throw new Error(name)
    },
  })
  const ref = {}
  const tree = exports.NoteEditor({ value: 'Intro', onChange: v => changes.push(v), onUploadImage: upload, onDropFiles() {}, onError: e => errors.push(e) }, ref)
  const textarea = tree.props.children[0]
  textarea.props.ref.current = ta
  return { ta, ref, changes, errors, paste: textarea.props.onPaste }
}
const file = { name: 'screen.png', type: 'image/png' }
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }

test('two uploads completed together preserve both images and text typed while waiting', async () => {
  const a = deferred(), b = deferred(); let i = 0
  const h = setup(() => [a, b][i++].promise)
  const done = h.ref.current.insertImages([file, file])
  h.ta.value += 'New paragraph'
  a.resolve('https://example.com/a.png'); b.resolve('https://example.com/b.png')
  await done
  assert.match(h.changes.at(-1), /a\.png/)
  assert.match(h.changes.at(-1), /b\.png/)
  assert.match(h.changes.at(-1), /New paragraph/)
  assert.doesNotMatch(h.changes.at(-1), /Uploading/)
})
test('failed upload removes its placeholder while successful image remains', async () => {
  let i = 0
  const h = setup(() => i++ ? Promise.reject(new Error('Offline')) : Promise.resolve('https://example.com/ok.png'))
  await h.ref.current.insertImages([file, file])
  assert.match(h.changes.at(-1), /ok\.png/)
  assert.doesNotMatch(h.changes.at(-1), /Uploading/)
  assert.equal(h.errors[0], 'Offline')
})
test('clipboard items fallback accepts screenshot when files collection is empty', async () => {
  const upload = deferred(); const h = setup(() => upload.promise); let prevented = false
  h.paste({ clipboardData: { files: [], items: [{ kind: 'file', getAsFile: () => file }] }, preventDefault() { prevented = true } })
  assert.equal(prevented, true)
  assert.match(h.ta.value, /Uploading/)
  upload.resolve('https://example.com/paste.png')
  await new Promise(resolve => setImmediate(resolve))
  assert.match(h.changes.at(-1), /paste\.png/)
})
test('deleted placeholder is not resurrected when upload finishes', async () => {
  const upload = deferred(); const h = setup(() => upload.promise)
  const done = h.ref.current.insertImages([file])
  h.ta.value = 'User removed the image'
  upload.resolve('https://example.com/deleted.png'); await done
  assert.equal(h.ta.value, 'User removed the image')
  assert.equal(h.changes.length, 0)
})
