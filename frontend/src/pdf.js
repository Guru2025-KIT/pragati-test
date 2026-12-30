// Builds a real PDF file from the .pdf-block elements inside `root` and downloads it directly (no print dialog).
// Each block is drawn on its own and placed whole, so nothing is ever cut across a page break.
export async function exportPdf(root, filename, landscape = true) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
  const pdf = new jsPDF({ orientation:landscape ? 'l' : 'p', unit:'mm', format:'a4' })
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), m = 8, footer = 6
  const maxW = W - 2 * m, maxH = H - 2 * m - footer
  let y = m
  for (const el of root.querySelectorAll('.pdf-block')) {
    const canvas = await html2canvas(el, { scale:2, backgroundColor:'#ffffff', logging:false })
    let w = maxW, h = canvas.height * w / canvas.width
    if (h > maxH) { w = w * maxH / h; h = maxH }          // only if a single block is taller than a page
    if (y + h > m + maxH && y > m) { pdf.addPage(); y = m }
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', m, y, w, h)
    y += h + 2
    await new Promise(r => setTimeout(r, 0))              // let the page stay responsive while a long report is built
  }
  const pages = pdf.getNumberOfPages()
  for (let i = 1; i <= pages; i++) { pdf.setPage(i); pdf.setFontSize(8); pdf.setTextColor(120); pdf.text(`Pragati Test  |  Page ${i} of ${pages}`, W - m, H - 4, { align:'right' }) }
  pdf.save(filename)
}
export const chunk = (arr, n) => Array.from({ length:Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n))
export const slug = s => String(s).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase()
