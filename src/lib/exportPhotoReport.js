import jsPDF from 'jspdf'

const ORANGE     = [232, 80, 10]
const BLACK      = [13, 13, 13]
const GRAY       = [115, 115, 115]
const WHITE      = [255, 255, 255]
const LIGHTGRAY  = [232, 232, 232]

// Carrega uma imagem via <img> (crossOrigin anonymous — buckets públicos do
// Supabase respondem com CORS liberado) e devolve o elemento já carregado,
// ou null em caso de falha de rede/CORS.
function loadImage(url) {
  return new Promise((resolve) => {
    if (!url) { resolve(null); return }
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = url
  })
}

// Converte a imagem carregada em um data URL JPEG via canvas, para poder
// embutir no PDF com jsPDF (addImage não aceita URLs remotas diretamente).
function imageToJpegDataUrl(img) {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0)
    return canvas.toDataURL('image/jpeg', 0.85)
  } catch {
    // canvas "tainted" por CORS ou outro erro — cai no fallback visual
    return null
  }
}

function headerBar(doc, W, projectName) {
  doc.setFillColor(...BLACK)
  doc.rect(0, 0, W, 18, 'F')
  doc.setFillColor(...ORANGE)
  doc.rect(0, 18, W, 1.3, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.setTextColor(...WHITE)
  doc.text('SPLANNER', 10, 11)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.text('RELATÓRIO FOTOGRÁFICO', W - 10, 8, { align: 'right' })
  doc.setTextColor(210, 210, 210)
  doc.setFontSize(7)
  doc.text(projectName, W - 10, 13, { align: 'right' })
}

function footerBar(doc, W, H, page, total) {
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(...GRAY)
  doc.text(`Página ${page} de ${total}`, W - 10, H - 7, { align: 'right' })
  doc.text(`Gerado em ${new Date().toLocaleDateString('pt-BR')}`, 10, H - 7)
}

// photos: [{ id, titulo, descricao, data_ref, url }]
// onProgress(done, total) — chamado a cada imagem carregada, para a UI mostrar progresso
export async function exportRelatorioFotografico(project, photos, obraName, onProgress) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const W = doc.internal.pageSize.getWidth()
  const H = doc.internal.pageSize.getHeight()

  // Pré-carrega todas as imagens selecionadas (sequencial, para não sobrecarregar
  // o storage público do VisuObra e para reportar progresso de forma previsível)
  const loaded = []
  for (let i = 0; i < photos.length; i++) {
    const p = photos[i]
    const img = await loadImage(p.url)
    const dataUrl = img ? imageToJpegDataUrl(img) : null
    loaded.push({ ...p, dataUrl, w: img?.naturalWidth || 0, h: img?.naturalHeight || 0 })
    if (onProgress) onProgress(i + 1, photos.length)
  }

  const PER_PAGE = 2
  const totalContentPages = Math.max(1, Math.ceil(loaded.length / PER_PAGE))
  const totalPages = totalContentPages + 1 // + capa

  // ── CAPA ──────────────────────────────────────────────────────────────
  doc.setFillColor(...BLACK)
  doc.rect(0, 0, W, H, 'F')
  doc.setFillColor(...ORANGE)
  doc.rect(0, H / 2 + 6, W, 1.5, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.setTextColor(...WHITE)
  doc.text('SPLANNER', W / 2, 40, { align: 'center' })
  doc.setFontSize(23)
  doc.text('RELATÓRIO FOTOGRÁFICO', W / 2, H / 2 - 16, { align: 'center' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(14)
  doc.text(project.name, W / 2, H / 2 - 2, { align: 'center' })
  if (obraName) {
    doc.setFontSize(10)
    doc.setTextColor(200, 200, 200)
    doc.text(`Obra VisuObra: ${obraName}`, W / 2, H / 2 + 16, { align: 'center' })
  }
  doc.setFontSize(9)
  doc.setTextColor(170, 170, 170)
  doc.text(
    `${loaded.length} fotografia${loaded.length !== 1 ? 's' : ''} selecionada${loaded.length !== 1 ? 's' : ''}`,
    W / 2, H / 2 + 24, { align: 'center' }
  )
  doc.setFontSize(8)
  doc.setTextColor(140, 140, 140)
  doc.text(`Gerado em ${new Date().toLocaleDateString('pt-BR')}`, W / 2, H - 20, { align: 'center' })

  // ── PÁGINAS DE CONTEÚDO (grade de 2 fotos por página) ──────────────────
  const marginX = 12
  const topY = 24
  const bottomY = H - 12
  const gap = 6
  const cellH = (bottomY - topY - gap * (PER_PAGE - 1)) / PER_PAGE
  const cellW = W - marginX * 2

  for (let page = 0; page < totalContentPages; page++) {
    doc.addPage()
    headerBar(doc, W, project.name)
    let y = topY

    for (let slot = 0; slot < PER_PAGE; slot++) {
      const idx = page * PER_PAGE + slot
      const photo = loaded[idx]
      if (!photo) break

      doc.setDrawColor(...LIGHTGRAY)
      doc.setLineWidth(0.3)
      doc.rect(marginX, y, cellW, cellH)

      const captionH = 16
      const imgBoxH = cellH - captionH
      const imgBoxW = cellW - 8

      if (photo.dataUrl && photo.w && photo.h) {
        const scale = Math.min(imgBoxW / photo.w, imgBoxH / photo.h)
        const dw = photo.w * scale
        const dh = photo.h * scale
        const dx = marginX + 4 + (imgBoxW - dw) / 2
        const dy = y + 4 + (imgBoxH - dh) / 2
        try {
          doc.addImage(photo.dataUrl, 'JPEG', dx, dy, dw, dh)
        } catch {
          // imagem corrompida/incompatível — segue sem travar o relatório
        }
      } else {
        doc.setFillColor(...LIGHTGRAY)
        doc.rect(marginX + 4, y + 4, imgBoxW, imgBoxH, 'F')
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(9)
        doc.setTextColor(...GRAY)
        doc.text('Imagem indisponível', marginX + 4 + imgBoxW / 2, y + 4 + imgBoxH / 2, { align: 'center' })
      }

      const capY = y + imgBoxH + 10
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(9)
      doc.setTextColor(...BLACK)
      doc.text(photo.titulo || 'Sem título', marginX + 4, capY)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8)
      doc.setTextColor(...GRAY)
      const dateStr = photo.data_ref ? new Date(photo.data_ref).toLocaleDateString('pt-BR') : ''
      if (dateStr) doc.text(dateStr, marginX + cellW - 4, capY, { align: 'right' })
      if (photo.descricao) {
        const descLines = doc.splitTextToSize(photo.descricao, cellW - 8)
        doc.text(descLines.slice(0, 1), marginX + 4, capY + 4.5)
      }

      y += cellH + gap
    }

    footerBar(doc, W, H, page + 2, totalPages)
  }

  return doc
}
