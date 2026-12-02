import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

let tempDirectory
let markdownModule
let quizImportModule
let xlsxCodecModule
let libraryServiceModule

// Minimal XML DOMParser shim for Node tests (browser provides native DOMParser)
function installNodeXmlDomParser() {
  if (typeof globalThis.DOMParser !== 'undefined') return
  const decodeXml = (s) =>
    s
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&')

  const makeNode = (tag, attrs, innerXml) => {
    const attrMap = new Map()
    for (const m of attrs.matchAll(/([\w:-]+)="([^"]*)"/g)) {
      attrMap.set(m[1], decodeXml(m[2]))
    }
    return {
      tagName: tag,
      getAttribute: (name) => attrMap.get(name) ?? null,
      getAttributeNS: (_ns, local) => attrMap.get(`r:${local}`) ?? attrMap.get(local) ?? null,
      textContent: decodeXml(innerXml.replace(/<[^>]+>/g, '')),
      getElementsByTagName: (search) => {
        const results = []
        const re = new RegExp(`<${search}(?:\\s([^>]*?))?(?:/>|>([\\s\\S]*?)</${search}>)`, 'g')
        for (const m of innerXml.matchAll(re)) {
          results.push(makeNode(search, m[1] || '', m[2] || ''))
        }
        return results
      },
    }
  }

  globalThis.DOMParser = class {
    parseFromString(xmlText) {
      const root = makeNode('document', '', xmlText)
      return {
        querySelector: () => null,
        getElementsByTagName: (name) => root.getElementsByTagName(name),
      }
    }
  }
}

const mockSupabasePlugin = {
  name: 'mock-supabase-for-unit-tests',
  setup(buildApi) {
    buildApi.onResolve({ filter: /supabase$/ }, () => ({ path: 'supabase-mock', namespace: 'unit-test' }))
    buildApi.onLoad({ filter: /.*/, namespace: 'unit-test' }, () => ({
      loader: 'js',
      contents: `export const isSupabaseConfigured = false; export const supabase = {};`,
    }))
  },
}

async function bundleTs(entry, outName) {
  const outfile = path.join(tempDirectory, outName)
  const result = await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node24',
    write: false,
    plugins: [mockSupabasePlugin],
    logLevel: 'silent',
  })
  await writeFile(outfile, result.outputFiles[0].contents)
  return import(pathToFileURL(outfile).href)
}

before(async () => {
  installNodeXmlDomParser()
  tempDirectory = await mkdtemp(path.join(tmpdir(), 'ot-stage6-tests-'))
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  markdownModule = await bundleTs(path.join(root, 'src/lib/markdownRenderer.ts'), 'markdownRenderer.mjs')
  quizImportModule = await bundleTs(path.join(root, 'src/lib/quizImport.ts'), 'quizImport.mjs')
  xlsxCodecModule = await bundleTs(path.join(root, 'src/lib/xlsxCodec.ts'), 'xlsxCodec.mjs')
  libraryServiceModule = await bundleTs(path.join(root, 'src/services/learningLibrary.ts'), 'learningLibrary.mjs')
})

after(async () => {
  if (tempDirectory) await rm(tempDirectory, { recursive: true, force: true })
})

test('parseRichMarkdown parses headings, TOC, code blocks, tables, and sanitizes unsafe URLs', () => {
  const md = [
    '# Introduction',
    '',
    '## Architecture Diagram',
    '```diagram',
    'Host -> Hypervisor -> Guest',
    '```',
    '',
    '| Zone | Subnet |',
    '|---|---|',
    '| Control | 10.20.0.0/26 |',
    '',
    '![Unsafe](javascript:alert(1))',
    '![Safe](https://example.com/diagram.png)',
  ].join('\n')

  const parsed = markdownModule.parseRichMarkdown(md)
  assert.equal(parsed.toc.length, 2)
  assert.equal(parsed.toc[0].text, 'Introduction')
  assert.ok(parsed.blocks.some((b) => b.type === 'code' && b.language === 'diagram'))
  assert.ok(parsed.blocks.some((b) => b.type === 'table' && b.headers[0] === 'Zone' && b.rows[0][1] === '10.20.0.0/26'))
  const images = parsed.blocks.filter((b) => b.type === 'image')
  assert.equal(images.length, 1)
  assert.equal(images[0].url, 'https://example.com/diagram.png')
})

test('exportDocumentAsStandaloneHtml escapes script injection and embeds CSP', () => {
  const html = markdownModule.exportDocumentAsStandaloneHtml({
    title: 'Test <script>alert(1)</script>',
    topic: 'OT Security',
    version: '2.0',
    isLegacy: true,
    markdown: '## Section\nHello <script>evil()</script> `code`',
  })

  assert.ok(html.includes('Content-Security-Policy'))
  assert.ok(html.includes('Legacy Learning Material'))
  assert.ok(!html.includes('<script>alert(1)</script>'))
  assert.ok(!html.includes('<script>evil()</script>'))
  assert.ok(html.includes('&lt;script&gt;evil()&lt;/script&gt;'))
})

test('verifyLosslessMarkdownConversion prevents partial or truncated legacy conversions', () => {
  const original = '## Objectives:\n- Understand VM isolation\n- Keep original text'
  assert.equal(libraryServiceModule.verifyLosslessMarkdownConversion(original, `# Title\n\n${original}\n\n## End`), true)
  assert.equal(libraryServiceModule.verifyLosslessMarkdownConversion(original, '## Objectives:\n- Understand VM isolation'), false)
})

test('parseAndValidateQuizJson validates 20-question structure and catches row errors', () => {
  const valid20 = Array.from({ length: 20 }, (_, i) => ({
    question_number: i + 1,
    question: `Real scenario question #${i + 1}`,
    options: { A: 'Opt A', B: 'Opt B', C: 'Opt C', D: 'Opt D' },
    correct_answer: 'B',
    explanation: `Explanation for question ${i + 1}`,
    topic: 'OT Fundamentals',
    difficulty: 'Medium',
  }))

  const ok = quizImportModule.parseAndValidateQuizJson(JSON.stringify({ title: 'Quiz 01', questions: valid20 }), 20)
  assert.equal(ok.valid, true)
  assert.equal(ok.questions.length, 20)
  assert.equal(ok.warnings.length, 0)

  const invalid = [
    {
      question_number: 1,
      question: 'Valid prompt',
      options: { A: '1', B: '', C: '3', D: '4' },
      correct_answer: 'Z',
      explanation: '',
      topic: 'OT',
      difficulty: 'Extreme',
    },
    {
      question_number: 1,
      question: 'Duplicate number',
      options: { A: '1', B: '2', C: '3', D: '4' },
      correct_answer: 'A',
      explanation: 'ok',
      topic: 'OT',
      difficulty: 'Easy',
    },
  ]
  const bad = quizImportModule.parseAndValidateQuizJson(JSON.stringify(invalid), 20)
  assert.equal(bad.valid, false)
  assert.ok(bad.errors.some((e) => e.includes('Thiếu phương án B')))
  assert.ok(bad.errors.some((e) => e.includes('"correct_answer" không hợp lệ')))
  assert.ok(bad.errors.some((e) => e.includes('Thiếu giải thích')))
  assert.ok(bad.errors.some((e) => e.includes('"difficulty" không hợp lệ')))
  assert.ok(bad.errors.some((e) => e.includes('Trùng số thứ tự')))
})

test('XLSX template generation and validation round-trip', async () => {
  const sampleBlob = quizImportModule.createSampleQuizExcelBlob()
  const sampleBytes = new Uint8Array(await sampleBlob.arrayBuffer())
  const sampleCheck = quizImportModule.parseAndValidateQuizXlsx(sampleBytes, 20)
  assert.equal(sampleCheck.valid, false)
  assert.ok(sampleCheck.errors.some((e) => e.includes('dữ liệu mẫu minh họa')))

  const validRows = [
    [...quizImportModule.QUIZ_EXCEL_COLUMNS],
    ...Array.from({ length: 20 }, (_, i) => [
      i + 1,
      `Scenario question ${i + 1}`,
      'Choice A',
      'Choice B',
      'Choice C',
      'Choice D',
      'C',
      `Detailed explanation ${i + 1}`,
      'Virtualization & Safe Lab Setup',
      'Easy',
    ]),
  ]
  const xlsxBytes = xlsxCodecModule.buildXlsxFromRows('Quiz_02', validRows)
  const res = quizImportModule.parseAndValidateQuizXlsx(xlsxBytes, 20)
  assert.equal(res.valid, true)
  assert.equal(res.questions.length, 20)
  assert.equal(res.warnings.length, 0)
  assert.equal(res.questions[0].correct_answer, 'C')
})
