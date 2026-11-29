// Canal de Telegram + orquestador de la conversación de Movi (MenosTrafico)
const TelegramBot = require('node-telegram-bot-api');
const config = require('./config');
const db = require('./db');
const catalogo = require('./catalog');
const kb = require('./knowledge');
const nlu = require('./nlu');
const tickets = require('./tickets');
const itop = require('./itop');

const bot = new TelegramBot(config.telegramToken, { polling: true });
const esc = itop.escaparHtml;

const ESTADOS_ITOP = {
  new: 'Nuevo', assigned: 'Asignado', escalated_tto: 'Escalado por tiempo de asignación',
  escalated_ttr: 'Escalado por tiempo de solución', waiting_for_approval: 'Esperando aprobación',
  approved: 'Aprobado', pending: 'Pendiente', resolved: 'Resuelto', closed: 'Cerrado', rejected: 'Rechazado'
};

// ---------------------------------------------------------------------------
// Utilidades de envío
// ---------------------------------------------------------------------------
async function enviar(chatId, texto, extra = {}) {
  await db.registrar(chatId, 'out', texto);
  return bot.sendMessage(chatId, texto, { parse_mode: 'HTML', disable_web_page_preview: true, ...extra });
}

function botones(filas) {
  return { reply_markup: { inline_keyboard: filas } };
}

async function nuevoEstado(userId, base = {}) {
  const estado = { paso: 'inicio', ...base };
  await db.guardarEstado(userId, estado);
  return estado;
}

// ---------------------------------------------------------------------------
// Menús (nivel 1: familias, nivel 2: subtipos)
// ---------------------------------------------------------------------------
async function mostrarMenu(chatId, conSaludo = false) {
  const saludo = conSaludo
    ? '👋 ¡Hola! Soy <b>Movi</b>, el asistente virtual de <b>MenosTrafico</b> para el sistema de tráfico de Cali.\n\n' +
      'Puedo ayudarte a resolver tu caso o dejarlo registrado en nuestra mesa de servicio. ' +
      'Elige una opción o simplemente <b>escríbeme qué pasa</b> con tus palabras.'
    : '¿En qué te puedo ayudar? Elige una opción o escríbeme tu caso.';
  const filas = catalogo.FAMILIAS.map(f => [{ text: `${f.emoji} ${f.nombre}`, callback_data: `fam:${f.clave}` }]);
  filas.push([{ text: '🤖 Describir mi caso con IA', callback_data: 'ia' }]);
  filas.push([{ text: '🔎 Consultar mis casos', callback_data: 'mis' }]);
  await enviar(chatId, saludo, botones(filas));
}

async function mostrarSubmenu(chatId, claveFamilia) {
  const f = catalogo.familiaPorClave[claveFamilia];
  const filas = catalogo.subtiposDeFamilia(claveFamilia).map(s => [{
    text: `${s.tipo === 'incidente' ? '⚠️' : '📝'} ${s.boton}`,
    callback_data: `sub:${s.clave}`
  }]);
  filas.push([{ text: '✍️ Es otra cosa, la describo', callback_data: `otro:${claveFamilia}` }]);
  filas.push([{ text: '⬅️ Volver al menú', callback_data: 'menu' }]);
  await enviar(chatId,
    `${f.emoji} <b>${f.nombre}</b>\n¿Qué está pasando?\n\n⚠️ = algo está fallando   📝 = necesito algo`,
    botones(filas));
}

// ---------------------------------------------------------------------------
// Flujo de un caso
// ---------------------------------------------------------------------------
async function seleccionarSubtipo(chatId, userId, estado, clave) {
  estado.subtipo = clave;
  estado.familia = catalogo.subtipoPorClave[clave].familia;
  const sol = kb.solucion(clave);
  if (sol) {
    estado.paso = 'kb';
    await db.guardarEstado(userId, estado);
    const pasos = sol.pasos.map((p, i) => `${i + 1}. ${p}`).join('\n');
    await enviar(chatId, `💡 <b>${sol.titulo}</b>\n\n${pasos}\n\n¿Con esto se resolvió?`,
      botones([[{ text: '✅ Sí, se resolvió', callback_data: 'kb:si' }, { text: '❌ No, sigue igual', callback_data: 'kb:no' }]]));
    return;
  }
  await continuarSinSolucion(chatId, userId, estado);
}

async function continuarSinSolucion(chatId, userId, estado) {
  if (!estado.descripcion) {
    estado.paso = 'descripcion';
    await db.guardarEstado(userId, estado);
    await enviar(chatId, '📝 Cuéntame con detalle qué pasa: dónde, desde cuándo y a quién afecta.');
    return;
  }
  await pedirDatos(chatId, userId, estado);
}

async function pedirDatos(chatId, userId, estado) {
  const previos = await db.ultimosDatosUsuario(userId);
  if (previos && !estado.nombre) {
    estado.previos = { nombre: previos.full_name, cedula: previos.user_id, telefono: previos.phone };
    estado.paso = 'datos_reusar';
    await db.guardarEstado(userId, estado);
    await enviar(chatId,
      `Tengo guardados tus datos de un caso anterior:\n👤 ${esc(previos.full_name)}\n🪪 ${esc(previos.user_id)}\n📞 ${esc(previos.phone)}\n\n¿Los uso para este caso?`,
      botones([[{ text: '✅ Sí, usarlos', callback_data: 'datos:si' }, { text: '✏️ No, son otros', callback_data: 'datos:no' }]]));
    return;
  }
  estado.paso = 'nombre';
  await db.guardarEstado(userId, estado);
  await enviar(chatId, '👤 Para registrar tu caso necesito unos datos. ¿Cuál es tu nombre completo?');
}

async function mostrarResumen(chatId, userId, estado) {
  const s = catalogo.subtipoPorClave[estado.subtipo];
  const f = catalogo.familiaPorClave[s.familia];
  const imp = catalogo.evaluarImpacto(estado.subtipo);
  estado.paso = 'confirmar';
  await db.guardarEstado(userId, estado);
  const texto =
    `📋 <b>Resumen de tu caso</b>\n\n` +
    `<b>Tipo:</b> ${s.tipo === 'incidente' ? 'Incidente (algo está fallando)' : 'Requerimiento (solicitud)'}\n` +
    `<b>Servicio:</b> ${f.emoji} ${esc(s.servicio)}\n` +
    `<b>Caso:</b> ${esc(s.subcategoria)}\n` +
    `<b>Descripción:</b> ${esc(estado.descripcion)}\n\n` +
    `<b>Matriz de impacto</b>\n` +
    `• Impacto: ${imp.textoImpacto}\n` +
    `• Urgencia: ${imp.textoUrgencia}\n` +
    `• Prioridad: ${imp.color} P${imp.prioridad} ${imp.categoria}\n` +
    `• Tiempo de respuesta: ${imp.tiempoRespuesta}\n` +
    `• Tiempo de solución: ${imp.tiempoSolucion}\n\n` +
    `👤 ${esc(estado.nombre)} · 🪪 ${esc(estado.cedula)} · 📞 ${esc(estado.telefono)}\n\n¿Creo el ticket?`;
  await enviar(chatId, texto,
    botones([[{ text: '✅ Crear ticket', callback_data: 'tk:si' }, { text: '❌ Cancelar', callback_data: 'tk:no' }]]));
}

async function crearTicket(chatId, userId, estado) {
  await enviar(chatId, '⏳ Registrando tu caso en la mesa de servicio...');
  const { id, fila, impacto, subtipo } = await tickets.registrar(estado, userId, chatId);
  const r = await tickets.enviarAItop(id, fila);
  await db.borrarEstado(userId);

  if (r.ok) {
    await enviar(chatId,
      `✅ <b>Tu caso fue escalado a la mesa de servicio</b>\n\n` +
      `<b>Número de caso:</b> ${r.ref}\n` +
      `<b>Tipo:</b> ${subtipo.tipo === 'incidente' ? 'Incidente' : 'Requerimiento'}\n` +
      `<b>Prioridad:</b> ${impacto.color} P${impacto.prioridad} ${impacto.categoria}\n` +
      `<b>Te respondemos en máximo:</b> ${impacto.tiempoRespuesta}\n` +
      `<b>Tiempo de solución:</b> ${impacto.tiempoSolucion}\n\n` +
      `Puedes ver cómo va con /estado ${r.ref}`);
  } else {
    await enviar(chatId,
      `🕓 Guardé tu caso con el número interno <b>#${id}</b>, pero la mesa de servicio no respondió en este momento.\n` +
      `Lo vuelvo a intentar de forma automática y te aviso por aquí cuando quede registrado.`);
  }
  await db.registrar(userId, 'sys', 'ticket', { id, itop: r });
}

// ---------------------------------------------------------------------------
// Texto libre interpretado por la IA (Gemini)
// ---------------------------------------------------------------------------
async function procesarConIA(chatId, userId, estado, texto, familiaSugerida = null) {
  await bot.sendChatAction(chatId, 'typing');
  const r = await nlu.interpretar(texto);
  await db.registrar(userId, 'sys', 'nlu', r);

  if (r.error) {
    await enviar(chatId, '🤖 En este momento no pude analizar tu mensaje con la IA. Elige una opción del menú y seguimos.');
    return mostrarMenu(chatId);
  }

  if (r.intencion === 'saludo' || r.intencion === 'pregunta') {
    await enviar(chatId, `🤖 ${esc(r.respuesta || 'Con gusto te ayudo.')}`);
    return mostrarMenu(chatId);
  }

  if (r.intencion === 'estado') {
    if (r.referencia) return consultarEstado(chatId, userId, r.referencia);
    return listarCasos(chatId, userId);
  }

  if (r.intencion === 'otro') {
    // Si Gemini dio una respuesta de redirección se muestra, si no va el mensaje fijo
    const aviso = r.respuesta
      ? `🤖 ${esc(r.respuesta)}`
      : '🤖 Solo puedo ayudarte con temas del sistema de tráfico de Cali. Si tienes un caso, cuéntame qué pasa o elige una opción.';
    await enviar(chatId, aviso);
    return mostrarMenu(chatId);
  }

  // intencion === 'reportar'
  estado.descripcion = texto;
  estado.resumen = r.resumen;
  estado.canal = 'ia';
  estado.confianza = r.confianza;
  const familia = r.familia || familiaSugerida;

  if (r.subtipo && r.confianza >= config.confianzaAlta) {
    const s = catalogo.subtipoPorClave[r.subtipo];
    const f = catalogo.familiaPorClave[s.familia];
    estado.propuesta = r.subtipo;
    estado.paso = 'nlu_confirmar';
    await db.guardarEstado(userId, estado);
    return enviar(chatId,
      `🤖 Entiendo que tu caso es:\n\n${f.emoji} <b>${esc(s.boton)}</b>\n` +
      `(${s.tipo === 'incidente' ? 'incidente' : 'requerimiento'} del servicio ${esc(s.servicio)})\n\n` +
      `Confianza del análisis: ${Math.round(r.confianza * 100)} %. ¿Es correcto?`,
      botones([[{ text: '✅ Sí, es eso', callback_data: 'nlu:si' }, { text: '🔁 No, elegir otro', callback_data: 'nlu:no' }]]));
  }

  if (familia && r.confianza >= config.confianzaMedia) {
    estado.paso = 'inicio';
    await db.guardarEstado(userId, estado);
    await enviar(chatId, '🤖 Creo que tu caso va por acá, pero necesito que me confirmes cuál es:');
    return mostrarSubmenu(chatId, familia);
  }

  estado.paso = 'inicio';
  await db.guardarEstado(userId, estado);
  await enviar(chatId, '🤖 No logré identificar bien tu caso. Elige la opción que más se parezca y lo seguimos desde ahí.');
  return mostrarMenu(chatId);
}

// ---------------------------------------------------------------------------
// Consultas de estado
// ---------------------------------------------------------------------------
async function consultarEstado(chatId, userId, ref) {
  ref = String(ref || '').toUpperCase().trim();
  if (!/^[RI]-\d{6}$/.test(ref)) {
    return enviar(chatId, 'Escríbeme el número de caso así: <code>/estado R-000016</code>');
  }
  // Solo se muestran casos creados por el mismo usuario de Telegram
  const propio = await db.ticketDeUsuario(userId, ref);
  if (!propio) {
    return enviar(chatId, `No encontré el caso ${esc(ref)} entre los que has registrado conmigo.`);
  }
  try {
    const t = await itop.consultarTicket(ref);
    if (!t) return enviar(chatId, `No encontré el caso ${esc(ref)} en la mesa de servicio.`);
    const nivel = catalogo.NIVELES[Number(t.priority)];
    await enviar(chatId,
      `🔎 <b>Caso ${esc(t.ref)}</b>\n${esc(t.title)}\n\n` +
      `<b>Estado:</b> ${ESTADOS_ITOP[t.status] || esc(t.status)}\n` +
      `<b>Prioridad:</b> ${nivel ? `${nivel.color} P${t.priority} ${nivel.categoria}` : esc(t.priority)}\n` +
      `<b>Equipo:</b> ${esc(t.team_id_friendlyname || 'Sin asignar todavía')}\n` +
      `<b>Analista:</b> ${esc(t.agent_id_friendlyname || 'Sin asignar todavía')}\n` +
      `<b>Última actualización:</b> ${esc(t.last_update || t.start_date)}`);
  } catch (err) {
    console.error('[Bot] Error consultando iTop:', err.message);
    await enviar(chatId, 'No pude consultar la mesa de servicio en este momento. Intenta de nuevo en unos minutos.');
  }
}

async function listarCasos(chatId, userId) {
  const lista = await db.ticketsDeUsuario(userId);
  if (!lista.length) return enviar(chatId, 'Todavía no tienes casos registrados conmigo.');
  const lineas = lista.map(t =>
    `• <b>${esc(t.itop_ref || `#${t.id} (en cola)`)}</b> · ${esc(t.category)} · ${esc(t.title || '')}`).join('\n');
  await enviar(chatId, `📂 <b>Tus últimos casos</b>\n\n${lineas}\n\nPara ver el detalle escribe /estado y el número.`);
}

// ---------------------------------------------------------------------------
// Validaciones de datos personales
// ---------------------------------------------------------------------------
const valida = {
  nombre: t => /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ' ]{5,100}$/.test(t.trim()) && t.trim().includes(' '),
  cedula: t => /^\d{5,12}$/.test(t.replace(/[.\s]/g, '')),
  telefono: t => /^\+?\d{7,13}$/.test(t.replace(/[\s-]/g, ''))
};

// ---------------------------------------------------------------------------
// Manejadores de Telegram
// ---------------------------------------------------------------------------
async function manejarComando(chatId, userId, texto) {
  const [comando, ...resto] = texto.trim().split(/\s+/);
  const cmd = comando.toLowerCase().replace(/@.*/, '');
  if (cmd === '/start' || cmd === '/menu') {
    await nuevoEstado(userId);
    return mostrarMenu(chatId, cmd === '/start');
  }
  if (cmd === '/cancelar') {
    await db.borrarEstado(userId);
    await enviar(chatId, 'Listo, cancelé lo que estábamos haciendo.');
    return mostrarMenu(chatId);
  }
  if (cmd === '/estado') {
    if (!resto.length) return listarCasos(chatId, userId);
    return consultarEstado(chatId, userId, resto[0]);
  }
  if (cmd === '/mis_casos') return listarCasos(chatId, userId);
  if (cmd === '/ayuda') {
    return enviar(chatId,
      '<b>¿Cómo te ayudo?</b>\n\n' +
      '• Escríbeme tu caso con tus palabras y la IA lo clasifica.\n' +
      '• O usa /menu para elegirlo por opciones.\n' +
      '• /mis_casos muestra tus últimos casos.\n' +
      '• /estado R-000016 te dice cómo va un caso.\n' +
      '• /cancelar detiene lo que estemos haciendo.\n\n' +
      '🚑 Si hay heridos en la vía, llama al <b>123</b>.');
  }
  return mostrarMenu(chatId);
}

bot.on('message', async (msg) => {
  if (!msg.text) return;
  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const texto = msg.text.trim();
  try {
    await db.registrar(userId, 'in', texto);
    if (texto.startsWith('/')) return manejarComando(chatId, userId, texto);

    let estado = await db.leerEstado(userId);
    if (!estado) estado = await nuevoEstado(userId);

    switch (estado.paso) {
      case 'descripcion':
        if (texto.length < 10) return enviar(chatId, 'Cuéntame un poco más, por favor (al menos una frase).');
        estado.descripcion = texto;
        return pedirDatos(chatId, userId, estado);

      case 'nombre':
        if (!valida.nombre(texto)) return enviar(chatId, 'Escribe tu nombre y apellido, solo con letras.');
        estado.nombre = texto.replace(/\s+/g, ' ');
        estado.paso = 'cedula';
        await db.guardarEstado(userId, estado);
        return enviar(chatId, '🪪 ¿Cuál es tu número de cédula?');

      case 'cedula':
        if (!valida.cedula(texto)) return enviar(chatId, 'La cédula debe tener solo números (entre 5 y 12 dígitos).');
        estado.cedula = texto.replace(/[.\s]/g, '');
        estado.paso = 'telefono';
        await db.guardarEstado(userId, estado);
        return enviar(chatId, '📞 ¿A qué número de teléfono te podemos contactar?');

      case 'telefono':
        if (!valida.telefono(texto)) return enviar(chatId, 'Escribe un teléfono válido, solo números (7 a 13 dígitos).');
        estado.telefono = texto.replace(/[\s-]/g, '');
        return mostrarResumen(chatId, userId, estado);

      case 'ia_texto':
        return procesarConIA(chatId, userId, estado, texto, estado.familiaSugerida || null);

      default:
        // En cualquier otro momento, el texto libre lo interpreta la IA
        return procesarConIA(chatId, userId, await nuevoEstado(userId), texto);
    }
  } catch (err) {
    console.error('[Bot] Error procesando mensaje:', err);
    await enviar(chatId, 'Tuve un problema procesando tu mensaje. Escribe /menu para empezar de nuevo.');
  }
});

bot.on('callback_query', async (q) => {
  const chatId = q.message.chat.id;
  const userId = q.from.id;
  const data = q.data;
  try {
    await bot.answerCallbackQuery(q.id);
    await db.registrar(userId, 'in', `[botón] ${data}`);
    let estado = (await db.leerEstado(userId)) || (await nuevoEstado(userId));
    const [accion, valor] = data.split(':');

    switch (accion) {
      case 'menu':
        await nuevoEstado(userId);
        return mostrarMenu(chatId);

      case 'fam':
        return mostrarSubmenu(chatId, valor);

      case 'sub':
        if (!catalogo.subtipoPorClave[valor]) return mostrarMenu(chatId);
        // Si venía de la IA (paso inicio con descripción), se conserva lo que escribió;
        // si estaba en medio de otro caso, se empieza uno nuevo desde el menú
        if (estado.paso !== 'inicio' && estado.paso !== 'nlu_confirmar') estado = await nuevoEstado(userId);
        return seleccionarSubtipo(chatId, userId, estado, valor);

      case 'otro':
      case 'ia':
        estado = await nuevoEstado(userId, { paso: 'ia_texto', familiaSugerida: valor || null });
        return enviar(chatId, '🤖 Cuéntame con tus palabras qué está pasando o qué necesitas. Yo lo analizo y lo clasifico.');

      case 'mis':
        return listarCasos(chatId, userId);

      case 'kb':
        if (estado.paso !== 'kb') return;
        if (valor === 'si') {
          await db.borrarEstado(userId);
          await db.registrar(userId, 'sys', 'resuelto_sin_ticket', { subtipo: estado.subtipo });
          return enviar(chatId, '🎉 ¡Qué bien! Me alegra que se haya resuelto. Si necesitas algo más, escríbeme o usa /menu.');
        }
        return continuarSinSolucion(chatId, userId, estado);

      case 'nlu':
        if (estado.paso !== 'nlu_confirmar') return;
        if (valor === 'si') return seleccionarSubtipo(chatId, userId, estado, estado.propuesta);
        estado.paso = 'inicio';
        await db.guardarEstado(userId, estado);
        return mostrarSubmenu(chatId, catalogo.subtipoPorClave[estado.propuesta].familia);

      case 'datos':
        if (estado.paso !== 'datos_reusar') return;
        if (valor === 'si') {
          Object.assign(estado, estado.previos);
          delete estado.previos;
          return mostrarResumen(chatId, userId, estado);
        }
        delete estado.previos;
        estado.paso = 'nombre';
        await db.guardarEstado(userId, estado);
        return enviar(chatId, '👤 ¿Cuál es tu nombre completo?');

      case 'tk':
        if (estado.paso !== 'confirmar') return;
        if (valor === 'si') return crearTicket(chatId, userId, estado);
        await db.borrarEstado(userId);
        await enviar(chatId, 'Listo, no creé el ticket.');
        return mostrarMenu(chatId);

      default:
        return mostrarMenu(chatId);
    }
  } catch (err) {
    console.error('[Bot] Error procesando botón:', err);
    await enviar(chatId, 'Tuve un problema con esa opción. Escribe /menu para empezar de nuevo.');
  }
});

bot.on('polling_error', err => console.error('[Telegram] Error de polling:', err.code, err.message));

async function notificar(chatId, texto) {
  return enviar(chatId, texto);
}

module.exports = { bot, notificar };
