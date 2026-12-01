import { Fragment, type ReactNode } from "react"

/**
 * Deliberately tiny markdown renderer for agent replies:
 * paragraphs, **bold**, `code`, bullet/numbered lists and GFM tables.
 */
export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = []
  const lines = text.replace(/\r/g, "").split("\n")
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    if (!line.trim()) {
      i++
      continue
    }

    // Table: header row followed by |---|---|
    if (line.trim().startsWith("|") && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? "")) {
      const rows: string[][] = []
      const header = splitRow(line)
      i += 2
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(splitRow(lines[i++]))
      const numeric = header.map((_, c) => rows.length > 0 && rows.every((r) => /^[-+]?(Rp\s?)?[\d.,]+\s*\w{0,6}$/.test((r[c] ?? "").replace(/`/g, "").trim())))
      blocks.push(
        <div key={blocks.length} className="my-2 overflow-x-auto rounded-md border">
          <table className="w-full text-xs">
            <thead className="bg-muted/50">
              <tr>
                {header.map((h, c) => (
                  <th key={c} className={`px-2 py-1.5 font-medium text-muted-foreground ${numeric[c] ? "text-right" : "text-left"}`}>
                    {inline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className="border-t">
                  {header.map((_, c) => (
                    <td key={c} className={`px-2 py-1.5 ${numeric[c] ? "text-right tabular-nums" : ""}`}>
                      {inline(r[c] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
      continue
    }

    // Lists
    if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line)
      const items: string[] = []
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*([-*]|\d+\.)\s+/, ""))
        i++
      }
      const Tag = ordered ? "ol" : "ul"
      blocks.push(
        <Tag key={blocks.length} className={`my-1.5 space-y-0.5 pl-4 ${ordered ? "list-decimal" : "list-disc"} marker:text-muted-foreground`}>
          {items.map((it, k) => (
            <li key={k}>{inline(it)}</li>
          ))}
        </Tag>
      )
      continue
    }

    // Heading → bold line
    if (/^#{1,6}\s/.test(line)) {
      blocks.push(
        <p key={blocks.length} className="mt-2 font-semibold">
          {inline(line.replace(/^#{1,6}\s/, ""))}
        </p>
      )
      i++
      continue
    }

    // Paragraph
    const para: string[] = []
    while (i < lines.length && lines[i].trim() && !/^\s*([-*]|\d+\.)\s+|^\s*\||^#{1,6}\s/.test(lines[i])) para.push(lines[i++])
    blocks.push(
      <p key={blocks.length} className="my-1.5 first:mt-0 last:mb-0">
        {para.map((p, k) => (
          <Fragment key={k}>
            {k > 0 && <br />}
            {inline(p)}
          </Fragment>
        ))}
      </p>
    )
  }

  return <div className="text-[13px] leading-relaxed">{blocks}</div>
}

function splitRow(row: string) {
  return row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim())
}

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /(`[^`]+`|\*\*[^*]+\*\*)/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const tok = m[0]
    if (tok.startsWith("`"))
      out.push(
        <code key={m.index} className="rounded bg-muted px-1 py-px font-mono text-[11.5px] tabular-nums">
          {tok.slice(1, -1)}
        </code>
      )
    else out.push(<strong key={m.index} className="font-semibold">{tok.slice(2, -2)}</strong>)
    last = m.index + tok.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}
