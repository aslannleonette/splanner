import { useState, useEffect } from 'react'
import { C, FONT_BODY, FONT_DISPLAY } from '../tokens'
import { Spinner } from '../components/ui'
import { supabase, fetchVisuAnalyses } from '../lib/supabase'
import useIsMobile from '../hooks/useIsMobile'

// ─── Ícone de robô (Fiscal Bot) em SVG inline ────────────────────────────────
// Usa currentColor, então herda a cor do texto ao redor e se adapta sozinho
// entre tema claro/escuro — mesmo desenho usado na aba VisuObra.
export function RobotIcon({ size = 14, style = {} }) {
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24" fill="none"
      style={{ display: 'block', flexShrink: 0, ...style }}
      aria-hidden="true"
    >
      <circle cx="5.5" cy="3.2" r="1.3" fill="currentColor" />
      <circle cx="18.5" cy="3.2" r="1.3" fill="currentColor" />
      <line x1="5.5" y1="4.5" x2="5.5" y2="7.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <line x1="18.5" y1="4.5" x2="18.5" y2="7.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <rect x="2.3" y="6.5" width="19.4" height="16.3" rx="5" stroke="currentColor" strokeWidth="1.9" />
      <rect x="5.6" y="10" width="12.8" height="7.4" rx="3.3" fill="currentColor" />
      <rect x="8.9" y="11.6" width="1.9" height="4.2" rx="0.95" fill="white" />
      <rect x="13.2" y="11.6" width="1.9" height="4.2" rx="0.95" fill="white" />
      <rect x="9.3" y="18.8" width="5.4" height="2" rx="1" fill="currentColor" />
    </svg>
  )
}

const CONFIANCA_CFG = {
  alta:  { cor: C.green,   label: 'alta'  },
  media: { cor: C.amber,   label: 'média' },
  baixa: { cor: C.gray400, label: 'baixa' },
}

function formatEtapa(a) {
  if (!a.etapa) return null
  return a.sub_etapa ? `${a.etapa} · ${a.sub_etapa}` : a.etapa
}

// ─── Hook: carrega o histórico de análises do projeto e mantém a lista ───────
// atualizada em tempo real via Supabase Realtime (nova foto analisada → entra
// no topo da lista sozinha, sem precisar recarregar a página).
export function useFiscalBotAnalyses(projectId, { limit = 100 } = {}) {
  const [analyses, setAnalyses] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!projectId) { setAnalyses([]); setLoading(false); return }
    let active = true
    setLoading(true)

    fetchVisuAnalyses(projectId, limit).then(({ data }) => {
      if (active) { setAnalyses(data || []); setLoading(false) }
    })

    const channel = supabase
      .channel(`visu-analyses-${projectId}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'visu_analyses',
        filter: `project_id=eq.${projectId}`,
      }, (payload) => {
        setAnalyses(prev => [payload.new, ...prev])
      })
      .subscribe()

    return () => {
      active = false
      supabase.removeChannel(channel)
    }
  }, [projectId, limit])

  return { analyses, loading }
}

// ─── Uma linha da narração — somente texto, sem foto ─────────────────────────
export function FiscalBotEntry({ a, dark = false }) {
  const cfg = CONFIANCA_CFG[a.confianca] || CONFIANCA_CFG.baixa
  const hora = new Date(a.created_at).toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  })
  const textCor = dark ? '#d1d5db' : C.gray500
  const titleCor = dark ? '#fff' : C.black
  const mutedCor = dark ? '#9ca3af' : C.gray400
  const alertCor = dark ? '#fca5a5' : C.red

  return (
    <div style={{
      padding: '10px 0',
      borderBottom: dark ? '1px solid rgba(255,255,255,0.08)' : `1px solid ${C.gray100}`,
      fontSize: 12.5, fontFamily: FONT_BODY,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3, flexWrap: 'wrap' }}>
        <span style={{ color: mutedCor, fontSize: 11 }}>{hora}</span>
        {formatEtapa(a) && <span style={{ color: titleCor, fontWeight: 700 }}>{formatEtapa(a)}</span>}
        {a.pct_estimado !== null && a.pct_estimado !== undefined && (
          <span style={{ color: cfg.cor, fontWeight: 700 }}>{a.pct_estimado}%</span>
        )}
        <span style={{ color: mutedCor, fontSize: 10.5 }}>confiança {cfg.label}</span>
      </div>
      {a.observacoes && <div style={{ color: textCor, marginBottom: 3 }}>{a.observacoes}</div>}
      {Array.isArray(a.alertas) && a.alertas.map((al, i) => (
        <div key={i} style={{ color: alertCor, fontSize: 11.5 }}>⚠️ {al}</div>
      ))}
      {a.stagnation_alert && (
        <div style={{ color: alertCor, fontSize: 11.5 }}>⚠️ sem avanço visível recente</div>
      )}
    </div>
  )
}

// ─── Painel flutuante acionado pelo FAB — narração ao vivo, só texto ─────────
// No desktop é um cartão flutuante ancorado no canto inferior direito; no
// mobile vira uma gaveta (bottom sheet) que sobe de baixo pra cima, cobrindo
// parte da tela, com puxador no topo — padrão mobile, não um card flutuante.
export function FiscalBotLivePanel({ projectId, onClose }) {
  const { analyses, loading } = useFiscalBotAnalyses(projectId, { limit: 60 })
  const isMobile = useIsMobile()

  const content = (
    <>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: isMobile ? '4px 16px 12px' : '12px 14px', borderBottom: '1px solid rgba(255,255,255,0.1)',
        flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <RobotIcon size={16} style={{ color: '#fff' }} />
          <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 12.5, color: '#fff', letterSpacing: '0.05em' }}>
            FISCAL BOT · AO VIVO
          </span>
        </div>
        <button
          onClick={onClose}
          title="Fechar"
          style={{ background: 'none', border: 'none', color: '#9ca3af', cursor: 'pointer', fontSize: 16, lineHeight: 1, padding: 4 }}
        >✕</button>
      </div>
      <div style={{ padding: '2px 14px 16px', overflowY: 'auto', flex: 1 }}>
        {loading ? (
          <div style={{ padding: '24px 0', textAlign: 'center', color: '#9ca3af', fontSize: 12 }}>Carregando…</div>
        ) : analyses.length === 0 ? (
          <div style={{ padding: '24px 0', textAlign: 'center', color: '#9ca3af', fontSize: 12, lineHeight: 1.5 }}>
            Nenhuma leitura ainda.<br />Assim que uma foto for analisada no VisuObra, a narração aparece aqui.
          </div>
        ) : (
          analyses.map(a => <FiscalBotEntry key={a.id} a={a} dark />)
        )}
      </div>
    </>
  )

  if (isMobile) {
    return (
      <>
        {/* Backdrop — clicar fora fecha a gaveta */}
        <div
          onClick={onClose}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 199 }}
        />
        <div style={{
          position: 'fixed',
          left: 0, right: 0, bottom: 0,
          maxHeight: '75vh',
          background: 'linear-gradient(180deg, #1a1a2e, #16213e)',
          borderTopLeftRadius: 18, borderTopRightRadius: 18,
          boxShadow: '0 -8px 32px rgba(0,0,0,0.45)',
          zIndex: 200,
          display: 'flex', flexDirection: 'column',
          overflow: 'hidden',
          animation: 'fiscalbot-sheet-up 0.22s ease-out',
        }}>
          {/* Puxador */}
          <div style={{ display: 'flex', justifyContent: 'center', padding: '8px 0 2px' }}>
            <div style={{ width: 36, height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.25)' }} />
          </div>
          {content}
        </div>
        <style>{`
          @keyframes fiscalbot-sheet-up {
            from { transform: translateY(100%); }
            to { transform: translateY(0); }
          }
        `}</style>
      </>
    )
  }

  return (
    <div style={{
      position: 'fixed',
      bottom: 24, right: 24,
      width: 340, maxWidth: 'calc(100vw - 32px)',
      maxHeight: '68vh',
      background: 'linear-gradient(180deg, #1a1a2e, #16213e)',
      borderRadius: 14,
      boxShadow: '0 12px 40px rgba(0,0,0,0.45)',
      zIndex: 200,
      display: 'flex', flexDirection: 'column',
      overflow: 'hidden',
      border: '1px solid rgba(255,255,255,0.08)',
    }}>
      {content}
    </div>
  )
}

// ─── Seção da aba Relatórios — o mesmo log, gravado e consultável ────────────
// Esta é a "memória" permanente da narração: tudo que aparece no painel ao
// vivo já está salvo na tabela visu_analyses, então aqui é só uma consulta
// visual do histórico completo (texto, sem fotos).
export function FiscalBotReportSection({ projectId }) {
  const { analyses, loading } = useFiscalBotAnalyses(projectId, { limit: 300 })
  if (!projectId) return null

  return (
    <div style={{ marginBottom: 32 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <RobotIcon size={16} style={{ color: C.black }} />
          <div style={{
            fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 16, color: C.black, letterSpacing: '0.03em',
          }}>
            LOG DO FISCAL BOT (IA)
          </div>
        </div>
        {loading ? <Spinner /> : (
          <span style={{
            fontSize: 11, color: C.gray500, background: C.gray100,
            padding: '2px 8px', borderRadius: 10, fontWeight: 600,
          }}>
            {analyses.length}
          </span>
        )}
      </div>

      {analyses.length === 0 && !loading ? (
        <div style={{
          background: C.white, border: `2px dashed ${C.gray200}`, borderRadius: 10,
          padding: '32px 24px', textAlign: 'center',
        }}>
          <div style={{ fontSize: 14, color: C.gray500 }}>Nenhuma leitura registrada ainda.</div>
          <div style={{ fontSize: 12, color: C.gray400, marginTop: 4 }}>
            Toda foto analisada automaticamente no VisuObra fica registrada aqui, em ordem cronológica.
          </div>
        </div>
      ) : (
        <div style={{
          background: C.white, border: `1px solid ${C.gray200}`, borderRadius: 10,
          padding: '4px 20px', maxHeight: 460, overflowY: 'auto',
        }}>
          {analyses.map(a => <FiscalBotEntry key={a.id} a={a} />)}
        </div>
      )}
    </div>
  )
}
