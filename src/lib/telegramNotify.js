// Notificações fire-and-forget para o Splanner Bot (Telegram), disparadas
// pelo app web após eventos do Almoxarifado (cadastro, edição, entrada/saída
// de materiais). Nunca bloqueia nem quebra a UI: qualquer falha de rede é
// silenciosamente ignorada.
const TELEGRAM_BOT_URL = 'https://mvayrussiclaebmzkcru.supabase.co/functions/v1/telegram-splanner'

function notifyBot(payload) {
  try {
    fetch(TELEGRAM_BOT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => {})
  } catch {
    /* noop — notificação nunca deve quebrar o fluxo da UI */
  }
}

export const notifyMaterialCreated = (material_id, user_id) =>
  notifyBot({ task: 'material_created', material_id, user_id })

export const notifyMaterialMovement = (movement_id) =>
  notifyBot({ task: 'material_movement', movement_id })

export const notifyMaterialEdited = (material_id, user_id) =>
  notifyBot({ task: 'material_edited', material_id, user_id })
