// Minimal loader: transpiles the app's TypeScript modules for Node tests,
// resolving "@/..." and relative imports. Real npm packages come from node_modules.
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

const root = path.join(__dirname, '..', '..')

function resolveFile(spec, fromDir) {
  const base = spec.startsWith('@/') ? path.join(root, 'src', spec.slice(2)) : path.resolve(fromDir, spec)
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate
  }
  throw new Error(`Cannot resolve ${spec} from ${fromDir}`)
}

/**
 * @param {string} file path relative to the project root
 * @param {{ stubs?: Record<string, unknown>, globals?: Record<string, unknown> }} options
 */
function loadTs(file, options = {}) {
  const cache = new Map()
  const stubs = options.stubs ?? {}
  const globals = {
    console, URL, Blob, File, Response, TextDecoder, TextEncoder, crypto: globalThis.crypto,
    setTimeout, clearTimeout, structuredClone, Promise, Error, Date, Math, JSON, Uint8Array, ArrayBuffer,
    ...(options.globals ?? {}),
  }

  function load(abs) {
    if (cache.has(abs)) return cache.get(abs).exports
    const module = { exports: {} }
    cache.set(abs, module)
    const out = ts.transpileModule(fs.readFileSync(abs, 'utf8').replace(/import\.meta\.env/g, '({})'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
      fileName: abs,
    }).outputText
    const req = (spec) => {
      if (spec in stubs) return stubs[spec]
      if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolveFile(spec, path.dirname(abs)))
      return require(spec)
    }
    vm.runInNewContext(out, { ...globals, module, exports: module.exports, require: req, globalThis: globals }, { filename: abs })
    return module.exports
  }
  return load(path.join(root, file))
}

module.exports = { loadTs, root }
