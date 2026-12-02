import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function colIndexToLetters(index: number): string {
  let n = index + 1
  let out = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    out = String.fromCharCode(65 + rem) + out
    n = Math.floor((n - 1) / 26)
  }
  return out
}

function lettersToColIndex(letters: string): number {
  let idx = 0
  for (let i = 0; i < letters.length; i += 1) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64)
  }
  return idx - 1
}

/**
 * Generate a valid OOXML .xlsx file using fflate (no external Excel library needed).
 * Opens cleanly in Excel, LibreOffice Calc, and Google Sheets.
 */
export function buildXlsxFromRows(sheetName: string, rows: Array<Array<string | number>>): Uint8Array {
  const safeSheetName = sheetName.replace(/[\\/*?:\[\]]/g, '').slice(0, 31) || 'Sheet1'

  const rowXml = rows
    .map((cells, rIdx) => {
      const rowNum = rIdx + 1
      const cellsXml = cells
        .map((cell, cIdx) => {
          const ref = `${colIndexToLetters(cIdx)}${rowNum}`
          if (typeof cell === 'number' && Number.isFinite(cell)) {
            return `<c r="${ref}" s="${rIdx === 0 ? 1 : 0}"><v>${cell}</v></c>`
          }
          const text = String(cell ?? '')
          return `<c r="${ref}" t="inlineStr" s="${rIdx === 0 ? 1 : 0}"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`
        })
        .join('')
      return `<row r="${rowNum}">${cellsXml}</row>`
    })
    .join('')

  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`
    ),
    '_rels/.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
    ),
    'xl/workbook.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${escapeXml(safeSheetName)}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
    ),
    'xl/styles.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/></font>
  </fonts>
  <fills count="2">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
  </cellXfs>
</styleSheet>`
    ),
    'xl/worksheets/sheet1.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowXml}</sheetData>
</worksheet>`
    ),
  }

  return zipSync(files, { level: 6 })
}

function parseXml(bytes: Uint8Array): Document {
  if (typeof DOMParser === 'undefined') {
    throw new Error('DOMParser không khả dụng trong môi trường hiện tại.')
  }
  const parser = new DOMParser()
  const doc = parser.parseFromString(strFromU8(bytes), 'application/xml')
  const parserError = doc.querySelector('parsererror')
  if (parserError) {
    throw new Error('Không thể phân tích cấu trúc XML bên trong tệp Excel (.xlsx).')
  }
  return doc
}

function extractSharedStrings(doc: Document): string[] {
  const items = Array.from(doc.getElementsByTagName('si'))
  return items.map((si) => {
    const tNodes = Array.from(si.getElementsByTagName('t'))
    return tNodes.map((t) => t.textContent ?? '').join('')
  })
}

function resolveFirstWorksheetPath(entries: Record<string, Uint8Array>): string {
  const wbBytes = entries['xl/workbook.xml']
  const relsBytes = entries['xl/_rels/workbook.xml.rels']
  if (wbBytes && relsBytes) {
    const wbDoc = parseXml(wbBytes)
    const relsDoc = parseXml(relsBytes)
    const firstSheet = wbDoc.getElementsByTagName('sheet')[0]
    const rId = firstSheet?.getAttribute('r:id') || firstSheet?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')
    if (rId) {
      const rels = Array.from(relsDoc.getElementsByTagName('Relationship'))
      const match = rels.find((rel) => rel.getAttribute('Id') === rId)
      const target = match?.getAttribute('Target')
      if (target) {
        const normalized = target.replace(/^\/+/, '')
        const candidate = normalized.startsWith('xl/') ? normalized : `xl/${normalized}`
        if (entries[candidate]) return candidate
      }
    }
  }
  if (entries['xl/worksheets/sheet1.xml']) return 'xl/worksheets/sheet1.xml'
  const fallback = Object.keys(entries).find((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
  if (!fallback) throw new Error('Không tìm thấy worksheet nào trong tệp .xlsx.')
  return fallback
}

/**
 * Parse the first worksheet of an .xlsx file into a 2D array of string cell values.
 */
export function parseXlsxFirstSheet(archiveBytes: Uint8Array): string[][] {
  if (archiveBytes.byteLength > 15 * 1024 * 1024) {
    throw new Error('Tệp Excel vượt quá giới hạn 15 MiB.')
  }
  let totalSize = 0
  const entries = unzipSync(archiveBytes, {
    filter: (entry) => {
      totalSize += entry.originalSize
      if (totalSize > 50 * 1024 * 1024) {
        throw new Error('Dữ liệu giải nén Excel vượt quá giới hạn an toàn 50 MiB.')
      }
      return true
    },
  })

  const sharedStrings = entries['xl/sharedStrings.xml']
    ? extractSharedStrings(parseXml(entries['xl/sharedStrings.xml']))
    : []

  const sheetPath = resolveFirstWorksheetPath(entries)
  const sheetDoc = parseXml(entries[sheetPath])
  const rowElements = Array.from(sheetDoc.getElementsByTagName('row'))

  const parsedRows: string[][] = []
  for (const rowEl of rowElements) {
    const cells = Array.from(rowEl.getElementsByTagName('c'))
    const rowValues: string[] = []
    let fallbackCol = 0

    for (const cell of cells) {
      const ref = cell.getAttribute('r') || ''
      const colLettersMatch = ref.match(/^([A-Z]+)\d+$/i)
      const colIdx = colLettersMatch ? lettersToColIndex(colLettersMatch[1].toUpperCase()) : fallbackCol
      fallbackCol = colIdx + 1

      const type = cell.getAttribute('t') || ''
      let value = ''
      if (type === 's') {
        const idx = Number(cell.getElementsByTagName('v')[0]?.textContent ?? '')
        value = Number.isInteger(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : ''
      } else if (type === 'inlineStr') {
        const tNodes = Array.from(cell.getElementsByTagName('t'))
        value = tNodes.map((n) => n.textContent ?? '').join('')
      } else if (type === 'b') {
        value = cell.getElementsByTagName('v')[0]?.textContent === '1' ? 'TRUE' : 'FALSE'
      } else {
        value = cell.getElementsByTagName('v')[0]?.textContent ?? ''
      }

      rowValues[colIdx] = value
    }

    // Fill sparse gaps with ''
    for (let i = 0; i < rowValues.length; i += 1) {
      if (rowValues[i] === undefined) rowValues[i] = ''
    }
    if (rowValues.some((v) => v.trim() !== '')) {
      parsedRows.push(rowValues)
    }
  }

  return parsedRows
}
