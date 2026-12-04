import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import * as XLSX from 'xlsx'
import {
  STATUS_LABEL,
  computeUpcoming,
  computeWorkforceEquipment,
  computeForecast,
  computeMaterialTracking,
  computeMaterialAlerts,
  buildNarrative,
} from './reportInsights'

const ORANGE = [232, 80, 10]
const BLACK  = [13, 13, 13]
const GRAY   = [115, 115, 115]
const WHITE  = [255, 255, 255]
const RED    = [200, 40, 40]
const AMBER  = [200, 140, 10]
const GREEN  = [22, 163, 74]

// ─── HELPERS ──────────────────────────────────────────────────────────────
function pctColor(pct) {
  if (pct === 100) return GREEN
  if (pct > 0)    return ORANGE
  return [196, 196, 196]
}

function situacaoColor(situacao) {
  if (!situacao) return BLACK
  if (situacao.includes('atrasad')) return RED
  if (situacao.includes('risco alto')) return RED
  if (situacao.includes('risco')) return AMBER
  if (situacao.includes('com atraso')) return AMBER
  return GREEN
}

// Escreve um parágrafo com quebra automática de linha e devolve o novo y.
function addParagraph(doc, text, x, y, maxWidth, { fontSize = 9, lineHeight = 4.3, color = GRAY } = {}) {
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(fontSize)
  doc.setTextColor(...color)
  const lines = doc.splitTextToSize(text, maxWidth)
  doc.text(lines, x, y)
  return y + lines.length * lineHeight
}

function sectionHeader(doc, W, title) {
  doc.setFillColor(...BLACK)
  doc.rect(0, 0, W, 12, 'F')
  doc.setFillColor(...ORANGE)
  doc.rect(0, 12, W, 1.5, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(...WHITE)
  doc.text(title, 12, 8)
}

// ─── PDF RELATÓRIO COMPLETO DE OBRA ────────────────────────────────────────
export function exportPDF(project, activities, materials, rdos, baselines, movements = [], currentWeekParam) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const W = doc.internal.pageSize.getWidth()
  const H = doc.internal.pageSize.getHeight()
  const currentWeek = currentWeekParam || project.current_week || 1
  const named = activities.filter(a => a.name)
  const pct = named.length
    ? Math.round(named.reduce((a, b) => a + (b.pct || 0), 0) / named.length)
    : 0

  // Insights
  const upcoming   = computeUpcoming(activities, currentWeek)
  const workforce  = computeWorkforceEquipment(activities, currentWeek)
  const forecasts  = computeForecast(activities, currentWeek)
  const matTrack   = computeMaterialTracking(materials)
  const matAlerts  = computeMaterialAlerts(materials, currentWeek)
  const narrative  = buildNarrative({ project, activities, currentWeek, upcoming, workforce, forecasts, matAlerts })
  const apontamentos = named.filter(a => a.observacoes && a.observacoes.trim())

  // ── PÁGINA 1: Capa + KPIs + Resumo Executivo ──────────────────────────
  doc.setFillColor(...BLACK)
  doc.rect(0, 0, W, 22, 'F')
  doc.setFillColor(...ORANGE)
  doc.rect(0, 22, W, 2, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  doc.setTextColor(...WHITE)
  doc.text('SPLANNER', 12, 14)
  doc.setFontSize(10)
  doc.setFont('helvetica', 'normal')
  doc.text(project.name, 55, 10)
  doc.setTextColor(...GRAY)
  doc.setFontSize(8)
  doc.text(`${project.responsible || ''} · Semana ${currentWeek}/${project.weeks} · Avanço ${pct}%`, 55, 16)
  doc.text(`Gerado em ${new Date().toLocaleDateString('pt-BR')}`, W - 12, 16, { align: 'right' })

  let y = 32

  const kpis = [
    ['Avanço Geral', `${pct}%`],
    ['Semana', `${currentWeek} / ${project.weeks}`],
    ['Atividades', `${named.filter(a => a.pct === 100).length} / ${named.length}`],
    ['Atrasadas', named.filter(a => a.status === 'atrasado').length],
    ['Risco de Atraso', forecasts.filter(f => f.status !== 'concluido' && f.delayWeeks > 0).length],
    ['Alertas Materiais', matAlerts.atrasados.length + matAlerts.estoqueBaixo.length + matAlerts.semEstoque.length],
  ]
  const kpiW = (W - 24) / kpis.length
  kpis.forEach(([label, val], i) => {
    const x = 12 + i * kpiW
    doc.setFillColor(242, 242, 242)
    doc.roundedRect(x, y, kpiW - 2, 16, 1, 1, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(14)
    doc.setTextColor(...BLACK)
    doc.text(String(val), x + kpiW / 2 - 1, y + 9, { align: 'center' })
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7)
    doc.setTextColor(...GRAY)
    doc.text(label.toUpperCase(), x + kpiW / 2 - 1, y + 14, { align: 'center' })
  })
  y += 24

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(...BLACK)
  doc.text('RESUMO EXECUTIVO', 12, y)
  y += 5
  y = addParagraph(doc, narrative.resumo, 12, y, W - 24)
  y += 3
  y = addParagraph(doc, narrative.etapasTxt, 12, y, W - 24)
  y += 6

  // Cronograma de atividades (com observações/apontamentos)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(...BLACK)
  doc.text('CRONOGRAMA DE ATIVIDADES', 12, y)
  y += 4

  const actRows = named.map(a => [
    a.name,
    a.group_name,
    `S${a.week_start} – S${a.week_end}`,
    `${a.pct}%`,
    STATUS_LABEL[a.status] || a.status,
    a.observacoes || '',
  ])

  autoTable(doc, {
    startY: y,
    head: [['Atividade', 'Etapa', 'Semanas', 'Avanço', 'Status', 'Apontamentos / Observações']],
    body: actRows,
    styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: BLACK, textColor: WHITE, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [249, 249, 249] },
    columnStyles: {
      0: { cellWidth: 55 },
      3: { halign: 'center' },
      4: { halign: 'center' },
      5: { cellWidth: 70 },
    },
  })

  // ── PÁGINA 2: Próximas Etapas + Mão de Obra e Equipamentos ────────────
  doc.addPage()
  sectionHeader(doc, W, 'PRÓXIMAS ETAPAS E FRENTE DE TRABALHO')
  y = 18
  y = addParagraph(doc, narrative.etapasTxt, 12, y, W - 24, { color: BLACK })
  y += 4

  if (upcoming.length) {
    autoTable(doc, {
      startY: y,
      head: [['Atividade', 'Etapa', 'Semanas', 'Status', 'Avanço']],
      body: upcoming.map(a => [a.name, a.group_name, `S${a.week_start} – S${a.week_end}`, STATUS_LABEL[a.status] || a.status, `${a.pct}%`]),
      styles: { font: 'helvetica', fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: BLACK, textColor: WHITE, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [249, 249, 249] },
    })
    y = doc.lastAutoTable.finalY + 10
  }

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(...BLACK)
  doc.text('MÃO DE OBRA E EQUIPAMENTOS EM CAMPO', 12, y)
  y += 5
  y = addParagraph(doc, narrative.equipeTxt, 12, y, W - 24)
  y += 4

  const workerRows = Object.entries(workforce.workerTotals)
  const equipRows  = Object.entries(workforce.equipTotals)
  if (workerRows.length || equipRows.length) {
    const half = (W - 24) / 2
    autoTable(doc, {
      startY: y,
      margin: { right: W - 12 - half + 4 },
      tableWidth: half - 4,
      head: [['Profissional', 'Qtd']],
      body: workerRows.length ? workerRows.map(([k, v]) => [k, v]) : [['—', '—']],
      styles: { font: 'helvetica', fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: BLACK, textColor: WHITE, fontStyle: 'bold' },
    })
    autoTable(doc, {
      startY: y,
      margin: { left: 12 + half + 4 },
      tableWidth: half - 4,
      head: [['Equipamento', 'Qtd']],
      body: equipRows.length ? equipRows.map(([k, v]) => [k, v]) : [['—', '—']],
      styles: { font: 'helvetica', fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: BLACK, textColor: WHITE, fontStyle: 'bold' },
    })
  }

  // ── PÁGINA 3: Previsão de Término por Atividade ───────────────────────
  doc.addPage()
  sectionHeader(doc, W, 'PREVISÃO DE TÉRMINO POR ATIVIDADE')
  y = 18
  y = addParagraph(doc, narrative.previsaoTxt, 12, y, W - 24, { color: BLACK })
  y += 4

  autoTable(doc, {
    startY: y,
    head: [['Atividade', 'Etapa', 'Planejado', 'Avanço', 'Previsão de Conclusão', 'Situação']],
    body: forecasts.map(f => [
      f.name, f.group_name, `S${f.plannedEnd}`, `${f.pct ?? 0}%`, `S${f.projectedEnd}`, f.situacao,
    ]),
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: BLACK, textColor: WHITE, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [249, 249, 249] },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 5) {
        data.cell.styles.textColor = situacaoColor(data.cell.raw)
        data.cell.styles.fontStyle = 'bold'
      }
    },
  })

  // ── PÁGINA 4: Alertas de Materiais em Canteiro ────────────────────────
  if (materials.length > 0) {
    doc.addPage()
    sectionHeader(doc, W, 'ALERTAS DE MATERIAIS EM CANTEIRO')
    y = 18
    y = addParagraph(doc, narrative.materiaisTxt, 12, y, W - 24, { color: BLACK })
    y += 4

    const alertRows = []
    matAlerts.atrasados.forEach(m => alertRows.push([m.name, 'Entrega atrasada', `Previsto S${m.week}`]))
    matAlerts.semEstoque.forEach(m => alertRows.push([m.name, 'Estoque zerado', 'Saldo 0 no canteiro']))
    matAlerts.estoqueBaixo.forEach(m => alertRows.push([m.name, 'Estoque baixo', 'Abaixo de 10% do pedido']))
    matAlerts.aChegar.forEach(m => alertRows.push([m.name, 'A chegar em breve', `Previsto S${m.week}`]))

    if (alertRows.length) {
      autoTable(doc, {
        startY: y,
        head: [['Material', 'Alerta', 'Detalhe']],
        body: alertRows,
        styles: { font: 'helvetica', fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: BLACK, textColor: WHITE, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [249, 249, 249] },
        didParseCell: (data) => {
          if (data.section === 'body' && data.column.index === 1) {
            const v = data.cell.raw
            data.cell.styles.textColor = v === 'A chegar em breve' ? AMBER : RED
            data.cell.styles.fontStyle = 'bold'
          }
        },
      })
      y = doc.lastAutoTable.finalY + 10
    } else {
      y += 4
    }

    // Acompanhamento completo de materiais
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9)
    doc.setTextColor(...BLACK)
    doc.text('ACOMPANHAMENTO DE MATERIAIS', 12, y)
    y += 4

    autoTable(doc, {
      startY: y,
      head: [['Material', 'Etapa', 'Solicitado', 'Recebido', 'Utilizado', 'Saldo', 'Semana', 'Status']],
      body: matTrack.map(m => [
        m.name, m.group_name || '', `${m.quantity} ${m.unit}`, `${m.received_qty || 0} ${m.unit}`,
        `${m.used_qty || 0} ${m.unit}`, `${m.saldo} ${m.unit}`, `S${m.week}`, m.status,
      ]),
      styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2 },
      headStyles: { fillColor: BLACK, textColor: WHITE, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [249, 249, 249] },
    })
  }

  // ── Apontamentos (observações de atividades fora da tabela de cronograma,
  //    reagrupados para leitura rápida) + RDOs ──────────────────────────
  if (apontamentos.length > 0 || rdos.length > 0) {
    doc.addPage()
    sectionHeader(doc, W, 'APONTAMENTOS E RELATÓRIOS DIÁRIOS DE OBRA (RDO)')
    y = 18

    if (apontamentos.length > 0) {
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(9)
      doc.setTextColor(...BLACK)
      doc.text('Apontamentos por atividade', 12, y)
      y += 4
      autoTable(doc, {
        startY: y,
        head: [['Atividade', 'Status', 'Apontamento']],
        body: apontamentos.map(a => [a.name, STATUS_LABEL[a.status] || a.status, a.observacoes]),
        styles: { font: 'helvetica', fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: BLACK, textColor: WHITE, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [249, 249, 249] },
        columnStyles: { 2: { cellWidth: 170 } },
      })
      y = doc.lastAutoTable.finalY + 10
    }

    if (rdos.length > 0) {
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(9)
      doc.setTextColor(...BLACK)
      doc.text('Relatórios Diários de Obra (RDO)', 12, y)
      y += 4
      autoTable(doc, {
        startY: y,
        head: [['Semana', 'Data', 'Autor', 'Relato']],
        body: rdos.map(r => [
          `S${r.week}`,
          new Date(r.date || r.created_at).toLocaleDateString('pt-BR'),
          r.profiles?.name || r.profiles?.email || '—',
          r.content,
        ]),
        styles: { font: 'helvetica', fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: BLACK, textColor: WHITE, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [249, 249, 249] },
        columnStyles: { 3: { cellWidth: 160 } },
      })
    }
  }

  return doc
}

// ─── EXCEL PLANILHA DE CONTROLE ────────────────────────────────────────────
export function exportExcel(project, activities, materials, rdos, movements = [], currentWeekParam) {
  const wb = XLSX.utils.book_new()
  const currentWeek = currentWeekParam || project.current_week || 1
  const named = activities.filter(a => a.name)
  const pct = named.length
    ? Math.round(named.reduce((a, b) => a + (b.pct || 0), 0) / named.length)
    : 0

  const upcoming  = computeUpcoming(activities, currentWeek)
  const workforce = computeWorkforceEquipment(activities, currentWeek)
  const forecasts = computeForecast(activities, currentWeek)
  const matTrack  = computeMaterialTracking(materials)
  const matAlerts = computeMaterialAlerts(materials, currentWeek)

  // Sheet 1: Atividades (com apontamentos)
  const actData = [
    [`SPLANNER — ${project.name}`],
    [`Responsável: ${project.responsible || ''}  |  Semana ${currentWeek}/${project.weeks}  |  Avanço: ${pct}%`],
    [],
    ['Item', 'Atividade', 'Etapa', 'Sem. Início', 'Sem. Fim', 'Avanço (%)', 'Status', 'Apontamentos'],
    ...named.map((a, i) => [
      i + 1, a.name, a.group_name, a.week_start, a.week_end, a.pct, STATUS_LABEL[a.status] || a.status, a.observacoes || '',
    ]),
  ]
  const wsAct = XLSX.utils.aoa_to_sheet(actData)
  wsAct['!cols'] = [{ wch: 5 }, { wch: 40 }, { wch: 30 }, { wch: 12 }, { wch: 10 }, { wch: 12 }, { wch: 14 }, { wch: 40 }]
  XLSX.utils.book_append_sheet(wb, wsAct, 'Cronograma')

  // Sheet 2: Próximas Etapas
  const upData = [
    ['Atividade', 'Etapa', 'Sem. Início', 'Sem. Fim', 'Status', 'Avanço (%)'],
    ...upcoming.map(a => [a.name, a.group_name, a.week_start, a.week_end, STATUS_LABEL[a.status] || a.status, a.pct]),
  ]
  const wsUp = XLSX.utils.aoa_to_sheet(upData)
  wsUp['!cols'] = [{ wch: 40 }, { wch: 30 }, { wch: 12 }, { wch: 10 }, { wch: 14 }, { wch: 12 }]
  XLSX.utils.book_append_sheet(wb, wsUp, 'Próximas Etapas')

  // Sheet 3: Mão de Obra e Equipamentos
  const workforceData = [
    ['MÃO DE OBRA ATIVA (semana atual)'],
    ['Profissional', 'Quantidade'],
    ...Object.entries(workforce.workerTotals),
    [],
    ['EQUIPAMENTOS EM USO (semana atual)'],
    ['Equipamento', 'Quantidade'],
    ...Object.entries(workforce.equipTotals),
  ]
  const wsWf = XLSX.utils.aoa_to_sheet(workforceData)
  wsWf['!cols'] = [{ wch: 35 }, { wch: 14 }]
  XLSX.utils.book_append_sheet(wb, wsWf, 'Equipe e Equipamentos')

  // Sheet 4: Previsão de Término
  const foreData = [
    ['Atividade', 'Etapa', 'Planejado (Sem. Fim)', 'Avanço (%)', 'Previsão (Sem.)', 'Situação'],
    ...forecasts.map(f => [f.name, f.group_name, f.plannedEnd, f.pct ?? 0, f.projectedEnd, f.situacao]),
  ]
  const wsFore = XLSX.utils.aoa_to_sheet(foreData)
  wsFore['!cols'] = [{ wch: 40 }, { wch: 30 }, { wch: 16 }, { wch: 12 }, { wch: 14 }, { wch: 20 }]
  XLSX.utils.book_append_sheet(wb, wsFore, 'Previsão de Término')

  // Sheet 5: Materiais (acompanhamento + alertas)
  const matData = [
    ['Material', 'Etapa', 'Quantidade', 'Unidade', 'Semana', 'Status', 'Recebido', 'Utilizado', 'Saldo', 'Observação'],
    ...matTrack.map(m => [
      m.name, m.group_name, m.quantity, m.unit, m.week, m.status, m.received_qty || 0, m.used_qty || 0, m.saldo, m.notes || '',
    ]),
  ]
  const wsMat = XLSX.utils.aoa_to_sheet(matData)
  wsMat['!cols'] = [{ wch: 35 }, { wch: 25 }, { wch: 12 }, { wch: 8 }, { wch: 8 }, { wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 30 }]
  XLSX.utils.book_append_sheet(wb, wsMat, 'Materiais')

  // Sheet 6: Movimentações
  if (movements && movements.length) {
    const movData = [
      ['Data/Hora', 'Material', 'Tipo', 'Quantidade', 'Responsável', 'Observação'],
      ...movements.map(mv => {
        const mat = materials.find(m => m.id === mv.material_id)
        return [
          new Date(mv.created_at).toLocaleString('pt-BR'),
          mat?.name || mv.material_id,
          mv.type === 'entrada' ? 'Entrada' : 'Saída',
          mv.quantity,
          mv.profiles?.name || mv.profiles?.email || '',
          mv.notes || '',
        ]
      }),
    ]
    const wsMov = XLSX.utils.aoa_to_sheet(movData)
    wsMov['!cols'] = [{ wch: 18 }, { wch: 35 }, { wch: 10 }, { wch: 12 }, { wch: 22 }, { wch: 35 }]
    XLSX.utils.book_append_sheet(wb, wsMov, 'Movimentações')
  }

  // Sheet 7: RDOs
  if (rdos.length) {
    const rdoData = [
      ['Semana', 'Data', 'Autor', 'Relato', 'Tempo', 'Trabalhadores'],
      ...rdos.map(r => [
        r.week,
        new Date(r.date || r.created_at).toLocaleDateString('pt-BR'),
        r.profiles?.name || r.profiles?.email || '',
        r.content,
        r.weather || '',
        r.workers || '',
      ]),
    ]
    const wsRdo = XLSX.utils.aoa_to_sheet(rdoData)
    wsRdo['!cols'] = [{ wch: 8 }, { wch: 12 }, { wch: 20 }, { wch: 60 }, { wch: 10 }, { wch: 14 }]
    XLSX.utils.book_append_sheet(wb, wsRdo, 'RDOs')
  }

  return wb
}

// ─── EXCEL ESTOQUE DE MATERIAIS ───────────────────────────────────────────
export function exportMateriaisEstoque(project, materials, movements) {
  const wb = XLSX.utils.book_new()
  const now = new Date().toLocaleString('pt-BR')

  // Sheet 1: Resumo do Estoque
  const resumo = [
    [`CONTROLE DE ESTOQUE — ${project.name}`],
    [`Exportado em: ${now}`],
    [],
    ['Material', 'Etapa/Grupo', 'Unidade', 'Pedido', 'Recebido', 'Utilizado', 'Saldo Atual', 'Status'],
  ]
  materials.forEach(m => {
    const received = Number(m.received_qty) || 0
    const used     = Number(m.used_qty)     || 0
    const saldo    = Math.max(0, received - used)
    resumo.push([
      m.name,
      m.group_name || '',
      m.unit,
      Number(m.quantity) || 0,
      received,
      used,
      saldo,
      m.status || '',
    ])
  })
  const wsRes = XLSX.utils.aoa_to_sheet(resumo)
  wsRes['!cols'] = [{ wch: 35 }, { wch: 28 }, { wch: 8 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 12 }]
  XLSX.utils.book_append_sheet(wb, wsRes, 'Estoque')

  // Sheet 2: Movimentações (Log)
  const movRows = [
    [`MOVIMENTAÇÕES — ${project.name}`],
    [],
    ['Data/Hora', 'Material', 'Tipo', 'Quantidade', 'Unidade', 'Responsável', 'Observação'],
  ]
  if (movements && movements.length) {
    movements.forEach(mv => {
      const mat = materials.find(m => m.id === mv.material_id)
      movRows.push([
        new Date(mv.created_at).toLocaleString('pt-BR'),
        mat?.name || mv.material_id,
        mv.type === 'entrada' ? 'Entrada' : 'Saída',
        mv.quantity,
        mat?.unit || '',
        mv.profiles?.name || mv.profiles?.email || '',
        mv.notes || '',
      ])
    })
  } else {
    movRows.push(['Nenhuma movimentação registrada.'])
  }
  const wsMov = XLSX.utils.aoa_to_sheet(movRows)
  wsMov['!cols'] = [{ wch: 18 }, { wch: 35 }, { wch: 10 }, { wch: 10 }, { wch: 8 }, { wch: 22 }, { wch: 35 }]
  XLSX.utils.book_append_sheet(wb, wsMov, 'Movimentações')

  return wb
}

// ─── DOWNLOAD HELPERS ─────────────────────────────────────────────────────
export function downloadPDF(doc, fileName) {
  try {
    doc.save(fileName)
  } catch {
    // fallback via blob URL
    const blob = doc.output('blob')
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }
}

export function downloadExcel(wb, fileName) {
  try {
    // Use blob URL approach for browser compatibility (avoids XLSX.writeFile FileSaver issues)
    const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  } catch (err) {
    console.error('downloadExcel error:', err)
    throw err
  }
}

export function docToBlob(doc) {
  return doc.output('blob')
}

export function wbToBlob(wb) {
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
