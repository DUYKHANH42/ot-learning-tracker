import type { QuizAnswerLetter, QuizDifficulty } from '../types/database'
import { buildXlsxFromRows, parseXlsxFirstSheet } from './xlsxCodec'

export const QUIZ_EXCEL_COLUMNS = [
  'question_number',
  'question',
  'option_A',
  'option_B',
  'option_C',
  'option_D',
  'correct_answer',
  'explanation',
  'topic',
  'difficulty',
] as const

export interface ImportedQuizQuestion {
  question_number: number
  question: string
  option_a: string
  option_b: string
  option_c: string
  option_d: string
  correct_answer: QuizAnswerLetter
  explanation: string
  topic: string
  difficulty: QuizDifficulty
}

export interface QuizImportValidationResult {
  valid: boolean
  sourceFormat: 'json' | 'xlsx'
  suggestedTitle: string | null
  questions: ImportedQuizQuestion[]
  errors: string[]
  warnings: string[]
}

const VALID_ANSWERS = new Set<string>(['A', 'B', 'C', 'D'])
const VALID_DIFFICULTIES = new Map<string, QuizDifficulty>([
  ['easy', 'Easy'],
  ['medium', 'Medium'],
  ['hard', 'Hard'],
])

function validateRawQuestionObjects(
  rawItems: Array<{ rowLabel: string; raw: Record<string, unknown> }>,
  sourceFormat: 'json' | 'xlsx',
  suggestedTitle: string | null,
  expectedQuestionCount = 20
): QuizImportValidationResult {
  const errors: string[] = []
  const warnings: string[] = []
  const questions: ImportedQuizQuestion[] = []
  const seenNumbers = new Set<number>()

  if (rawItems.length === 0) {
    errors.push('Không tìm thấy câu hỏi nào trong tệp.')
    return { valid: false, sourceFormat, suggestedTitle, questions: [], errors, warnings }
  }

  for (const { rowLabel, raw } of rawItems) {
    const qNumRaw = raw.question_number
    const qNum = typeof qNumRaw === 'number' ? qNumRaw : Number(String(qNumRaw ?? '').trim())
    if (!Number.isInteger(qNum) || qNum <= 0) {
      errors.push(`${rowLabel}: "question_number" phải là số nguyên dương.`)
    } else if (seenNumbers.has(qNum)) {
      errors.push(`${rowLabel}: Trùng số thứ tự câu hỏi (${qNum}).`)
    } else {
      seenNumbers.add(qNum)
    }

    const questionText = String(raw.question ?? '').trim()
    if (!questionText) {
      errors.push(`${rowLabel}: Thiếu nội dung câu hỏi ("question").`)
    } else if (/\[MẪU|SAMPLE QUESTION/i.test(questionText)) {
      errors.push(`${rowLabel}: Vẫn còn dữ liệu mẫu minh họa; vui lòng thay bằng câu hỏi thật trước khi import.`)
    }

    const optionsObj = raw.options && typeof raw.options === 'object' && !Array.isArray(raw.options)
      ? (raw.options as Record<string, unknown>)
      : null

    const optA = String(optionsObj ? optionsObj.A ?? '' : raw.option_A ?? raw.option_a ?? '').trim()
    const optB = String(optionsObj ? optionsObj.B ?? '' : raw.option_B ?? raw.option_b ?? '').trim()
    const optC = String(optionsObj ? optionsObj.C ?? '' : raw.option_C ?? raw.option_c ?? '').trim()
    const optD = String(optionsObj ? optionsObj.D ?? '' : raw.option_D ?? raw.option_d ?? '').trim()

    if (!optA || !optB || !optC || !optD) {
      const missing = [
        !optA ? 'A' : '',
        !optB ? 'B' : '',
        !optC ? 'C' : '',
        !optD ? 'D' : '',
      ].filter(Boolean)
      errors.push(`${rowLabel}: Thiếu phương án ${missing.join(', ')}.`)
    }

    const answerRaw = String(raw.correct_answer ?? '').trim().toUpperCase()
    if (!VALID_ANSWERS.has(answerRaw)) {
      errors.push(`${rowLabel}: "correct_answer" không hợp lệ ("${answerRaw}"), chỉ chấp nhận A, B, C hoặc D.`)
    }

    const explanation = String(raw.explanation ?? '').trim()
    if (!explanation) {
      errors.push(`${rowLabel}: Thiếu giải thích đáp án ("explanation").`)
    }

    const topic = String(raw.topic ?? '').trim()
    if (!topic) {
      errors.push(`${rowLabel}: Thiếu chủ đề ("topic").`)
    }

    const diffRaw = String(raw.difficulty ?? '').trim().toLowerCase()
    const difficulty = VALID_DIFFICULTIES.get(diffRaw)
    if (!difficulty) {
      errors.push(`${rowLabel}: "difficulty" không hợp lệ ("${raw.difficulty ?? ''}"), chỉ chấp nhận Easy, Medium hoặc Hard.`)
    }

    if (
      Number.isInteger(qNum) && qNum > 0 && questionText && optA && optB && optC && optD &&
      VALID_ANSWERS.has(answerRaw) && explanation && topic && difficulty
    ) {
      questions.push({
        question_number: qNum,
        question: questionText,
        option_a: optA,
        option_b: optB,
        option_c: optC,
        option_d: optD,
        correct_answer: answerRaw as QuizAnswerLetter,
        explanation,
        topic,
        difficulty,
      })
    }
  }

  questions.sort((a, b) => a.question_number - b.question_number)

  if (expectedQuestionCount > 0 && rawItems.length !== expectedQuestionCount) {
    warnings.push(
      `Số câu hỏi trong file là ${rawItems.length} câu (mục tiêu chuẩn của Quiz hiện tại là ${expectedQuestionCount} câu).`
    )
  }

  return {
    valid: errors.length === 0,
    sourceFormat,
    suggestedTitle,
    questions,
    errors,
    warnings,
  }
}

export function parseAndValidateQuizJson(
  jsonText: string,
  expectedQuestionCount = 20
): QuizImportValidationResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    return {
      valid: false,
      sourceFormat: 'json',
      suggestedTitle: null,
      questions: [],
      errors: ['Tệp JSON không đúng cú pháp.'],
      warnings: [],
    }
  }

  let suggestedTitle: string | null = null
  let list: unknown[]
  if (Array.isArray(parsed)) {
    list = parsed
  } else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).questions)) {
    const obj = parsed as Record<string, unknown>
    suggestedTitle = typeof obj.title === 'string' ? obj.title : null
    list = obj.questions as unknown[]
  } else {
    return {
      valid: false,
      sourceFormat: 'json',
      suggestedTitle: null,
      questions: [],
      errors: ['JSON phải là một mảng câu hỏi `[...]` hoặc object có trường `"questions": [...]`.'],
      warnings: [],
    }
  }

  const rawItems = list.map((item, idx) => ({
    rowLabel: `Mục #${idx + 1}`,
    raw: item && typeof item === 'object' && !Array.isArray(item) ? (item as Record<string, unknown>) : {},
  }))

  return validateRawQuestionObjects(rawItems, 'json', suggestedTitle, expectedQuestionCount)
}

export function parseAndValidateQuizXlsx(
  archiveBytes: Uint8Array,
  expectedQuestionCount = 20
): QuizImportValidationResult {
  let rows: string[][]
  try {
    rows = parseXlsxFirstSheet(archiveBytes)
  } catch (err) {
    return {
      valid: false,
      sourceFormat: 'xlsx',
      suggestedTitle: null,
      questions: [],
      errors: [err instanceof Error ? err.message : 'Không thể đọc tệp Excel (.xlsx).'],
      warnings: [],
    }
  }

  if (rows.length < 2) {
    return {
      valid: false,
      sourceFormat: 'xlsx',
      suggestedTitle: null,
      questions: [],
      errors: ['Tệp Excel phải có dòng tiêu đề và ít nhất 1 dòng câu hỏi.'],
      warnings: [],
    }
  }

  const headers = rows[0].map((h) => h.trim())
  const headerIndex = new Map<string, number>()
  headers.forEach((h, idx) => {
    if (h) headerIndex.set(h, idx)
  })

  const missingColumns = QUIZ_EXCEL_COLUMNS.filter((col) => !headerIndex.has(col))
  if (missingColumns.length > 0) {
    return {
      valid: false,
      sourceFormat: 'xlsx',
      suggestedTitle: null,
      questions: [],
      errors: [`Thiếu cột bắt buộc trong dòng 1 Excel: ${missingColumns.join(', ')}`],
      warnings: [],
    }
  }

  const rawItems: Array<{ rowLabel: string; raw: Record<string, unknown> }> = []
  for (let r = 1; r < rows.length; r += 1) {
    const cells = rows[r]
    if (!cells.some((c) => c.trim() !== '')) continue
    const obj: Record<string, unknown> = {}
    for (const col of QUIZ_EXCEL_COLUMNS) {
      const idx = headerIndex.get(col)!
      obj[col] = cells[idx] ?? ''
    }
    rawItems.push({ rowLabel: `Dòng ${r + 1}`, raw: obj })
  }

  return validateRawQuestionObjects(rawItems, 'xlsx', null, expectedQuestionCount)
}

export function createSampleQuizExcelBlob(): Blob {
  const rows: Array<Array<string | number>> = [
    [...QUIZ_EXCEL_COLUMNS],
    [
      1,
      '[MẪU - XÓA DÒNG NÀY KHI NHẬP CÂU HỎI THẬT] Mục tiêu ưu tiên hàng đầu trong hệ thống OT công nghiệp theo CIA/AIC là gì?',
      'Confidentiality (Bảo mật dữ liệu trước tiên)',
      'Availability & Safety (Tính sẵn sàng và An toàn vận hành)',
      'Tốc độ vá lỗi tự động hàng đêm',
      'Cho phép mọi thiết bị tự động khởi động lại khi quá tải',
      'B',
      '[MẪU] Trong OT (ICS/SCADA), Availability và Safety được ưu tiên hàng đầu vì gián đoạn quy trình có thể gây mất an toàn vật lý.',
      'OT Fundamentals',
      'Medium',
    ],
    [
      2,
      '[MẪU - XÓA DÒNG NÀY] Chế độ mạng VM nào phù hợp nhất khi phân tích file log/PCAP mẫu ngoại tuyến?',
      'Bridged',
      'NAT với port forwarding',
      'Not Attached (Ngắt kết nối mạng ảo)',
      'Public Wireless Passthrough',
      'C',
      '[MẪU] Not Attached loại bỏ đường truyền mạng ảo của Guest khỏi mạng vật lý và Internet trong bài lab ngoại tuyến.',
      'Virtualization & Safe Lab Setup',
      'Easy',
    ],
  ]

  const bytes = buildXlsxFromRows('Quiz_Template', rows)
  return new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}

export function createSampleQuizJsonText(): string {
  return JSON.stringify(
    {
      title: 'Quiz 01 — Introduction to OT Cybersecurity (Mẫu cấu trúc)',
      topic: 'OT Fundamentals',
      questions: [
        {
          question_number: 1,
          question: '[MẪU - THAY BẰNG CÂU HỎI THẬT] Nội dung câu hỏi tình huống OT...',
          options: {
            A: 'Phương án A',
            B: 'Phương án B',
            C: 'Phương án C',
            D: 'Phương án D',
          },
          correct_answer: 'B',
          explanation: 'Giải thích vì sao B là đáp án đúng và các phương án khác chưa phù hợp.',
          topic: 'OT Fundamentals',
          difficulty: 'Medium',
        },
      ],
    },
    null,
    2
  )
}
