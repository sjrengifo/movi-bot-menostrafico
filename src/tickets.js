// Servicio de tickets: registra el caso en MySQL, lo envía a iTop y reintenta si falla.
const config = require('./config');
const db = require('./db');
const itop = require('./itop');
const catalogo = require('./catalog');

// Arma el registro a partir de la conversación y lo guarda en MySQL como "pendiente"
async function registrar(estado, telegramId, chatId) {
  const s = catalogo.subtipoPorClave[estado.subtipo];
  const imp = catalogo.evaluarImpacto(estado.subtipo);
  const titulo = (estado.resumen && estado.resumen.length > 5) ? estado.resumen : s.boton;

  const fila = {
    full_name: estado.nombre,
    user_id: estado.cedula,
    phone: estado.telefono,
    incident_type: s.familia,
    sub_type: s.subcategoria,
    description: estado.descripcion,
    category: imp.categoria,
    priority: imp.prioridad,
    resolution_time: imp.tiempoSolucion,
    status: 'open',
    telegram_id: String(telegramId),
    chat_id: String(chatId),
    family: s.familia,
    service: s.servicio,
    subcategory: s.subcategoria,
    ticket_class: s.tipo === 'incidente' ? 'Incident' : 'UserRequest',
    impact: imp.impacto,
    urgency: imp.urgencia,
    response_time: imp.tiempoRespuesta,
    title: titulo,
    channel: estado.canal || 'menu',
    nlu_confidence: estado.confianza != null ? estado.confianza : null,
    itop_status: 'pendiente'
  };
  const id = await db.insertarTicket(fila);
  return { id, fila, impacto: imp, subtipo: s };
}

// Envía a iTop un ticket ya guardado en MySQL
async function enviarAItop(id, fila) {
  try {
    const callerId = await itop.buscarOCrearPersona({ nombre: fila.full_name, cedula: fila.user_id, telefono: fila.phone });
    const s = catalogo.SUBTIPOS.find(x => x.subcategoria === fila.subcategory);
    const r = await itop.crearTicket({
      tipo: s.tipo,
      titulo: fila.title,
      descripcion: fila.description,
      servicio: fila.service,
      subcategoria: fila.subcategory,
      impacto: fila.impact,
      urgencia: fila.urgency,
      callerId,
      nombre: fila.full_name,
      cedula: fila.user_id,
      telefono: fila.phone,
      prioridad: fila.priority,
      categoria: fila.category,
      tiempoRespuesta: fila.response_time,
      tiempoSolucion: fila.resolution_time,
      origenClasificacion: fila.channel === 'ia'
        ? `Gemini (confianza ${Math.round((fila.nlu_confidence || 0) * 100)} %), confirmado por el usuario`
        : 'Menú del bot (árbol de decisión)'
    });
    await db.actualizarTicket(id, { itop_status: 'enviado', itop_ref: r.ref, itop_id: r.id, itop_error: null });
    return { ok: true, ...r };
  } catch (err) {
    await db.actualizarTicket(id, {
      itop_status: 'error',
      itop_retries: (fila.itop_retries || 0) + 1,
      itop_error: err.message.slice(0, 1000)
    });
    console.error(`[Tickets] No se pudo enviar el ticket ${id} a iTop:`, err.message);
    return { ok: false, error: err.message };
  }
}

// Revisa periódicamente los tickets que no llegaron a iTop y avisa al usuario cuando entren
function iniciarReintentos(notificar) {
  setInterval(async () => {
    try {
      const pendientes = await db.ticketsPendientes(config.maxReintentos);
      for (const fila of pendientes) {
        const r = await enviarAItop(fila.id, fila);
        if (r.ok && fila.chat_id) {
          await notificar(fila.chat_id,
            `✅ Tu caso #${fila.id} ya quedó registrado en la mesa de servicio con el número <b>${r.ref}</b>.`);
        }
      }
    } catch (err) {
      console.error('[Tickets] Error en el ciclo de reintentos:', err.message);
    }
  }, config.intervaloReintentosMs);
}

module.exports = { registrar, enviarAItop, iniciarReintentos };
