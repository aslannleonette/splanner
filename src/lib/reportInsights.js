// Funções puras de análise para o Relatório Completo (Reports.jsx / export.js).
// Nenhuma chamada de rede aqui — só agregação e regras de negócio sobre os
// arrays já carregados (activities, materials, movements).

export const STATUS_LABEL = {
  nao_iniciado: 'Não iniciado',
  em_andamento: 'Em andamento',
  concluido:    'Concluído',
  atrasado:     'Atrasado',
  suspenso:     'Suspenso',
}

export function normalizeEquipment(eq) {
  if (!Array.isArray(eq)) return []
  return eq
    .map(e => (typeof e === 'string' ? { name: e, qty: 1 } : e))
    .filter(e => e && e.name && (e.qty ?? 1) > 0)
}

export function normalizeWorkers(w) {
  if (!Array.isArray(w)) return []
  return w.filter(x => x && x.role && (x.qty ?? 0) > 0)
}

// ── PRÓXIMAS ETAPAS ─────────────────────────────────────────────────────
// Atividades não concluídas que já começaram ou começam dentro da janela
// de lookahead (em semanas) a partir da semana atual.
export function computeUpcoming(activities, currentWeek, lookahead = 3) {
  return activities
    .filter(a => a.name && a.status !== 'concluido')
    .filter(a => (a.week_start ?? 1) <= currentWeek + lookahead)
    .sort((a, b) => (a.week_start ?? 1) - (b.week_start ?? 1))
}

// ── MÃO DE OBRA E EQUIPAMENTOS ──────────────────────────────────────────
export function computeWorkforceEquipment(activities, currentWeek) {
  const active = activities.filter(a => {
    if (!a.name || a.status === 'concluido') return false
    if (a.status === 'em_andamento') return true
    return (a.week_start ?? 1) <= currentWeek && (a.week_end ?? 1) >= currentWeek
  })

  const workerTotals = {}
  const equipTotals = {}
  const gaps = []

  active.forEach(a => {
    const workers = normalizeWorkers(a.workers)
    const equip = normalizeEquipment(a.equipment)
    workers.forEach(w => { workerTotals[w.role] = (workerTotals[w.role] || 0) + (Number(w.qty) || 0) })
    equip.forEach(e => { equipTotals[e.name] = (equipTotals[e.name] || 0) + (Number(e.qty) || 0) })
    if (workers.length === 0 && equip.length === 0) gaps.push(a)
  })

  return {
    active,
    workerTotals,
    equipTotals,
    totalWorkers: Object.values(workerTotals).reduce((s, n) => s + n, 0),
    totalEquip: Object.values(equipTotals).reduce((s, n) => s + n, 0),
    gaps,
  }
}

// ── PREVISÃO DE TÉRMINO POR ATIVIDADE ───────────────────────────────────
// Heurística simples: usa o ritmo de avanço (pct / semanas decorridas) para
// projetar quantas semanas faltam, e compara com o planejado (week_end).
export function computeForecast(activities, currentWeek) {
  return activities
    .filter(a => a.name)
    .map(a => {
      const start = a.week_start || 1
      const end = a.week_end || start
      const plannedDuration = Math.max(1, end - start + 1)
      const pct = a.pct ?? 0

      if (a.status === 'concluido') {
        const finishedWeek = a.completed_week ?? end
        return {
          ...a,
          plannedEnd: end,
          projectedEnd: finishedWeek,
          delayWeeks: Math.max(0, finishedWeek - end),
          situacao: finishedWeek > end ? 'concluída com atraso' : 'concluída no prazo',
        }
      }

      const elapsed = Math.max(0, Math.min(currentWeek, end) - start + 1)
      let projectedEnd
      if (pct > 0 && elapsed > 0) {
        const rate = pct / elapsed // % por semana
        const weeksNeeded = rate > 0 ? Math.ceil((100 - pct) / rate) : plannedDuration
        projectedEnd = Math.max(end, currentWeek + weeksNeeded)
      } else if (currentWeek > end) {
        // já devia ter começado/terminado e não avançou nada
        projectedEnd = currentWeek + plannedDuration
      } else {
        projectedEnd = end
      }

      const delayWeeks = Math.max(0, projectedEnd - end)
      let situacao = 'no prazo'
      if (delayWeeks >= 2) situacao = 'risco alto de atraso'
      else if (delayWeeks === 1) situacao = 'risco de atraso'
      if (a.status === 'atrasado' || (currentWeek > end && pct < 100)) situacao = 'atrasada'

      return { ...a, plannedEnd: end, projectedEnd, delayWeeks, situacao }
    })
}

// ── MATERIAIS: ACOMPANHAMENTO E ALERTAS ─────────────────────────────────
export function computeMaterialTracking(materials) {
  return materials.map(m => {
    const qty = Number(m.quantity) || 0
    const received = Number(m.received_qty) || 0
    const used = Number(m.used_qty) || 0
    const saldo = Math.max(0, received - used)
    const pctReceived = qty > 0 ? Math.round((received / qty) * 100) : 0
    return { ...m, saldo, pctReceived }
  })
}

export function computeMaterialAlerts(materials, currentWeek) {
  const atrasados = materials.filter(m => m.status !== 'chegou' && (m.week ?? 1) <= currentWeek)
  const aChegar = materials.filter(m => m.status !== 'chegou' && (m.week ?? 1) > currentWeek && (m.week ?? 1) <= currentWeek + 2)
  const semEstoque = materials.filter(m => {
    const received = Number(m.received_qty) || 0
    const used = Number(m.used_qty) || 0
    return received > 0 && (received - used) <= 0
  })
  const estoqueBaixo = materials.filter(m => {
    const qty = Number(m.quantity) || 0
    const received = Number(m.received_qty) || 0
    const used = Number(m.used_qty) || 0
    const saldo = received - used
    return qty > 0 && received > 0 && saldo > 0 && saldo <= qty * 0.1
  })
  return { atrasados, aChegar, semEstoque, estoqueBaixo }
}

// ── NARRATIVA (comentários em texto corrido) ────────────────────────────
function fmtTotals(totals) {
  const entries = Object.entries(totals)
  if (!entries.length) return ''
  return entries.map(([k, v]) => `${v}x ${k}`).join(', ')
}

export function buildNarrative({ project, activities, currentWeek, upcoming, workforce, forecasts, matAlerts }) {
  const named = activities.filter(a => a.name)
  const pct = named.length
    ? Math.round(named.reduce((s, a) => s + (a.pct || 0), 0) / named.length)
    : 0
  const concluidas = named.filter(a => a.status === 'concluido').length
  const atrasadas = named.filter(a => a.status === 'atrasado').length

  const resumo =
    `A obra "${project.name}" encontra-se na semana ${currentWeek} de ${project.weeks}, com avanço físico geral de ${pct}%. ` +
    `Das ${named.length} atividades planejadas, ${concluidas} estão concluídas` +
    (atrasadas > 0
      ? ` e ${atrasadas} encontram-se atrasadas, exigindo atenção imediata da equipe de gestão.`
      : ', sem pendências críticas de prazo no momento.')

  const etapasTxt = upcoming.length
    ? `Nas próximas semanas (até S${currentWeek + 3}), destacam-se ${upcoming.length} atividade(s) em andamento ou a iniciar: ` +
      upcoming.slice(0, 8).map(a => `"${a.name}" (${STATUS_LABEL[a.status] || a.status}, S${a.week_start}–S${a.week_end})`).join('; ') + '.'
    : 'Não há atividades previstas para iniciar nas próximas semanas — cronograma sem etapas pendentes no horizonte avaliado.'

  const equipeTxt = workforce.totalWorkers > 0
    ? `A frente de trabalho ativa nesta semana soma ${workforce.totalWorkers} profissional(is): ${fmtTotals(workforce.workerTotals)}. ` +
      `Os equipamentos previstos para uso incluem: ${fmtTotals(workforce.equipTotals) || 'nenhum equipamento cadastrado'}.`
    : 'Nenhuma atividade em andamento possui equipe definida nesta semana — recomenda-se revisar o Planejamento IA de cada atividade ativa.'

  const gapsTxt = workforce.gaps.length
    ? ` Atenção: ${workforce.gaps.map(a => `"${a.name}"`).join(', ')} está(ão) em andamento sem equipe ou equipamento cadastrado.`
    : ''

  const atrasadasForecast = forecasts.filter(f => f.status !== 'concluido' && f.delayWeeks > 0)
  const previsaoTxt = atrasadasForecast.length
    ? `A previsão de término projeta atraso em ${atrasadasForecast.length} atividade(s): ` +
      atrasadasForecast.slice(0, 8).map(f => `"${f.name}" (previsto S${f.projectedEnd}, planejado S${f.plannedEnd})`).join('; ') + '.'
    : 'Com base no ritmo atual de execução, as atividades em andamento projetam conclusão dentro do prazo planejado.'

  const alertCount = matAlerts.atrasados.length + matAlerts.estoqueBaixo.length + matAlerts.semEstoque.length
  const partes = []
  if (matAlerts.atrasados.length) partes.push(`${matAlerts.atrasados.length} material(is) com entrega atrasada`)
  if (matAlerts.semEstoque.length) partes.push(`${matAlerts.semEstoque.length} material(is) com estoque zerado no canteiro`)
  if (matAlerts.estoqueBaixo.length) partes.push(`${matAlerts.estoqueBaixo.length} material(is) com estoque abaixo de 10%`)
  const materiaisTxt = alertCount > 0
    ? `Foram identificados ${alertCount} ponto(s) de atenção no canteiro: ${partes.join('; ')}.`
    : 'Não há alertas de materiais no momento — estoque e entregas dentro do esperado.'

  return { resumo, etapasTxt, equipeTxt: equipeTxt + gapsTxt, previsaoTxt, materiaisTxt }
}
