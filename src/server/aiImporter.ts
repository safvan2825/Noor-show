import { GoogleGenAI } from '@google/genai';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from 'docx';
import type { QuestionType } from '../types/quiz.ts';

const ai = new GoogleGenAI({
  apiKey: process.env['GEMINI_API_KEY'],
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export interface ParsedImportedQuestion {
  orderIndex: number;
  questionType: QuestionType;
  questionText: string;
  contentJson: Record<string, unknown>;
  correctAnswerJson: unknown;
  timeLimitSec: number;
  originalMarks: number;
  explanation: string;
  mediaReference?: string;
  confidence: 'high' | 'medium' | 'low';
  warnings: string[];
}

export const TEMPLATE_HEADERS = [
  'Question Number',
  'Question Type',
  'Question',
  'Options / Content',
  'Correct Answer',
  'Time Limit (sec)',
  'Marks',
] as const;

export const TEMPLATE_SAMPLE_ROWS: string[][] = [
  [
    '1',
    'MCQ',
    'Which historic center of learning in Baghdad became known as the House of Wisdom?',
    'A) Bayt al-Hikma | B) Al-Qarawiyyin | C) Al-Azhar | D) Nizamiyya',
    'A',
    '30',
    '10',
  ],
  [
    '2',
    'True/False',
    'Al-Khwarizmi is widely recognised as the pioneer of algebra.',
    'True | False',
    'True',
    '20',
    '5',
  ],
  [
    '3',
    'One-word Answer',
    'Name the astronomical instrument perfected by classical scholars for navigation and star measurement.',
    'Single word response',
    'Astrolabe',
    '25',
    '10',
  ],
  [
    '4',
    'Fill in the Blanks',
    'The scholar Ibn al-Haytham wrote the foundational Book of ___.',
    'Fill in the blank',
    'Optics',
    '25',
    '10',
  ],
  [
    '5',
    'Multiple-select',
    'Select all cities that served as major centers of medieval scholarship.',
    'A) Baghdad | B) Cordoba | C) Reykjavik | D) Cairo',
    'A, B, D',
    '35',
    '15',
  ],
  [
    '6',
    'Match the Following',
    'Match each scholar with their primary field of contribution.',
    'Ibn Sina -> Medicine | Al-Jazari -> Mechanical Engineering | Ibn Battuta -> Geography',
    'Ibn Sina: Medicine, Al-Jazari: Mechanical Engineering, Ibn Battuta: Geography',
    '45',
    '15',
  ],
  [
    '7',
    'Arrange in Order',
    'Arrange these eras from earliest to most recent.',
    '1) Classical Antiquity | 2) Golden Age of Learning | 3) Renaissance | 4) Modern Era',
    '1, 2, 3, 4',
    '40',
    '15',
  ],
  [
    '8',
    'Odd One Out',
    'Identify the item that is not a traditional astronomical or mathematical instrument.',
    'A) Astrolabe | B) Quadrant | C) Sundial | D) Compassionate',
    'D',
    '25',
    '10',
  ],
];

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function htmlCellToText(cellHtml: string): string {
  const withBreaks = cellHtml
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  return decodeHtmlEntities(withBreaks)
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

function extractHtmlTables(html: string): string[][][] {
  const tables: string[][][] = [];
  const tableRegex = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
  let tableMatch: RegExpExecArray | null;
  while ((tableMatch = tableRegex.exec(html)) !== null) {
    const rows: string[][] = [];
    const rowRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    let rowMatch: RegExpExecArray | null;
    while ((rowMatch = rowRegex.exec(tableMatch[1])) !== null) {
      const cells: string[] = [];
      const cellRegex = /<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/gi;
      let cellMatch: RegExpExecArray | null;
      while ((cellMatch = cellRegex.exec(rowMatch[1])) !== null) {
        cells.push(htmlCellToText(cellMatch[1]));
      }
      if (cells.length > 0 && cells.some((c) => c.trim().length > 0)) {
        rows.push(cells);
      }
    }
    if (rows.length > 0) {
      tables.push(rows);
    }
  }
  return tables;
}

function normalizeQuestionType(raw: string): QuestionType | null {
  const s = raw.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  if (!s) return null;
  if (s === 'mcq' || s.includes('multiple choice') || s.includes('single choice')) return 'mcq';
  if (s.includes('true') && s.includes('false')) return 'true_false';
  if (s === 'tf' || s === 't/f' || s === 'boolean') return 'true_false';
  if (s.includes('match')) return 'match';
  if (s.includes('order') || s.includes('arrange') || s.includes('sequence')) return 'order';
  if (s.includes('fill') || s.includes('blank')) return 'fill_blank';
  if (s.includes('one word') || s.includes('short answer')) return 'one_word';
  if (s.includes('multi') && s.includes('select')) return 'multi_select';
  if (s.includes('checkbox')) return 'multi_select';
  if (s.includes('image') || s.includes('picture') || s.includes('photo')) return 'image_based';
  if (s.includes('audio') || s.includes('sound') || s.includes('clip')) return 'audio_based';
  if (s.includes('odd one') || s.includes('odd out')) return 'odd_one_out';
  return null;
}

function splitContentSegments(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.includes('|')) {
    return trimmed
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (trimmed.includes('\n')) {
    return trimmed
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (trimmed.includes(';')) {
    return trimmed
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [trimmed];
}

function parseOptionsList(raw: string): Array<{ id: string; text: string }> {
  const segments = splitContentSegments(raw);
  const options: Array<{ id: string; text: string }> = [];
  segments.forEach((seg, idx) => {
    const match = seg.match(/^([A-Za-z])[\).\]:\-]\s*(.+)$/);
    if (match) {
      options.push({
        id: match[1].toUpperCase(),
        text: match[2].trim(),
      });
    } else {
      options.push({
        id: String.fromCharCode(65 + idx),
        text: seg.trim(),
      });
    }
  });
  return options;
}

function resolveOptionId(
  token: string,
  options: Array<{ id: string; text: string }>,
): string | null {
  const cleaned = token.trim();
  if (!cleaned) return null;
  const letterPrefix = cleaned.match(/^([A-Za-z])(?:[\).\]:\-\s]|$)/);
  if (letterPrefix) {
    const byLetter = options.find((o) => o.id.toUpperCase() === letterPrefix[1].toUpperCase());
    if (byLetter) return byLetter.id;
  }
  const exactId = options.find((o) => o.id.toLowerCase() === cleaned.toLowerCase());
  if (exactId) return exactId.id;
  const exactText = options.find((o) => o.text.toLowerCase() === cleaned.toLowerCase());
  if (exactText) return exactText.id;
  const partialText = options.find(
    (o) =>
      cleaned.toLowerCase().includes(o.text.toLowerCase()) ||
      o.text.toLowerCase().includes(cleaned.toLowerCase()),
  );
  if (partialText) return partialText.id;
  return null;
}

interface ColumnIndexMap {
  numberIdx: number;
  typeIdx: number;
  questionIdx: number;
  optionsIdx: number;
  answerIdx: number;
  timeIdx: number;
  marksIdx: number;
  explanationIdx: number;
}

function detectHeaderRow(rows: string[][]): { headerRowIdx: number; cols: ColumnIndexMap } | null {
  const maxScan = Math.min(rows.length, 10);
  for (let r = 0; r < maxScan; r++) {
    const row = rows[r].map((c) => c.trim().toLowerCase());
    let numberIdx = -1;
    let typeIdx = -1;
    let questionIdx = -1;
    let optionsIdx = -1;
    let answerIdx = -1;
    let timeIdx = -1;
    let marksIdx = -1;
    let explanationIdx = -1;

    row.forEach((cell, idx) => {
      if (!cell) return;
      if (
        numberIdx === -1 &&
        (cell === '#' || cell === 'no' || cell === 'no.' || cell.includes('question number') || cell === 'q.no' || cell === 'sl')
      ) {
        numberIdx = idx;
      } else if (typeIdx === -1 && (cell.includes('question type') || cell === 'type' || cell === 'format')) {
        typeIdx = idx;
      } else if (
        questionIdx === -1 &&
        (cell === 'question' || cell === 'question text' || cell === 'prompt' || (cell.includes('question') && !cell.includes('number') && !cell.includes('type')))
      ) {
        questionIdx = idx;
      } else if (
        optionsIdx === -1 &&
        (cell.includes('option') || cell.includes('content') || cell.includes('choices') || cell.includes('pairs') || cell.includes('items'))
      ) {
        optionsIdx = idx;
      } else if (answerIdx === -1 && (cell.includes('correct') || cell.includes('answer') || cell === 'key')) {
        answerIdx = idx;
      } else if (timeIdx === -1 && (cell.includes('time') || cell.includes('duration') || cell.includes('sec'))) {
        timeIdx = idx;
      } else if (marksIdx === -1 && (cell.includes('mark') || cell.includes('point') || cell.includes('score'))) {
        marksIdx = idx;
      } else if (explanationIdx === -1 && (cell.includes('explanation') || cell.includes('note'))) {
        explanationIdx = idx;
      }
    });

    const signalCount = [typeIdx, questionIdx, optionsIdx, answerIdx].filter((i) => i !== -1).length;
    if (questionIdx !== -1 && signalCount >= 2) {
      return {
        headerRowIdx: r,
        cols: {
          numberIdx,
          typeIdx,
          questionIdx,
          optionsIdx,
          answerIdx,
          timeIdx,
          marksIdx,
          explanationIdx,
        },
      };
    }
  }
  return null;
}

function parseStructuredRows(rows: string[][]): ParsedImportedQuestion[] {
  const detected = detectHeaderRow(rows);
  if (!detected) return [];
  const { headerRowIdx, cols } = detected;
  const parsed: ParsedImportedQuestion[] = [];

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    const getCell = (idx: number) => (idx >= 0 && idx < row.length ? String(row[idx] ?? '').trim() : '');

    const rawNum = getCell(cols.numberIdx);
    const rawType = getCell(cols.typeIdx);
    const questionText = getCell(cols.questionIdx);
    const rawOptions = getCell(cols.optionsIdx);
    const rawAnswer = getCell(cols.answerIdx);
    const rawTime = getCell(cols.timeIdx);
    const rawMarks = getCell(cols.marksIdx);
    const explanation = getCell(cols.explanationIdx);

    // Skip blank or instruction rows
    if (!questionText && !rawOptions && !rawAnswer) continue;
    if (!questionText) continue;

    const warnings: string[] = [];
    let confidence: 'high' | 'medium' | 'low' = 'high';

    let qType = normalizeQuestionType(rawType);
    if (!qType) {
      if (rawOptions.toLowerCase().includes('->') || rawOptions.toLowerCase().includes('=>')) {
        qType = 'match';
      } else if (
        rawOptions.toLowerCase() === 'true | false' ||
        rawAnswer.toLowerCase() === 'true' ||
        rawAnswer.toLowerCase() === 'false'
      ) {
        qType = 'true_false';
      } else if (questionText.includes('___')) {
        qType = 'fill_blank';
      } else if (splitContentSegments(rawOptions).length >= 2) {
        qType = 'mcq';
      } else {
        qType = 'one_word';
      }
      if (rawType) {
        warnings.push(`Unrecognised type "${rawType}"; interpreted as ${qType}.`);
      } else {
        warnings.push(`Question type missing; interpreted as ${qType}.`);
      }
      confidence = 'medium';
    }

    const contentJson: Record<string, unknown> = {};
    let correctAnswerJson: unknown = rawAnswer;

    if (qType === 'true_false') {
      contentJson.options = [
        { id: 'true', text: 'True' },
        { id: 'false', text: 'False' },
      ];
      const lower = rawAnswer.toLowerCase();
      if (!lower) {
        correctAnswerJson = 'true';
        warnings.push('Correct answer missing; defaulted to True.');
        confidence = 'low';
      } else if (lower === 'false' || lower === 'f' || lower === 'no' || lower === '0' || lower.includes('false')) {
        correctAnswerJson = 'false';
      } else {
        correctAnswerJson = 'true';
      }
    } else if (qType === 'mcq' || qType === 'odd_one_out') {
      const options = parseOptionsList(rawOptions);
      contentJson.options = options;
      if (options.length < 2) {
        warnings.push('Fewer than 2 options found; verify options before saving.');
        confidence = 'low';
      }
      const resolved = resolveOptionId(rawAnswer, options);
      if (resolved) {
        correctAnswerJson = resolved;
      } else {
        correctAnswerJson = options[0]?.id || 'A';
        warnings.push(
          rawAnswer
            ? `Could not match answer "${rawAnswer}" to options; please verify.`
            : 'Correct answer missing; defaulted to first option.',
        );
        confidence = 'medium';
      }
    } else if (qType === 'multi_select') {
      const options = parseOptionsList(rawOptions);
      contentJson.options = options;
      if (options.length < 2) {
        warnings.push('Fewer than 2 options found; verify options before saving.');
        confidence = 'low';
      }
      const tokens = rawAnswer
        .split(/[,|;\n]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const matchedIds: string[] = [];
      for (const tok of tokens) {
        const id = resolveOptionId(tok, options);
        if (id && !matchedIds.includes(id)) {
          matchedIds.push(id);
        }
      }
      if (matchedIds.length === 0) {
        warnings.push('No matching answer options resolved for multi-select; please verify.');
        confidence = 'low';
      }
      correctAnswerJson = matchedIds;
    } else if (qType === 'match') {
      const segments = splitContentSegments(rawOptions);
      const pairs = segments
        .map((seg, idx) => {
          const arrowParts = seg.split(/\s*(?:->|=>|→)\s*/);
          let left = '';
          let right = '';
          if (arrowParts.length >= 2) {
            left = arrowParts[0].trim();
            right = arrowParts.slice(1).join(' -> ').trim();
          } else {
            const colonParts = seg.split(/\s*[:=]\s*/);
            if (colonParts.length >= 2) {
              left = colonParts[0].trim();
              right = colonParts.slice(1).join(': ').trim();
            } else {
              const dashParts = seg.split(/\s+-\s+/);
              left = dashParts[0]?.trim() || seg.trim();
              right = dashParts.slice(1).join(' - ').trim();
            }
          }
          return {
            id: `p${idx + 1}`,
            left,
            right,
          };
        })
        .filter((p) => p.left);

      contentJson.pairs = pairs;
      const ansMap: Record<string, string> = {};
      for (const p of pairs) {
        ansMap[p.id] = p.right;
      }

      if (rawAnswer) {
        const ansSegs = rawAnswer
          .split(/[,|\n;]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        for (const seg of ansSegs) {
          const m = seg.split(/\s*(?:->|=>|→|:|=)\s*/);
          if (m.length >= 2) {
            const leftKey = m[0].trim().toLowerCase();
            const rightVal = m.slice(1).join(': ').trim();
            const foundPair = pairs.find(
              (p) => p.left.toLowerCase() === leftKey || p.id.toLowerCase() === leftKey,
            );
            if (foundPair && rightVal) {
              ansMap[foundPair.id] = rightVal;
              if (!foundPair.right) foundPair.right = rightVal;
            }
          }
        }
      }

      if (pairs.length < 2 || pairs.some((p) => !p.right)) {
        warnings.push('Verify matching pairs format ("Left -> Right | Left2 -> Right2").');
        confidence = 'medium';
      }
      correctAnswerJson = ansMap;
    } else if (qType === 'order') {
      const segments = splitContentSegments(rawOptions);
      const items = segments.map((seg, idx) => ({
        id: `i${idx + 1}`,
        text: seg.replace(/^(?:\d+[\).\]:\-]\s*|i\d+[\).\]:\-]\s*)/i, '').trim(),
      }));
      contentJson.items = items;

      const tokens = rawAnswer
        .split(/(?:->|=>|→|[,|\n;])+/)
        .map((t) => t.trim())
        .filter(Boolean);

      const orderedIds: string[] = [];
      for (const tok of tokens) {
        const cleanTok = tok.replace(/^(?:step|pos|#)?\s*/i, '').trim();
        const num = Number(cleanTok);
        if (Number.isInteger(num) && num >= 1 && num <= items.length) {
          const id = items[num - 1].id;
          if (!orderedIds.includes(id)) orderedIds.push(id);
          continue;
        }
        const byId = items.find((it) => it.id.toLowerCase() === cleanTok.toLowerCase());
        if (byId && !orderedIds.includes(byId.id)) {
          orderedIds.push(byId.id);
          continue;
        }
        const byText = items.find((it) => it.text.toLowerCase() === cleanTok.toLowerCase());
        if (byText && !orderedIds.includes(byText.id)) {
          orderedIds.push(byText.id);
        }
      }

      if (orderedIds.length === items.length && items.length > 0) {
        correctAnswerJson = orderedIds;
      } else {
        correctAnswerJson = items.map((it) => it.id);
        if (items.length < 2) {
          warnings.push('Fewer than 2 items found for ordering; verify items.');
          confidence = 'low';
        } else {
          warnings.push('Sequence answer defaulted to listed item order; please verify.');
          confidence = 'medium';
        }
      }
    } else if (qType === 'image_based' || qType === 'audio_based') {
      const ignoreHint = /^(?:single word|one[- ]word|short answer|attach media)/i.test(rawOptions);
      const options = !ignoreHint ? parseOptionsList(rawOptions) : [];
      if (options.length >= 2) {
        contentJson.responseSubtype = 'mcq';
        contentJson.options = options;
        correctAnswerJson = resolveOptionId(rawAnswer, options) || options[0].id;
      } else {
        contentJson.responseSubtype = 'one_word';
        correctAnswerJson = rawAnswer;
        if (!rawAnswer) {
          warnings.push('Expected written answer is blank; please enter it.');
          confidence = 'low';
        }
      }
      warnings.push('Attach the required media file after importing.');
    } else {
      // fill_blank / one_word
      correctAnswerJson = rawAnswer;
      if (!rawAnswer) {
        warnings.push('Correct answer is blank; please enter it before reviewing.');
        confidence = 'low';
      }
    }

    const parsedNum = Number(rawNum);
    const parsedTime = Number(rawTime);
    const parsedMarks = Number(rawMarks);

    if (rawTime && (!Number.isFinite(parsedTime) || parsedTime <= 0)) {
      warnings.push(`Invalid time limit "${rawTime}"; defaulted to 30s.`);
      if (confidence === 'high') confidence = 'medium';
    }
    if (rawMarks && (!Number.isFinite(parsedMarks) || parsedMarks <= 0)) {
      warnings.push(`Invalid marks "${rawMarks}"; defaulted to 10.`);
      if (confidence === 'high') confidence = 'medium';
    }

    parsed.push({
      orderIndex: Number.isInteger(parsedNum) && parsedNum > 0 ? parsedNum : parsed.length + 1,
      questionType: qType,
      questionText,
      contentJson,
      correctAnswerJson,
      timeLimitSec: Math.max(5, Math.min(300, Math.round(parsedTime) || 30)),
      originalMarks: Math.max(1, Math.min(500, Math.round(parsedMarks) || 10)),
      explanation,
      confidence,
      warnings,
    });
  }

  return parsed;
}

async function runGeminiDocxExtraction(cleanedText: string): Promise<ParsedImportedQuestion[]> {
  if (!process.env['GEMINI_API_KEY']) {
    throw new Error(
      'AI parser requires GEMINI_API_KEY for unstructured Word documents. Please use the official Word/Excel table template or configure GEMINI_API_KEY in Secrets.',
    );
  }

  const systemInstruction = `You are a precision quiz-document parser for the NOOR SHOW 26 Live Quiz Management Platform.
Extract EVERY quiz question from the provided Word document text (even if formatting is inconsistent, numbered, tabular, or free-form) and convert each question into one of the exact 10 supported interactive formats:
- "mcq": single-choice options [{id:"A", text:"..."}, ...], correctAnswerJson is the option id string e.g. "B".
- "true_false": options [{id:"true", text:"True"}, {id:"false", text:"False"}], correctAnswerJson is "true" or "false".
- "match": contentJson has pairs: [{id:"p1", left:"...", right:"..."}], correctAnswerJson is an object mapping pair id to right text e.g. {"p1":"..."}.
- "order": contentJson has items: [{id:"i1", text:"..."}] in shuffled or listed order, correctAnswerJson is array of item ids in correct chronological/logical order e.g. ["i2","i1","i3"].
- "fill_blank": questionText contains "___", correctAnswerJson is string (or pipe-separated accepted answers like "photosynthesis|Photosynthesis").
- "one_word": short exact answer, correctAnswerJson is string.
- "multi_select": options [{id:"A", text:"..."}, ...], correctAnswerJson is array of correct option ids e.g. ["A","C"].
- "image_based": question references an image/figure/diagram, contentJson includes responseSubtype ("mcq" | "one_word") and options if mcq; include mediaReference hint if mentioned.
- "audio_based": question references an audio/clip/sound, contentJson includes responseSubtype ("mcq" | "one_word") and options if mcq; include mediaReference hint if mentioned.
- "odd_one_out": options [{id:"A", text:"..."}, ...], correctAnswerJson is the odd option id string.

CRITICAL SAFEGUARDS:
- Never fabricate missing answers silently. If an answer key, time limit, or marks value is missing or ambiguous, provide a sensible default (timeLimitSec: 30, originalMarks: 10) AND explicitly add a clear warning string in the "warnings" array and set confidence to "medium" or "low".
- Preserve exact question numbering and text.
- Return valid JSON strictly matching the schema.`;

  const modelsToTry = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'] as const;
  let lastErr: unknown = null;
  let interaction: Awaited<ReturnType<typeof ai.interactions.create>> | null = null;

  for (const model of modelsToTry) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        interaction = await ai.interactions.create({
          model,
          system_instruction: systemInstruction,
          input: `Extract all quiz questions from this Word document:\n\n${cleanedText.slice(0, 60000)}`,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                questions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      orderIndex: { type: 'integer' },
                      questionType: {
                        type: 'string',
                        enum: [
                          'mcq',
                          'true_false',
                          'match',
                          'order',
                          'fill_blank',
                          'one_word',
                          'multi_select',
                          'image_based',
                          'audio_based',
                          'odd_one_out',
                        ],
                      },
                      questionText: { type: 'string' },
                      options: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            id: { type: 'string' },
                            text: { type: 'string' },
                          },
                          required: ['id', 'text'],
                        },
                      },
                      pairs: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            id: { type: 'string' },
                            left: { type: 'string' },
                            right: { type: 'string' },
                          },
                          required: ['id', 'left', 'right'],
                        },
                      },
                      items: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            id: { type: 'string' },
                            text: { type: 'string' },
                          },
                          required: ['id', 'text'],
                        },
                      },
                      responseSubtype: { type: 'string' },
                      correctAnswerString: { type: 'string' },
                      correctAnswerArray: {
                        type: 'array',
                        items: { type: 'string' },
                      },
                      timeLimitSec: { type: 'integer' },
                      originalMarks: { type: 'integer' },
                      explanation: { type: 'string' },
                      mediaReference: { type: 'string' },
                      confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
                      warnings: {
                        type: 'array',
                        items: { type: 'string' },
                      },
                    },
                    required: [
                      'orderIndex',
                      'questionType',
                      'questionText',
                      'timeLimitSec',
                      'originalMarks',
                      'confidence',
                      'warnings',
                    ],
                  },
                },
              },
              required: ['questions'],
            },
          },
        });
        break;
      } catch (err) {
        lastErr = err;
        const status = (err as { status?: number; statusCode?: number })?.status ??
          (err as { statusCode?: number })?.statusCode;
        const retryable = status === 503 || status === 429 || status === 500 || status === 502;
        if (!retryable) break;
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 700));
        }
      }
    }
    if (interaction) break;
  }

  if (!interaction) {
    const errMsg =
      lastErr instanceof Error ? lastErr.message : 'Unable to reach AI document parser.';
    throw new Error(
      `AI document extraction failed (${errMsg}). Tip: Use the official Word (.docx) or Excel (.xlsx) table template for instant direct import without AI.`,
    );
  }

  const rawTextOut = interaction.output_text?.trim() || '';
  const cleanedJson = rawTextOut
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  if (!cleanedJson) {
    throw new Error('AI parser returned an empty response. Please check your Word document.');
  }

  const parsed = JSON.parse(cleanedJson) as { questions: Array<Record<string, unknown>> };
  return (parsed.questions || []).map((q, idx) => {
    const qType = (q.questionType as QuestionType) || 'mcq';
    const contentJson: Record<string, unknown> = {};
    let correctAnswerJson: unknown = q.correctAnswerString ?? '';

    if (qType === 'true_false') {
      contentJson.options = [
        { id: 'true', text: 'True' },
        { id: 'false', text: 'False' },
      ];
      const str = String(q.correctAnswerString || 'true').toLowerCase();
      correctAnswerJson = str.includes('false') ? 'false' : 'true';
    } else if (qType === 'match') {
      const pairs = Array.isArray(q.pairs) ? q.pairs : [];
      contentJson.pairs = pairs;
      const map: Record<string, string> = {};
      for (const p of pairs as Array<{ id: string; right: string }>) {
        if (p?.id) map[p.id] = p.right || '';
      }
      correctAnswerJson = map;
    } else if (qType === 'order') {
      const items = Array.isArray(q.items) ? q.items : [];
      contentJson.items = items;
      correctAnswerJson =
        Array.isArray(q.correctAnswerArray) && q.correctAnswerArray.length > 0
          ? q.correctAnswerArray
          : (items as Array<{ id: string }>).map((it) => it.id);
    } else if (qType === 'multi_select') {
      contentJson.options = Array.isArray(q.options) ? q.options : [];
      correctAnswerJson = Array.isArray(q.correctAnswerArray)
        ? q.correctAnswerArray
        : String(q.correctAnswerString || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
    } else if (qType === 'mcq' || qType === 'odd_one_out') {
      contentJson.options = Array.isArray(q.options) ? q.options : [];
      correctAnswerJson = String(q.correctAnswerString || 'A').trim();
    } else if (qType === 'image_based' || qType === 'audio_based') {
      const subtype = q.responseSubtype === 'one_word' ? 'one_word' : 'mcq';
      contentJson.responseSubtype = subtype;
      if (subtype === 'mcq') {
        contentJson.options = Array.isArray(q.options) ? q.options : [];
      }
      correctAnswerJson = String(q.correctAnswerString || '').trim();
    } else {
      correctAnswerJson = String(q.correctAnswerString || '').trim();
    }

    const warnings = Array.isArray(q.warnings) ? (q.warnings as string[]) : [];
    if (qType === 'image_based' || qType === 'audio_based') {
      warnings.push('Attach the required media file after importing.');
    }

    return {
      orderIndex: Number(q.orderIndex) || idx + 1,
      questionType: qType,
      questionText: String(q.questionText || '').trim(),
      contentJson,
      correctAnswerJson,
      timeLimitSec: Math.max(5, Math.min(300, Number(q.timeLimitSec) || 30)),
      originalMarks: Math.max(1, Math.min(500, Number(q.originalMarks) || 10)),
      explanation: String(q.explanation || '').trim(),
      mediaReference: q.mediaReference ? String(q.mediaReference) : undefined,
      confidence: (q.confidence as 'high' | 'medium' | 'low') || 'medium',
      warnings,
    };
  });
}

export async function parseDocxWithGemini(buffer: Buffer): Promise<{
  extractedTextPreview: string;
  extractionMethod: 'structured_table' | 'ai_extraction';
  questions: ParsedImportedQuestion[];
}> {
  let rawText = '';
  let html = '';

  try {
    const [textRes, htmlRes] = await Promise.all([
      mammoth.extractRawText({ buffer }),
      mammoth.convertToHtml({ buffer }),
    ]);
    rawText = textRes.value.trim();
    html = htmlRes.value || '';
  } catch {
    throw new Error(
      'Unable to read the Word file. Please ensure it is a valid .docx document (legacy .doc files should be saved as .docx first).',
    );
  }

  if (!rawText) {
    throw new Error('The uploaded Word document appears to be empty.');
  }

  // 1. Deterministic structured table parser (instant, exact, immune to AI demand spikes)
  const tables = extractHtmlTables(html);
  const structuredQuestions: ParsedImportedQuestion[] = [];
  for (const tableRows of tables) {
    const tableQuestions = parseStructuredRows(tableRows);
    structuredQuestions.push(...tableQuestions);
  }

  if (structuredQuestions.length > 0) {
    return {
      extractedTextPreview: rawText.slice(0, 1200),
      extractionMethod: 'structured_table',
      questions: structuredQuestions.map((q, idx) => ({
        ...q,
        orderIndex: q.orderIndex || idx + 1,
      })),
    };
  }

  // 2. Fallback to AI extraction for unstructured/free-form Word documents
  const aiQuestions = await runGeminiDocxExtraction(rawText);
  if (aiQuestions.length === 0) {
    throw new Error('No quiz questions could be found in the uploaded Word document.');
  }

  return {
    extractedTextPreview: rawText.slice(0, 1200),
    extractionMethod: 'ai_extraction',
    questions: aiQuestions,
  };
}

export function parseSpreadsheetQuestions(buffer: Buffer): {
  extractedTextPreview: string;
  extractionMethod: 'structured_table';
  questions: ParsedImportedQuestion[];
} {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buffer, { type: 'buffer' });
  } catch {
    throw new Error('Unable to read the spreadsheet file. Please upload a valid .xlsx, .xls, or .csv file.');
  }

  const allQuestions: ParsedImportedQuestion[] = [];
  const previewLines: string[] = [];

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
    const stringRows = rawRows.map((row) =>
      Array.isArray(row) ? row.map((cell) => String(cell ?? '').trim()) : [],
    );

    if (previewLines.length < 15) {
      for (const r of stringRows.slice(0, 5)) {
        const joined = r.filter(Boolean).join(' | ');
        if (joined) previewLines.push(joined);
      }
    }

    const parsed = parseStructuredRows(stringRows);
    allQuestions.push(...parsed);
  }

  if (allQuestions.length === 0) {
    throw new Error(
      'No valid question rows found. Please include columns: Question Number, Question Type, Question, Options / Content, Correct Answer, Time Limit (sec), Marks.',
    );
  }

  return {
    extractedTextPreview: previewLines.join('\n').slice(0, 1200),
    extractionMethod: 'structured_table',
    questions: allQuestions.map((q, idx) => ({
      ...q,
      orderIndex: q.orderIndex || idx + 1,
    })),
  };
}

export async function generateStandardWordTemplate(): Promise<Buffer> {
  const tableRows = [
    new TableRow({
      children: TEMPLATE_HEADERS.map(
        (h) =>
          new TableCell({
            width: { size: 14, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({
                children: [new TextRun({ text: h, bold: true, size: 20 })],
              }),
            ],
          }),
      ),
    }),
    ...TEMPLATE_SAMPLE_ROWS.map(
      (row) =>
        new TableRow({
          children: row.map(
            (cell) =>
              new TableCell({
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: cell, size: 18 })],
                  }),
                ],
              }),
          ),
        }),
    ),
  ];

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            children: [
              new TextRun({
                text: 'NOOR SHOW 26 — Official Bulk Question Import Template',
                bold: true,
                size: 28,
              }),
            ],
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: 'Supported Types: MCQ, True/False, Match the Following, Arrange in Order, Fill in the Blanks, One-word Answer, Multiple-select, Image-based, Audio-based, Odd One Out. Replace the sample rows below with your competition questions.',
                size: 20,
              }),
            ],
          }),
          new Paragraph({ text: '' }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: tableRows,
          }),
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}

export function generateStandardExcelTemplate(): Buffer {
  const wb = XLSX.utils.book_new();
  const sheetData = [[...TEMPLATE_HEADERS], ...TEMPLATE_SAMPLE_ROWS];
  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  ws['!cols'] = [
    { wch: 16 },
    { wch: 22 },
    { wch: 52 },
    { wch: 58 },
    { wch: 36 },
    { wch: 18 },
    { wch: 10 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Questions');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
