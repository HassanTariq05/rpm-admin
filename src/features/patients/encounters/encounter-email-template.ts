const inlinePattern = /(\*\*([^*\n]+)\*\*|__([^_\n]+)__|\*([^*\n]+)\*)/g
const headingPattern = /^#{1,3}\s+/
const bulletPattern = /^[-•]\s+/
const paragraphStyle = 'margin:0 0 14px;color:#334155;font-size:15px;line-height:1.6'

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function inlineHtml(value: string) {
  return escapeHtml(value).replace(inlinePattern, (_, _match, bold, underline, italic) => {
    if (bold) return `<strong>${bold}</strong>`
    if (underline) return `<u>${underline}</u>`
    return `<em>${italic}</em>`
  })
}

export function renderEncounterEmail(subject: string, body: string) {
  const lines = body.trim().split(/\r?\n/)
  const blocks: string[] = []
  let bullets: string[] = []
  let paragraph: string[] = []

  function flush() {
    if (paragraph.length) {
      blocks.push(`<p style="${paragraphStyle}">${paragraph.join('<br>')}</p>`)
      paragraph = []
    }
    if (bullets.length) {
      blocks.push(`<ul style="${paragraphStyle};padding-left:22px">${bullets.join('')}</ul>`)
      bullets = []
    }
  }

  for (const line of lines) {
    const value = line.trim()
    if (!value) {
      flush()
    } else if (headingPattern.test(value)) {
      flush()
      blocks.push(
        `<h2 style="margin:18px 0 8px;padding-left:10px;border-left:3px solid #818cf8;color:#312e81;font-size:16px;line-height:1.4">${inlineHtml(value.replace(headingPattern, ''))}</h2>`,
      )
    } else if (bulletPattern.test(value)) {
      if (paragraph.length) flush()
      bullets.push(
        `<li style="margin-bottom:5px">${inlineHtml(value.replace(bulletPattern, ''))}</li>`,
      )
    } else {
      if (bullets.length) flush()
      paragraph.push(inlineHtml(value))
    }
  }
  flush()

  return {
    text: lines
      .map((line) =>
        line
          .replace(headingPattern, '')
          .replace(
            inlinePattern,
            (_, _match, bold, underline, italic) => bold ?? underline ?? italic,
          ),
      )
      .join('\n'),
    html: `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#eef2ff;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#eef2ff">
<tr><td align="center" style="padding:16px 8px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:760px;background:#fff;border:1px solid #dbe3ff;border-radius:14px">
<tr><td style="padding:22px 24px;background:#312e81;border-radius:13px 13px 0 0;color:#fff">
<p style="margin:0 0 8px;color:#e0e7ff;font-size:12px;font-weight:bold;letter-spacing:1.5px">RPM</p>
<h1 style="margin:0;font-size:23px;line-height:1.3">${escapeHtml(subject)}</h1>
</td></tr>
<tr><td style="padding:18px 24px 8px;overflow-wrap:anywhere">${blocks.join('')}</td></tr>
</table>
</td></tr></table>
</body></html>`,
  }
}
