import { dateFormatter } from '@/i18n'
import type { ReadingSummary } from './report-ai-readings'

export function providerNoteTimestamp(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '—'
    : dateFormatter({ dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

export function providerNoteHistoryTimestamp(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const needsYear = date.getFullYear() !== new Date().getFullYear()
  return {
    date: `${dateFormatter({ month: 'short', day: 'numeric', ...(needsYear && { year: 'numeric' }) }).format(date)},`,
    time: dateFormatter({ timeStyle: 'short' }).format(date),
  }
}

export function readingSummaryNote(summary: readonly ReadingSummary[]) {
  const escape = (text: string) =>
    text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return summary
    .map(
      ({ title, lines }) =>
        `<p><strong>${escape(title)}</strong></p>${lines.map((line) => `<p>${escape(line)}</p>`).join('')}`,
    )
    .join('')
}

export function isRichTextNote(value: string) {
  return /<\/?(?:p|div|br|strong|b|em|i|u|s|ul|ol|li|blockquote)(?:\s[^>]*|\s*\/?)>/i.test(value)
}

export function providerNoteLines(body: string): NoteLine[] {
  if (!body.trim()) return []
  if (isRichTextNote(body)) return reportNotes(body)
  return body
    .trim()
    .split(/\r?\n/)
    .map((text) => ({ spans: [{ text }], indent: 0, quote: false }))
}

export interface NoteSpan {
  text: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strike?: boolean
}

export interface NoteLine {
  spans: NoteSpan[]
  indent: number
  quote: boolean
  keepWithNext?: boolean
}

const marks: Partial<Record<string, keyof Omit<NoteSpan, 'text'>>> = {
  STRONG: 'bold',
  B: 'bold',
  EM: 'italic',
  I: 'italic',
  U: 'underline',
  S: 'strike',
  DEL: 'strike',
}

export function reportNotes(html: string): NoteLine[] {
  const template = document.createElement('template')
  template.innerHTML = html
  const lines: NoteLine[] = []
  let spans: NoteSpan[] = []

  function endLine(indent: number, quote: boolean, force = false) {
    if (spans.length || force) lines.push({ spans, indent, quote })
    spans = []
  }

  function visit(node: Node, style: Omit<NoteSpan, 'text'>, indent: number, quote: boolean) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.textContent) spans.push({ text: node.textContent, ...style })
      return
    }
    if (!(node instanceof Element)) return
    const tag = node.tagName
    if (tag === 'SCRIPT' || tag === 'STYLE') return
    if (tag === 'BR') {
      endLine(indent, quote, true)
      return
    }
    if (tag === 'UL' || tag === 'OL') {
      endLine(indent, quote)
      Array.from(node.children).forEach((item, index) => {
        spans.push({ text: tag === 'OL' ? `${index + 1}. ` : '• ' })
        item.childNodes.forEach((child) => visit(child, style, indent + 1, quote))
        endLine(indent + 1, quote)
      })
      return
    }
    const mark = marks[tag]
    const nextStyle = mark ? { ...style, [mark]: true } : style
    node.childNodes.forEach((child) =>
      visit(child, nextStyle, indent, quote || tag === 'BLOCKQUOTE'),
    )
    if (tag === 'P' || tag === 'BLOCKQUOTE')
      endLine(indent, quote || tag === 'BLOCKQUOTE', tag === 'P')
  }

  template.content.childNodes.forEach((node) => visit(node, {}, 0, false))
  endLine(0, false)
  while (lines.length && !lines.at(-1)!.spans.some(({ text }) => text.trim())) lines.pop()
  return lines
}
