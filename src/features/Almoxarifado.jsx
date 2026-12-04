import { useState, useEffect, useMemo } from 'react'
import { C, FONT_BODY, FONT_DISPLAY, STATUS_MAT, UNIDADES } from '../tokens'
import { Btn, Badge, Icon, Input, Select, KPI, Alert, Empty, Label, Spinner } from '../components/ui'
import {
  upsertMaterial,
  deleteMaterial,
  createMaterialMovement,
  fetchProjectMovements,
} from '../lib/supabase'
import { computeMaterialTracking, computeMaterialAlerts } from '../lib/reportInsights'
import { notifyMaterialCreated, notifyMaterialMovement, notifyMaterialEdited } from '../lib/telegramNotify'

const MOVE_CFG = {
  entrada: { label: 'Entrada', cor: C.green, bg: C.greenLight, icon: 'download' },
  saida:   { label: 'Saída / Uso', cor: C.red, bg: C.redLight, icon: 'upload' },
}

const STATUS_FILTERS = [
  { value: '',         label: 'Todos os status' },
  { value: 'pendente', label: 'Pendente' },
  { value: 'pedido',   label: 'Pedido' },
  { value: 'parcial',  label: 'Parcial' },
  { value: 'chegou',   label: 'Chegou' },
  { value: 'urgente',  label: 'Urgente' },
]

export default function Almoxarifado({ projectId, activities = [], materials = [], currentWeek = 1, userId, onMaterialsChange }) {
  const [showForm, setShowForm] = useState(false)
  const [name, setName] = useState('')
  const [groupName, setGroupName] = useState('')
  const [activityId, setActivityId] = useState('')
  const [quantity, setQuantity] = useState('')
  const [unit, setUnit] = useState('un')
  const [responsavel, setResponsavel] = useState('')
  const [saving, setSaving] = useState(false)
  const [filterActivity, setFilterActivity] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [moveQty, setMoveQty] = useState({})
  const [busyId, setBusyId] = useState(null)
  const [movements, setMovements] = useState(null)
  const [showHistory, setShowHistory] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [editDraft, setEditDraft] = useState({})
  const [savingEdit, setSavingEdit] = useState(false)

  useEffect(() => { loadMovements() }, [projectId]) // eslint-disable-line
  async function loadMovements() {
    const { data } = await fetchProjectMovements(projectId)
    setMovements(data || [])
  }

  const activityById = useMemo(() => Object.fromEntries(activities.map(a => [a.id, a])), [activities])

  const tracked = useMemo(() => computeMaterialTracking(materials), [materials])
  const alerts = useMemo(() => computeMaterialAlerts(materials, currentWeek), [materials, currentWeek])

  const filtered = useMemo(() => {
    return tracked
      .filter(m => !filterActivity || m.activity_id === filterActivity)
      .filter(m => !filterStatus || m.status === filterStatus)
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'))
  }, [tracked, filterActivity, filterStatus])

  function patchList(updated) {
    const next = materials.some(m => m.id === updated.id)
      ? materials.map(m => m.id === updated.id ? updated : m)
      : [...materials, updated]
    onMaterialsChange?.(next)
  }
  function removeFromList(id) {
    onMaterialsChange?.(materials.filter(m => m.id !== id))
  }

  async function handleAdd() {
    if (!name.trim()) return
    setSaving(true)
    try {
      const { data, error } = await upsertMaterial({
        project_id: projectId,
        activity_id: activityId || null,
        name: name.trim(),
        group_name: groupName.trim() || null,
        quantity: Number(quantity) || 0,
        unit,
        status: 'pendente',
        week: currentWeek,
        responsible_name: responsavel.trim() || null,
      })
      if (!error && data) {
        patchList(data)
        setName(''); setGroupName(''); setActivityId(''); setQuantity(''); setResponsavel('')
        setShowForm(false)
        notifyMaterialCreated(data.id, userId)
      }
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(m) {
    if (!confirm(`Excluir o material "${m.name}"?`)) return
    await deleteMaterial(m.id)
    removeFromList(m.id)
  }

  function startEdit(m) {
    setEditingId(m.id)
    setEditDraft({
      name: m.name || '',
      group_name: m.group_name || '',
      activity_id: m.activity_id || '',
      quantity: m.quantity ?? '',
      unit: m.unit || 'un',
      responsible_name: m.responsible_name || '',
    })
  }
  function cancelEdit() {
    setEditingId(null)
    setEditDraft({})
  }
  async function saveEdit(m) {
    if (!editDraft.name?.trim()) return
    setSavingEdit(true)
    try {
      const { data, error } = await upsertMaterial({
        ...m,
        name: editDraft.name.trim(),
        group_name: editDraft.group_name?.trim() || null,
        activity_id: editDraft.activity_id || null,
        quantity: Number(editDraft.quantity) || 0,
        unit: editDraft.unit,
        responsible_name: editDraft.responsible_name?.trim() || null,
      })
      if (!error && data) {
        patchList(data)
        cancelEdit()
        notifyMaterialEdited(data.id, userId)
      }
    } finally {
      setSavingEdit(false)
    }
  }

  // Confirma a chegada total prevista (completa o recebido até a quantidade planejada)
  async function confirmArrival(m) {
    setBusyId(m.id)
    try {
      const already = Number(m.received_qty) || 0
      const planned = Number(m.quantity) || 0
      const delta = Math.max(0, planned - already)
      const { data, error } = await upsertMaterial({ ...m, received_qty: planned || already, status: 'chegou' })
      if (!error && data) {
        if (delta > 0) {
          const { data: mv } = await createMaterialMovement({
            material_id: m.id, project_id: projectId, type: 'entrada',
            quantity: delta, notes: 'Confirmação de chegada', created_by: userId,
          })
          loadMovements()
          if (mv?.id) notifyMaterialMovement(mv.id)
        }
        patchList(data)
      }
    } finally {
      setBusyId(null)
    }
  }

  // Registra entrada parcial no canteiro (chegou X do material no estoque)
  async function registerEntrada(m) {
    const qty = Number(moveQty[m.id])
    if (!qty || qty <= 0) return
    setBusyId(m.id)
    try {
      const received = (Number(m.received_qty) || 0) + qty
      const planned = Number(m.quantity) || 0
      const status = planned > 0 && received >= planned ? 'chegou' : 'parcial'
      const { data, error } = await upsertMaterial({ ...m, received_qty: received, status })
      if (!error && data) {
        const { data: mv } = await createMaterialMovement({
          material_id: m.id, project_id: projectId, type: 'entrada',
          quantity: qty, notes: null, created_by: userId,
        })
        patchList(data)
        setMoveQty(q => ({ ...q, [m.id]: '' }))
        loadMovements()
        if (mv?.id) notifyMaterialMovement(mv.id)
      }
    } finally {
      setBusyId(null)
    }
  }

  // Registra uso/saída do material (consumido no canteiro)
  async function registerSaida(m) {
    const qty = Number(moveQty[m.id])
    if (!qty || qty <= 0) return
    setBusyId(m.id)
    try {
      const used = (Number(m.used_qty) || 0) + qty
      const { data, error } = await upsertMaterial({ ...m, used_qty: used })
      if (!error && data) {
        const { data: mv } = await createMaterialMovement({
          material_id: m.id, project_id: projectId, type: 'saida',
          quantity: qty, notes: 'Uso na obra', created_by: userId,
        })
        patchList(data)
        setMoveQty(q => ({ ...q, [m.id]: '' }))
        loadMovements()
        if (mv?.id) notifyMaterialMovement(mv.id)
      }
    } finally {
      setBusyId(null)
    }
  }

  const materialNameById = useMemo(() => Object.fromEntries(materials.map(m => [m.id, m.name])), [materials])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, fontFamily: FONT_BODY }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 22, color: C.black, letterSpacing: '0.02em' }}>
            ALMOXARIFADO
          </div>
          <div style={{ fontSize: 13, color: C.gray500 }}>
            Controle de materiais da obra — entrada, saída/uso e alertas de estoque.
          </div>
        </div>
        <Btn icon={showForm ? 'minus' : 'plus'} onClick={() => setShowForm(s => !s)}>
          {showForm ? 'Fechar' : 'Novo material'}
        </Btn>
      </div>

      {/* KPIs */}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <KPI label="Materiais" val={materials.length} />
        <KPI label="Atrasados" val={alerts.atrasados.length} accent={alerts.atrasados.length > 0} />
        <KPI label="A chegar (2 sem.)" val={alerts.aChegar.length} />
        <KPI label="Estoque baixo" val={alerts.estoqueBaixo.length} />
        <KPI label="Sem estoque" val={alerts.semEstoque.length} />
      </div>

      {/* Alertas */}
      {(alerts.atrasados.length > 0 || alerts.semEstoque.length > 0 || alerts.estoqueBaixo.length > 0) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {alerts.semEstoque.length > 0 && (
            <Alert type="error">
              <strong>Estoque zerado:</strong> {alerts.semEstoque.map(m => m.name).join(', ')}.
            </Alert>
          )}
          {alerts.atrasados.length > 0 && (
            <Alert type="warning">
              <strong>Entrega atrasada:</strong> {alerts.atrasados.map(m => m.name).join(', ')}.
            </Alert>
          )}
          {alerts.estoqueBaixo.length > 0 && (
            <Alert type="warning">
              <strong>Estoque abaixo de 10%:</strong> {alerts.estoqueBaixo.map(m => m.name).join(', ')}.
            </Alert>
          )}
        </div>
      )}

      {/* Formulário de novo material */}
      {showForm && (
        <div style={{ background: C.white, border: `1px solid ${C.gray200}`, borderRadius: 10, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ flex: 2, minWidth: 180 }}>
              <Label>Material</Label>
              <Input value={name} onChange={e => setName(e.target.value)} placeholder="Ex: Cimento CP-II 50kg" />
            </div>
            <div style={{ flex: 1, minWidth: 140 }}>
              <Label>Grupo</Label>
              <Input value={groupName} onChange={e => setGroupName(e.target.value)} placeholder="Ex: Concreto" />
            </div>
            <div style={{ flex: 1, minWidth: 180 }}>
              <Label>Etapa vinculada</Label>
              <Select value={activityId} onChange={e => setActivityId(e.target.value)}>
                <option value="">Sem etapa (uso geral)</option>
                {activities.filter(a => a.name).map(a => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </Select>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ width: 100 }}>
              <Label>Qtd. prevista</Label>
              <Input type="number" min={0} value={quantity} onChange={e => setQuantity(e.target.value)} />
            </div>
            <div style={{ width: 90 }}>
              <Label>Unidade</Label>
              <Select value={unit} onChange={e => setUnit(e.target.value)}>
                {UNIDADES.map(u => <option key={u} value={u}>{u}</option>)}
              </Select>
            </div>
            <div style={{ flex: 1, minWidth: 180 }}>
              <Label>Responsável</Label>
              <Input value={responsavel} onChange={e => setResponsavel(e.target.value)} placeholder="Quem pediu / fornecedor" />
            </div>
          </div>
          <Btn icon="check" onClick={handleAdd} disabled={saving || !name.trim()} style={{ alignSelf: 'flex-start' }}>
            {saving ? 'Salvando...' : 'Adicionar material'}
          </Btn>
        </div>
      )}

      {/* Filtros */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <Select style={{ width: 220 }} value={filterActivity} onChange={e => setFilterActivity(e.target.value)}>
          <option value="">Todas as etapas</option>
          {activities.filter(a => a.name).map(a => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </Select>
        <Select style={{ width: 180 }} value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          {STATUS_FILTERS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
      </div>

      {/* Lista de materiais */}
      <div style={{ background: C.white, border: `1px solid ${C.gray200}`, borderRadius: 10, overflow: 'hidden' }}>
        {filtered.length === 0 && (
          <div style={{ padding: 24 }}>
            <Empty icon="package" text="Nenhum material cadastrado" />
          </div>
        )}
        {filtered.map((m, idx) => {
          const sm = STATUS_MAT[m.status] || STATUS_MAT.pendente
          const pending = m.status !== 'chegou'
          const planned = Number(m.quantity) || 0
          const received = Number(m.received_qty) || 0
          const used = Number(m.used_qty) || 0
          const saldo = m.saldo ?? Math.max(0, received - used)
          const lowStock = planned > 0 && received > 0 && saldo > 0 && saldo <= planned * 0.1
          const noStock = received > 0 && saldo <= 0
          const act = m.activity_id ? activityById[m.activity_id] : null
          return (
            <div
              key={m.id}
              style={{
                display: 'flex', flexDirection: 'column', gap: 8, padding: '14px 16px',
                borderTop: idx === 0 ? 'none' : `1px solid ${C.gray100}`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <Icon name="package" size={16} color={C.gray500} />
                <div style={{ fontSize: 14, fontWeight: 600, color: C.black }}>{m.name}</div>
                {m.group_name && <Badge label={m.group_name} bg={C.gray100} cor={C.gray700} />}
                {act && <Badge label={act.name} bg={C.orangeLight} cor={C.orange} />}
                <Badge label={sm.label} bg={sm.bg} cor={sm.cor} />
                {noStock && <Badge label="Sem estoque" bg={C.redLight} cor={C.red} />}
                {!noStock && lowStock && <Badge label="Estoque baixo" bg={C.amberLight} cor={C.amber} />}
                <div style={{ flex: 1 }} />
                {pending && (
                  <button
                    onClick={() => confirmArrival(m)}
                    disabled={busyId === m.id}
                    title="Confirmar chegada total prevista"
                    style={{
                      display: 'flex', alignItems: 'center', gap: 4, border: 'none', cursor: 'pointer',
                      background: C.greenLight, color: C.green, borderRadius: 6, padding: '4px 8px',
                      fontSize: 11, fontWeight: 700,
                    }}
                  >
                    <Icon name="check" size={12} color={C.green} /> Chegada total
                  </button>
                )}
                <button onClick={() => startEdit(m)} title="Editar material" style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.gray500 }}>
                  <Icon name="edit" size={14} />
                </button>
                <button onClick={() => handleDelete(m)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.red }}>
                  <Icon name="trash" size={14} />
                </button>
              </div>

              <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 12, color: C.gray500 }}>
                <span>Previsto: <strong style={{ color: C.black }}>{planned} {m.unit}</strong></span>
                <span>Recebido: <strong style={{ color: C.black }}>{received} {m.unit}</strong></span>
                <span>Usado: <strong style={{ color: C.black }}>{used} {m.unit}</strong></span>
                <span>Saldo em obra: <strong style={{ color: noStock ? C.red : lowStock ? C.amber : C.green }}>{saldo} {m.unit}</strong></span>
                {m.responsible_name && <span>Resp.: <strong style={{ color: C.black }}>{m.responsible_name}</strong></span>}
                {m.week && <span>Semana prevista: <strong style={{ color: C.black }}>S{m.week}</strong></span>}
              </div>

              {editingId === m.id ? (
                <div style={{ background: C.gray50 || C.gray100, border: `1px solid ${C.gray200}`, borderRadius: 8, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <div style={{ flex: 2, minWidth: 160 }}>
                      <Label>Material</Label>
                      <Input value={editDraft.name} onChange={e => setEditDraft(d => ({ ...d, name: e.target.value }))} />
                    </div>
                    <div style={{ flex: 1, minWidth: 120 }}>
                      <Label>Grupo</Label>
                      <Input value={editDraft.group_name} onChange={e => setEditDraft(d => ({ ...d, group_name: e.target.value }))} />
                    </div>
                    <div style={{ flex: 1, minWidth: 160 }}>
                      <Label>Etapa vinculada</Label>
                      <Select value={editDraft.activity_id} onChange={e => setEditDraft(d => ({ ...d, activity_id: e.target.value }))}>
                        <option value="">Sem etapa (uso geral)</option>
                        {activities.filter(a => a.name).map(a => (
                          <option key={a.id} value={a.id}>{a.name}</option>
                        ))}
                      </Select>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <div style={{ width: 100 }}>
                      <Label>Qtd. prevista</Label>
                      <Input type="number" min={0} value={editDraft.quantity} onChange={e => setEditDraft(d => ({ ...d, quantity: e.target.value }))} />
                    </div>
                    <div style={{ width: 90 }}>
                      <Label>Unidade</Label>
                      <Select value={editDraft.unit} onChange={e => setEditDraft(d => ({ ...d, unit: e.target.value }))}>
                        {UNIDADES.map(u => <option key={u} value={u}>{u}</option>)}
                      </Select>
                    </div>
                    <div style={{ flex: 1, minWidth: 160 }}>
                      <Label>Responsável</Label>
                      <Input value={editDraft.responsible_name} onChange={e => setEditDraft(d => ({ ...d, responsible_name: e.target.value }))} />
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <Btn size="sm" icon="check" disabled={savingEdit || !editDraft.name?.trim()} onClick={() => saveEdit(m)} style={{ flex: 1 }}>
                      {savingEdit ? 'Salvando...' : 'Salvar edição'}
                    </Btn>
                    <Btn size="sm" variant="ghost" onClick={cancelEdit} style={{ flex: 1 }}>
                      Cancelar
                    </Btn>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <Input
                    style={{ width: 90 }}
                    type="number"
                    min={0}
                    placeholder="Qtd"
                    value={moveQty[m.id] || ''}
                    onChange={e => setMoveQty(q => ({ ...q, [m.id]: e.target.value }))}
                  />
                  <div style={{ display: 'flex', gap: 8 }}>
                    <Btn size="sm" variant="success" icon="download" disabled={busyId === m.id} onClick={() => registerEntrada(m)} style={{ flex: 1 }}>
                      Registrar entrada
                    </Btn>
                    <Btn size="sm" variant="danger" icon="upload" disabled={busyId === m.id} onClick={() => registerSaida(m)} style={{ flex: 1 }}>
                      Registrar uso / saída
                    </Btn>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Histórico de movimentações */}
      <div style={{ background: C.white, border: `1px solid ${C.gray200}`, borderRadius: 10, overflow: 'hidden' }}>
        <button
          onClick={() => setShowHistory(s => !s)}
          style={{
            width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '14px 16px', background: 'none', border: 'none', cursor: 'pointer',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="clock" size={15} color={C.gray700} />
            <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 14, color: C.black }}>
              Histórico de movimentações
            </span>
          </div>
          <Icon name={showHistory ? 'minus' : 'plus'} size={15} color={C.gray500} />
        </button>
        {showHistory && (
          <div style={{ borderTop: `1px solid ${C.gray200}`, maxHeight: 420, overflowY: 'auto' }}>
            {movements === null && <div style={{ padding: 24, display: 'flex', justifyContent: 'center' }}><Spinner /></div>}
            {movements && movements.length === 0 && (
              <div style={{ padding: 24 }}><Empty icon="clock" text="Nenhuma movimentação registrada" /></div>
            )}
            {movements && movements.map(mv => {
              const cfg = MOVE_CFG[mv.type] || MOVE_CFG.entrada
              return (
                <div key={mv.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', borderTop: `1px solid ${C.gray100}` }}>
                  <Icon name={cfg.icon} size={14} color={cfg.cor} />
                  <Badge label={cfg.label} bg={cfg.bg} cor={cfg.cor} />
                  <div style={{ flex: 1, fontSize: 13, color: C.black }}>
                    {materialNameById[mv.material_id] || 'Material removido'} — {mv.quantity}
                  </div>
                  <div style={{ fontSize: 11, color: C.gray400, textAlign: 'right' }}>
                    {mv.profiles?.name || mv.profiles?.email || 'Usuário'}
                    <br />
                    {new Date(mv.created_at).toLocaleString('pt-BR')}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
