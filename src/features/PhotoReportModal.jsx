import { useState, useEffect } from 'react'
import { C, FONT_BODY } from '../tokens'
import { Modal, Btn, Spinner, Alert, Icon } from '../components/ui'
import { getVisuSession, fetchVisuPhotos, getVisuPhotoUrl, fetchVisuObra } from '../lib/visuobra'
import { exportRelatorioFotografico } from '../lib/exportPhotoReport'
import { downloadPDF, docToBlob } from '../lib/export'
import { uploadReport, saveReport } from '../lib/supabase'

const linkBtnStyle = {
  background: 'none', border: 'none', cursor: 'pointer',
  fontSize: 12, fontWeight: 600, fontFamily: 'inherit', padding: 0,
}

export default function PhotoReportModal({ open, onClose, project, userId, onSaved }) {
  const [phase, setPhase] = useState('checking') // checking | no-session | no-obra | loading | ready
  const [photos, setPhotos] = useState([])
  const [selected, setSelected] = useState(() => new Set())
  const [obraName, setObraName] = useState('')
  const [generating, setGenerating] = useState(false)
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')

  useEffect(() => {
    if (!open) return
    setError('')
    setMsg('')
    setPhase('checking')
    ;(async () => {
      const { data: { session } } = await getVisuSession()
      if (!session?.user) { setPhase('no-session'); return }
      if (!project?.visuobra_obra_id) { setPhase('no-obra'); return }
      setPhase('loading')
      const [{ data: photoData }, { data: obraData }] = await Promise.all([
        fetchVisuPhotos(project.visuobra_obra_id),
        fetchVisuObra(project.visuobra_obra_id),
      ])
      setPhotos(photoData || [])
      setObraName(obraData?.nome || '')
      setSelected(new Set())
      setPhase('ready')
    })()
  }, [open, project?.visuobra_obra_id])

  function toggle(id) {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function selectAll() { setSelected(new Set(photos.map(p => p.id))) }
  function selectNone() { setSelected(new Set()) }

  function getFileName() {
    const date = new Date().toLocaleDateString('pt-BR').replace(/\//g, '-')
    const name = (project.name || 'obra').replace(/[^a-z0-9]/gi, '_').toLowerCase()
    return `${name}_relatorio_fotografico_${date}.pdf`
  }

  async function buildDoc() {
    const chosen = photos
      .filter(p => selected.has(p.id))
      .map(p => ({ ...p, url: getVisuPhotoUrl(p.image_path) }))
    return exportRelatorioFotografico(project, chosen, obraName, (done, total) => setProgress({ done, total }))
  }

  async function handleDownload() {
    if (selected.size === 0) return
    setGenerating(true)
    setError('')
    setMsg('')
    setProgress({ done: 0, total: selected.size })
    try {
      const doc = await buildDoc()
      downloadPDF(doc, getFileName())
    } catch (err) {
      setError(err.message || 'Erro ao gerar relatório fotográfico.')
    } finally {
      setGenerating(false)
      setProgress(null)
    }
  }

  async function handleSave() {
    if (selected.size === 0) return
    setGenerating(true)
    setError('')
    setMsg('')
    setProgress({ done: 0, total: selected.size })
    try {
      const doc = await buildDoc()
      const blob = docToBlob(doc)
      const fileName = getFileName()
      const { path } = await uploadReport(project.id, fileName, blob)
      const { data, error: err } = await saveReport({
        project_id: project.id,
        user_id: userId,
        name: fileName,
        file_path: path,
        type: 'pdf',
        file_name: fileName,
      })
      if (err) throw err
      setMsg('Relatório fotográfico salvo com sucesso.')
      if (onSaved) onSaved(data)
    } catch (err) {
      setError(err.message || 'Erro ao salvar relatório fotográfico.')
    } finally {
      setGenerating(false)
      setProgress(null)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Relatório Fotográfico — VisuObra" width={720}>
      <div style={{ fontFamily: FONT_BODY }}>
        {error && <div style={{ marginBottom: 14 }}><Alert type="error">{error}</Alert></div>}
        {msg && <div style={{ marginBottom: 14 }}><Alert type="success">{msg}</Alert></div>}

        {(phase === 'checking' || phase === 'loading') && (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 32 }}><Spinner /></div>
        )}

        {phase === 'no-session' && (
          <Alert type="warning">
            Conecte-se ao VisuObra primeiro na aba <strong>VisuObra</strong> deste projeto para poder escolher as fotos.
          </Alert>
        )}

        {phase === 'no-obra' && (
          <Alert type="warning">
            Nenhuma obra do VisuObra está vinculada a este projeto. Vá até a aba <strong>VisuObra</strong> e selecione a obra correspondente primeiro.
          </Alert>
        )}

        {phase === 'ready' && (
          <div>
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              marginBottom: 14, flexWrap: 'wrap', gap: 8,
            }}>
              <div style={{ fontSize: 13, color: C.gray500 }}>
                {obraName && <strong style={{ color: C.black }}>{obraName}</strong>}
                {obraName && ' · '}
                {selected.size} de {photos.length} foto{photos.length !== 1 ? 's' : ''} selecionada{selected.size !== 1 ? 's' : ''}
              </div>
              <div style={{ display: 'flex', gap: 14 }}>
                <button onClick={selectAll} style={{ ...linkBtnStyle, color: C.orange }}>Selecionar todas</button>
                <button onClick={selectNone} style={{ ...linkBtnStyle, color: C.gray500 }}>Limpar</button>
              </div>
            </div>

            {photos.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 24px', color: C.gray400 }}>
                Nenhuma foto registrada nesta obra no VisuObra.
              </div>
            ) : (
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
                gap: 10,
                maxHeight: 420,
                overflowY: 'auto',
                marginBottom: 16,
                padding: 2,
              }}>
                {photos.map(photo => {
                  const isSel = selected.has(photo.id)
                  return (
                    <div
                      key={photo.id}
                      onClick={() => toggle(photo.id)}
                      style={{
                        position: 'relative', aspectRatio: '4/3', borderRadius: 8, overflow: 'hidden',
                        cursor: 'pointer', background: C.gray100,
                        border: `2px solid ${isSel ? C.orange : 'transparent'}`,
                      }}
                    >
                      <img
                        src={getVisuPhotoUrl(photo.image_path)}
                        alt={photo.titulo || ''}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        loading="lazy"
                      />
                      <div style={{
                        position: 'absolute', top: 5, right: 5,
                        width: 20, height: 20, borderRadius: '50%',
                        background: isSel ? C.orange : 'rgba(0,0,0,0.45)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}>
                        {isSel && <Icon name="check" size={12} color="#fff" />}
                      </div>
                      {photo.data_ref && (
                        <div style={{
                          position: 'absolute', bottom: 0, left: 0, right: 0,
                          background: 'rgba(0,0,0,0.55)', color: '#fff',
                          fontSize: 10, padding: '2px 5px',
                        }}>
                          {new Date(photo.data_ref).toLocaleDateString('pt-BR')}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            {generating && progress && (
              <div style={{ marginBottom: 12, fontSize: 12, color: C.gray500 }}>
                Carregando fotos no PDF… {progress.done}/{progress.total}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <Btn variant="secondary" onClick={onClose} disabled={generating}>Fechar</Btn>
              <Btn variant="secondary" icon="download" onClick={handleDownload} disabled={generating || selected.size === 0}>
                {generating ? 'Gerando...' : 'Baixar PDF'}
              </Btn>
              <Btn variant="primary" icon="upload" onClick={handleSave} disabled={generating || selected.size === 0}>
                {generating ? 'Salvando...' : 'Gerar e salvar'}
              </Btn>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
