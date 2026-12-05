import { useState, useEffect, useMemo } from 'react'
import { C, FONT_BODY, FONT_DISPLAY } from '../tokens'
import {
  visuobra, signInVisuObra, signOutVisuObra, getVisuSession,
  fetchVisuObras, fetchVisuPhotos, getVisuPhotoUrl,
} from '../lib/visuobra'
import { updateProject, fetchVisuAnalyses } from '../lib/supabase'
import { Btn, Spinner, Alert, Icon } from '../components/ui'

// Ícone da Lea (assistente IA da Leonette Engenharia) usado no lugar do emoji 🤖
const LEA_ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACgAAAAqCAYAAADBNhlmAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAAEnQAABJ0Ad5mH3gAAARWSURBVFhH7ZZLKHR9HMe/GDFzxmWhCMMkKRSDRi6zcC8KuS6JjbKwJGWJURpZIgvZmBijKBERym3hnp1BCdNsqGEo+b2L9330nN/MmQt6XovnU6fmfL+/c/p0Ouc/f7+bmxvCD8aPiH60oD8Pfhp/Bb/KX8Gv8uMFv7TM3N/f4+TkBHd3d7BarVAqlYiKioJKpYJGo0FgYCC/xHfIR56enqinp4fUajXJ5XISBIESExOpoKCAMjMzKTIykuRyOYWEhFBpaSnt7e3xW/iET4Lr6+uUkJBAKpWKBgYGqLKykhYWFvgY6XQ6GhoaooaGBlIoFNTR0UEOh4OPeYXXguPj4yQIAnV3d5PdbiciopaWFlpcXOSjVFhYSOfn50REtLW1RSkpKaTT6chqtfJRj3j1kUxNTaGzsxPT09Po7++HIAh8RBKdToft7W2Eh4ejvLwcz8/PfMQtHgXPzs7Q3t6OwcFBVFRU8NorwsLCYDQa8fLygra2Nl67xaNgR0cHSkpK0NrayiufEAQBk5OTMJvN2Nra4rUkbgV3dnawv78PvV7Pq0+RlZWFuro6GAwGXkniVtBgMKCmpgaJiYm8+jRdXV1YWVnB6ekpr1wiKehwOLC0tITGxkZefYnU1FQkJydjbm6OVy6RFDw5OQERITc3l1dfRqvV4ujoiMcukRS0WCyIjY1FREQEr76MVquFxWLhsUskBW02G9RqNY+/BbVaDZvNxmOXuBVUKpU8/haUSiUeHh7gzT5FtJsZHR2F2WwGAFxcXOD29vb32W8nLy8PAQEBCA0NxfDwMGJiYviIWFCn0+Hw8FA88YeYn59HcXExj8WCj4+POD4+/ij1ej02NjY+zr+TsbExxMXFAQBCQ0Oh0Wj4CMAFOTk5OV4vqL5iNBpRWVnJYyckPxIAsFqtPAIAFBUV4eDgAJubm0hPT+c1+vr6cH19jZGREchkMl4Dbu7tBNt+iQgPDyeFQuF07O/vf8zMzMyIOo1GI7pHdXW10/UKhYJ6e3tFc1K4fYLx8fE8AgAEBQV9/FYoFKKO7xWDg4NF579IS0vjkUs+JfgduFpSXOFWsLS0lEcAgPf3d5e/8e8rIzrnPQBERUUhIyODxy5xKyi1g/79j/7g4EDUXV5e4vHxEQDw9vaGs7MzUQ8AZWVl8PPz47FL3C4zANDU1ITZ2VlRJpPJUF1dDbvdjuXlZVGH/55QVVWVVldXnTYF/v7+2N3dRWpqqiiXwqOgxWJBdnY2HA4Hrz5FW1sbhoaGeCyJR0EAMJlMaG5u5rHPpKWlYW1tDXK5nFeSuH0Hf1FfX4+uri4e+0R8fDxMJpNPcoCHhZozMTFBSqXSadH1dOTn55PNZuO38wqfBImIzs/PqampiQRBcBLhR1JSEo2Pj9Pr6yu/jdd49Q664ubmBmazGUtLS7i6usLd3R1CQkIQHR0NjUaD2tpaFBcXIyAggF/qE58W/FN49ZH8n/x4wX8ANssnbwYszxQAAAAASUVORK5CYII='

// Cor/label por nível de confiança da análise do Fiscal Bot (IA)
const CONFIANCA_CFG = {
  alta:  { cor: C.green,   label: 'Confiança alta'  },
  media: { cor: C.amber,   label: 'Confiança média' },
  baixa: { cor: C.gray400, label: 'Confiança baixa' },
}

// ─── Badge do Fiscal Bot sobre a miniatura da foto ───────────────────────────
function FiscalBadge({ analysis }) {
  if (!analysis) return null
  const cfg = CONFIANCA_CFG[analysis.confianca] || CONFIANCA_CFG.baixa
  return (
    <div style={{
      position: 'absolute', top: 6, left: 6, right: 6,
      display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap',
    }}>
      {analysis.pct_estimado !== null && analysis.pct_estimado !== undefined && (
        <span style={{
          fontSize: 10, fontWeight: 700, color: '#fff', background: cfg.cor,
          padding: '2px 7px', borderRadius: 10, fontFamily: FONT_BODY,
          boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
          display: 'inline-flex', alignItems: 'center', gap: 3,
        }}>
          <img src={LEA_ICON} alt="" style={{ width: 10, height: 11, display: 'block' }} />
          {analysis.pct_estimado}%
        </span>
      )}
      {analysis.stagnation_alert && (
        <span style={{
          fontSize: 10, fontWeight: 700, color: '#fff', background: C.red,
          padding: '2px 7px', borderRadius: 10, fontFamily: FONT_BODY,
          boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
        }}>
          ⚠️ Parado
        </span>
      )}
    </div>
  )
}

// ─── Bloco de análise do Fiscal Bot dentro do Lightbox ───────────────────────
function FiscalAnalysisBlock({ analysis }) {
  if (!analysis) return null
  const cfg = CONFIANCA_CFG[analysis.confianca] || CONFIANCA_CFG.baixa

  return (
    <div style={{
      marginTop: 14, textAlign: 'left', background: 'rgba(255,255,255,0.06)',
      border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10,
      padding: '12px 14px', color: '#d1d5db', fontFamily: FONT_BODY, fontSize: 12.5,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
        <span style={{
          fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 12, color: '#fff',
          letterSpacing: '0.04em', display: 'inline-flex', alignItems: 'center', gap: 6,
        }}>
          <img src={LEA_ICON} alt="" style={{ width: 13, height: 14, display: 'block' }} />
          FISCAL BOT (IA)
        </span>
        {analysis.pct_estimado !== null && analysis.pct_estimado !== undefined && (
          <span style={{ fontSize: 11, fontWeight: 700, color: cfg.cor }}>
            {analysis.pct_estimado}% da atividade
          </span>
        )}
        <span style={{ fontSize: 10.5, color: cfg.cor }}>{cfg.label}</span>
        {analysis.stagnation_alert && (
          <span style={{ fontSize: 10.5, color: C.red, fontWeight: 700 }}>⚠️ sem avanço recente</span>
        )}
      </div>

      {(analysis.etapa || analysis.sub_etapa) && (
        <div style={{ marginBottom: 6 }}>
          <strong style={{ color: '#fff' }}>{analysis.etapa}</strong>
          {analysis.sub_etapa && <span> · {analysis.sub_etapa}</span>}
        </div>
      )}

      {analysis.observacoes && <div style={{ marginBottom: 6 }}>{analysis.observacoes}</div>}

      {Array.isArray(analysis.alertas) && analysis.alertas.length > 0 && (
        <div style={{ marginTop: 6 }}>
          {analysis.alertas.map((a, i) => (
            <div key={i} style={{ color: '#fca5a5', fontSize: 11.5, marginBottom: 2 }}>⚠️ {a}</div>
          ))}
        </div>
      )}

      {Array.isArray(analysis.atividades_visiveis) && analysis.atividades_visiveis.length > 0 && (
        <div style={{ marginTop: 6, fontSize: 11, color: '#9ca3af' }}>
          {analysis.atividades_visiveis.join(' · ')}
        </div>
      )}
    </div>
  )
}

// ─── Lightbox ────────────────────────────────────────────────────────────────
function Lightbox({ photos, index, onClose, onNav, analysisByUrl }) {
  useEffect(() => {
    const h = (e) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') onNav(1)
      if (e.key === 'ArrowLeft') onNav(-1)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose, onNav])

  const photo = photos[index]
  if (!photo) return null
  const url = getVisuPhotoUrl(photo.image_path)
  const analysis = analysisByUrl?.get(url)

  return (
    <div onClick={onClose} style={{
      position: 'fixed', inset: 0, zIndex: 1000,
      background: 'rgba(0,0,0,0.93)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
      overflowY: 'auto',
    }}>
      {index > 0 && (
        <button onClick={(e) => { e.stopPropagation(); onNav(-1) }} style={{
          position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)',
          background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)',
          borderRadius: '50%', width: 44, height: 44,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          cursor: 'pointer', color: '#fff', fontSize: 22,
        }}>‹</button>
      )}
      <div onClick={(e) => e.stopPropagation()} style={{ maxWidth: '90vw', maxHeight: '90vh', textAlign: 'center' }}>
        <img src={url} alt={photo.titulo || ''} style={{
          maxWidth: '100%', maxHeight: '70vh', borderRadius: 10,
          objectFit: 'contain', boxShadow: '0 8px 40px rgba(0,0,0,0.6)',
        }} />
        {(photo.titulo || photo.descricao) && (
          <div style={{ marginTop: 10, color: '#d1d5db', fontFamily: FONT_BODY, fontSize: 13 }}>
            {photo.titulo && <strong style={{ display: 'block' }}>{photo.titulo}</strong>}
            {photo.descricao && <span>{photo.descricao}</span>}
          </div>
        )}
        {photo.data_ref && (
          <div style={{ color: '#6b7280', fontSize: 11, marginTop: 4 }}>
            {new Date(photo.data_ref).toLocaleDateString('pt-BR')}
            {' · '}{index + 1}/{photos.length}
          </div>
        )}
        <FiscalAnalysisBlock analysis={analysis} />
      </div>
      {index < photos.length - 1 && (
        <button onClick={(e) => { e.stopPropagation(); onNav(1) }} style={{
          position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)',
          background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)',
          borderRadius: '50%', width: 44, height: 44,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          cursor: 'pointer', color: '#fff', fontSize: 22,
        }}>›</button>
      )}
      <button onClick={onClose} style={{
        position: 'absolute', top: 16, right: 16,
        background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)',
        borderRadius: '50%', width: 36, height: 36,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        cursor: 'pointer', color: '#fff', fontSize: 18,
      }}>✕</button>
    </div>
  )
}

// ─── Login Form ──────────────────────────────────────────────────────────────
function LoginForm({ onLogin }) {
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    const { data, error: err } = await signInVisuObra(email, password)
    setLoading(false)
    if (err) { setError(err.message || 'E-mail ou senha incorretos. Verifique suas credenciais do VisuObra.'); return }
    if (!data?.user) { setError('Sessão não iniciada. Tente novamente.'); return }
    onLogin(data.user)
  }

  return (
    <div style={{
      maxWidth: 360, margin: '0 auto', padding: '40px 24px',
      background: C.white, border: `1px solid ${C.gray200}`,
      borderRadius: 16, textAlign: 'center',
    }}>
      {/* Logo VisuObra */}
      <div style={{
        width: 56, height: 56, borderRadius: 14,
        background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        margin: '0 auto 16px', fontSize: 28,
      }}>📸</div>

      <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 18, color: C.black, marginBottom: 4 }}>
        Conectar ao VisuObra
      </div>
      <div style={{ fontSize: 13, color: C.gray500, marginBottom: 24 }}>
        Entre com sua conta <strong>visuobra.eng.br</strong>
      </div>

      {error && <Alert type="error" style={{ marginBottom: 16 }}>{error}</Alert>}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input
          type="email" placeholder="E-mail do VisuObra" required
          value={email} onChange={(e) => setEmail(e.target.value)}
          style={{
            padding: '10px 14px', border: `1px solid ${C.gray200}`,
            borderRadius: 8, fontFamily: FONT_BODY, fontSize: 14,
            background: C.white, color: C.black,
          }}
        />
        <input
          type="password" placeholder="Senha" required
          value={password} onChange={(e) => setPassword(e.target.value)}
          style={{
            padding: '10px 14px', border: `1px solid ${C.gray200}`,
            borderRadius: 8, fontFamily: FONT_BODY, fontSize: 14,
            background: C.white, color: C.black,
          }}
        />
        <Btn type="submit" variant="primary" disabled={loading} style={{ marginTop: 4 }}>
          {loading ? 'Entrando...' : 'Entrar no VisuObra'}
        </Btn>
      </form>
    </div>
  )
}

// ─── Obra Picker ──────────────────────────────────────────────────────────────
function ObraPicker({ userId, currentObraId, onSelect, onLogout }) {
  const [obras, setObras]   = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchVisuObras(userId).then(({ data }) => {
      setObras(data || [])
      setLoading(false)
    })
  }, [userId])

  if (loading) return <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Spinner /></div>

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
        <div>
          <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 16, color: C.black }}>
            Selecione a obra do VisuObra
          </div>
          <div style={{ fontSize: 12, color: C.gray500, marginTop: 2 }}>
            {obras.length} obra{obras.length !== 1 ? 's' : ''} encontrada{obras.length !== 1 ? 's' : ''}
          </div>
        </div>
        <button onClick={onLogout} style={{
          background: 'none', border: `1px solid ${C.gray200}`, borderRadius: 8,
          padding: '6px 12px', cursor: 'pointer', fontSize: 12, color: C.gray500,
          fontFamily: FONT_BODY,
        }}>Sair do VisuObra</button>
      </div>

      {obras.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '40px 24px', color: C.gray400 }}>
          Nenhuma obra encontrada no VisuObra.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {obras.map(obra => {
            const selected = obra.id === currentObraId
            return (
              <div
                key={obra.id}
                onClick={() => onSelect(obra)}
                style={{
                  padding: '14px 16px', borderRadius: 10, cursor: 'pointer',
                  border: `2px solid ${selected ? C.orange : C.gray200}`,
                  background: selected ? C.amberLight : C.white,
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  transition: 'all 0.15s',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14, color: C.black }}>{obra.nome}</div>
                  <div style={{ fontSize: 12, color: C.gray500, marginTop: 2 }}>
                    {[obra.cidade, obra.uf].filter(Boolean).join(' · ')}
                    {obra.cliente && ` · ${obra.cliente}`}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{
                    fontSize: 11, fontWeight: 600,
                    color: obra.status === 'Em andamento' ? '#22c55e' : C.gray500,
                    background: obra.status === 'Em andamento' ? 'rgba(34,197,94,0.1)' : C.gray100,
                    padding: '2px 8px', borderRadius: 10,
                  }}>{obra.status || 'Em andamento'}</span>
                  {selected && <span style={{ color: C.orange, fontSize: 18 }}>✓</span>}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ─── Photo Gallery ────────────────────────────────────────────────────────────
function PhotoGallery({ obraId, obraName, onChangeObra, projectId }) {
  const [photos, setPhotos]       = useState([])
  const [loading, setLoading]     = useState(true)
  const [lightboxIdx, setLightboxIdx] = useState(null)
  const [analyses, setAnalyses]   = useState([])

  useEffect(() => {
    if (!obraId) return
    setLoading(true)
    fetchVisuPhotos(obraId).then(({ data }) => {
      setPhotos(data || [])
      setLoading(false)
    })
  }, [obraId])

  // Análises do Fiscal Bot (IA) geradas automaticamente a partir dessas fotos
  useEffect(() => {
    if (!projectId) return
    fetchVisuAnalyses(projectId).then(({ data }) => setAnalyses(data || []))
  }, [projectId])

  // Mapa foto_url → análise mais recente daquela foto
  const analysisByUrl = useMemo(() => {
    const map = new Map()
    for (const a of analyses) {
      if (a.photo_url && !map.has(a.photo_url)) map.set(a.photo_url, a)
    }
    return map
  }, [analyses])

  // Atividades com alerta de estagnação, pela análise mais recente de cada uma
  const stagnationAlerts = useMemo(() => {
    const seen = new Map()
    for (const a of analyses) {
      if (!a.activity_id || seen.has(a.activity_id)) continue
      seen.set(a.activity_id, a)
    }
    return [...seen.values()].filter(a => a.stagnation_alert)
  }, [analyses])

  const lastAnalysis = analyses[0]

  if (loading) return <div style={{ display: 'flex', justifyContent: 'center', padding: 48 }}><Spinner /></div>

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 18, color: C.black }}>
            📸 {obraName}
          </div>
          <div style={{ fontSize: 12, color: C.gray500, marginTop: 3 }}>
            {photos.length} foto{photos.length !== 1 ? 's' : ''} via VisuObra
            {analyses.length > 0 && ` · ${analyses.length} analisada${analyses.length !== 1 ? 's' : ''} pelo Fiscal Bot`}
          </div>
        </div>
        <button onClick={onChangeObra} style={{
          background: 'none', border: `1px solid ${C.gray200}`, borderRadius: 8,
          padding: '7px 14px', cursor: 'pointer', fontSize: 12, color: C.gray500,
          fontFamily: FONT_BODY, display: 'flex', alignItems: 'center', gap: 6,
        }}>
          🔄 Trocar obra
        </button>
      </div>

      {/* Resumo do Fiscal Bot (IA) */}
      {lastAnalysis && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
          padding: '10px 14px', borderRadius: 10, marginBottom: 14,
          background: 'linear-gradient(90deg, #1a1a2e, #16213e)',
        }}>
          <img src={LEA_ICON} alt="" style={{ width: 16, height: 17, display: 'block' }} />
          <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 12, color: '#fff', letterSpacing: '0.06em' }}>
            FISCAL BOT
          </span>
          <span style={{ fontSize: 12, color: '#d1d5db' }}>
            última leitura {new Date(lastAnalysis.created_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
            {lastAnalysis.etapa && ` · ${lastAnalysis.etapa}`}
            {lastAnalysis.pct_estimado !== null && lastAnalysis.pct_estimado !== undefined && ` · ${lastAnalysis.pct_estimado}%`}
          </span>
        </div>
      )}

      {stagnationAlerts.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <Alert type="warning">
            {stagnationAlerts.length === 1
              ? 'O Fiscal Bot detectou uma atividade sem avanço visível nas últimas fotos analisadas.'
              : `O Fiscal Bot detectou ${stagnationAlerts.length} atividades sem avanço visível nas últimas fotos analisadas.`}
          </Alert>
        </div>
      )}

      {photos.length === 0 ? (
        <div style={{
          textAlign: 'center', padding: '48px 24px', color: C.gray400,
          border: `1px dashed ${C.gray200}`, borderRadius: 12, fontFamily: FONT_BODY,
        }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>📷</div>
          Nenhuma foto registrada nesta obra no VisuObra.
        </div>
      ) : (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
          gap: 10,
        }}>
          {photos.map((photo, idx) => {
            const url = getVisuPhotoUrl(photo.image_path)
            const analysis = analysisByUrl.get(url)
            return (
              <div
                key={photo.id}
                onClick={() => setLightboxIdx(idx)}
                style={{
                  position: 'relative',
                  aspectRatio: '4/3', borderRadius: 8, overflow: 'hidden',
                  cursor: 'pointer', background: C.gray100,
                  transition: 'transform 0.15s',
                }}
                onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.03)'}
                onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
              >
                <img
                  src={url}
                  alt={photo.titulo || ''}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  loading="lazy"
                />
                <FiscalBadge analysis={analysis} />
              </div>
            )
          })}
        </div>
      )}

      {lightboxIdx !== null && (
        <Lightbox
          photos={photos}
          index={lightboxIdx}
          onClose={() => setLightboxIdx(null)}
          onNav={(d) => setLightboxIdx(i => Math.max(0, Math.min(photos.length - 1, i + d)))}
          analysisByUrl={analysisByUrl}
        />
      )}
    </div>
  )
}

// ─── Main VisuObra Component ──────────────────────────────────────────────────
export default function VisuObra({ project, onProjectUpdate }) {
  const [visuUser, setVisuUser]     = useState(null)         // user logado no VisuObra
  const [phase, setPhase]           = useState('checking')   // checking | login | pick | gallery
  const [selectedObra, setSelectedObra] = useState(null)     // { id, nome, ... }
  const [saving, setSaving]         = useState(false)

  // Check se já há sessão VisuObra salva
  useEffect(() => {
    getVisuSession().then(({ data: { session } }) => {
      if (session?.user) {
        setVisuUser(session.user)
        setPhase(project?.visuobra_obra_id ? 'gallery' : 'pick')
      } else {
        setPhase('login')
      }
    })
  }, [])

  // Quando project.visuobra_obra_id muda, vai pro gallery se logado
  useEffect(() => {
    if (visuUser && project?.visuobra_obra_id) {
      setPhase('gallery')
    }
  }, [project?.visuobra_obra_id, visuUser])

  const handleLogin = (user) => {
    setVisuUser(user)
    setPhase(project?.visuobra_obra_id ? 'gallery' : 'pick')
  }

  const handleLogout = async () => {
    await signOutVisuObra()
    setVisuUser(null)
    setPhase('login')
  }

  const handleSelectObra = async (obra) => {
    setSaving(true)
    await updateProject(project.id, { visuobra_obra_id: obra.id })
    setSaving(false)
    setSelectedObra(obra)
    if (onProjectUpdate) onProjectUpdate({ ...project, visuobra_obra_id: obra.id })
    setPhase('gallery')
  }

  if (phase === 'checking') return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: 48 }}><Spinner /></div>
  )

  return (
    <div style={{ fontFamily: FONT_BODY }}>
      {/* Badge VisuObra */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 24 }}>
        <div style={{
          padding: '4px 14px', borderRadius: 20,
          background: 'linear-gradient(90deg, #1a1a2e, #16213e)',
          display: 'flex', alignItems: 'center', gap: 8,
        }}>
          <span style={{ fontSize: 14 }}>📸</span>
          <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 12, color: '#fff', letterSpacing: '0.08em' }}>
            VISUOBRA
          </span>
        </div>
        {visuUser && (
          <span style={{ fontSize: 12, color: C.gray500 }}>
            Conectado como <strong style={{ color: C.black }}>{visuUser.email}</strong>
          </span>
        )}
        {saving && <span style={{ fontSize: 12, color: C.orange }}>Salvando…</span>}
      </div>

      {phase === 'login' && <LoginForm onLogin={handleLogin} />}

      {phase === 'pick' && visuUser && (
        <ObraPicker
          userId={visuUser.id}
          currentObraId={project?.visuobra_obra_id}
          onSelect={handleSelectObra}
          onLogout={handleLogout}
        />
      )}

      {phase === 'gallery' && project?.visuobra_obra_id && (
        <PhotoGallery
          obraId={project.visuobra_obra_id}
          obraName={selectedObra?.nome || `Obra #${project.visuobra_obra_id}`}
          onChangeObra={() => setPhase('pick')}
          projectId={project.id}
        />
      )}
    </div>
  )
}
