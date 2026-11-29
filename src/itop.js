// Cliente de la API REST de iTop (webservices/rest.php, versión 1.3)
const config = require('./config');

const ENDPOINT = `${config.itop.url}/webservices/rest.php?version=1.3`;

// Escapa comillas para usar valores dentro de consultas OQL
function oql(valor) {
  return String(valor).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function escaparHtml(texto) {
  return String(texto || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function llamar(operacion) {
  const cuerpo = new URLSearchParams();
  cuerpo.set('auth_user', config.itop.usuario);
  cuerpo.set('auth_pwd', config.itop.clave);
  cuerpo.set('json_data', JSON.stringify(operacion));

  const resp = await fetch(ENDPOINT, { method: 'POST', body: cuerpo, signal: AbortSignal.timeout(15000) });
  if (!resp.ok) throw new Error(`iTop respondió HTTP ${resp.status}`);
  const datos = await resp.json();
  if (datos.code !== 0) throw new Error(`iTop: ${datos.message}`);
  return datos;
}

// Comprueba que las credenciales del bot sirven
async function probarConexion() {
  const r = await llamar({ operation: 'core/check_credentials', user: config.itop.usuario, password: config.itop.clave });
  return r.authorized === true;
}

// Busca a la persona por cédula dentro de la organización cliente; si no existe, la crea
async function buscarOCrearPersona({ nombre, cedula, telefono }) {
  const org = oql(config.itop.organizacion);
  const r = await llamar({
    operation: 'core/get',
    class: 'Person',
    key: `SELECT Person AS p JOIN Organization AS o ON p.org_id = o.id WHERE p.employee_number = '${oql(cedula)}' AND o.name = '${org}'`,
    output_fields: 'id,friendlyname'
  });
  const encontrados = Object.values(r.objects || {});
  if (encontrados.length > 0) return Number(encontrados[0].key);

  const partes = String(nombre).trim().split(/\s+/);
  const nombres = partes.length > 2 ? partes.slice(0, partes.length - 2).join(' ') : partes[0];
  const apellidos = partes.length > 2 ? partes.slice(-2).join(' ') : (partes.slice(1).join(' ') || '(sin apellido)');

  const creado = await llamar({
    operation: 'core/create',
    comment: 'Contacto creado por el bot de Telegram',
    class: 'Person',
    output_fields: 'id',
    fields: {
      first_name: nombres,
      name: apellidos,
      org_id: `SELECT Organization WHERE name = '${org}'`,
      employee_number: String(cedula),
      phone: String(telefono),
      function: 'Usuario reportado por el bot de Telegram'
    }
  });
  return Number(Object.values(creado.objects)[0].key);
}

// Crea el ticket (UserRequest o Incident) y devuelve su referencia
async function crearTicket(t) {
  const clase = t.tipo === 'incidente' ? 'Incident' : 'UserRequest';
  const org = oql(config.itop.organizacion);
  const descripcion = `
<p>${escaparHtml(t.descripcion)}</p>
<p><b>Canal:</b> Bot de Telegram (Movi)<br>
<b>Reportado por:</b> ${escaparHtml(t.nombre)} (cédula ${escaparHtml(t.cedula)}, tel. ${escaparHtml(t.telefono)})<br>
<b>Clasificación:</b> ${escaparHtml(t.origenClasificacion)}<br>
<b>Matriz del bot:</b> prioridad ${t.prioridad} (${escaparHtml(t.categoria)}), respuesta en ${escaparHtml(t.tiempoRespuesta)}, solución en ${escaparHtml(t.tiempoSolucion)}</p>`.trim();

  const r = await llamar({
    operation: 'core/create',
    comment: 'Ticket creado automáticamente por el bot de Telegram',
    class: clase,
    output_fields: 'id,ref,priority,status',
    fields: {
      org_id: `SELECT Organization WHERE name = '${org}'`,
      caller_id: t.callerId,
      origin: 'portal',
      title: t.titulo.slice(0, 250),
      description: descripcion,
      service_id: `SELECT Service WHERE name = '${oql(t.servicio)}'`,
      servicesubcategory_id: `SELECT ServiceSubcategory WHERE name = '${oql(t.subcategoria)}'`,
      impact: String(t.impacto),
      urgency: String(t.urgencia)
    }
  });
  const obj = Object.values(r.objects)[0];
  return { id: Number(obj.key), ref: obj.fields.ref, prioridad: obj.fields.priority, estado: obj.fields.status, clase };
}

// Consulta el estado de un ticket por su referencia (R-000016, I-000007...)
async function consultarTicket(ref) {
  const r = await llamar({
    operation: 'core/get',
    class: 'Ticket',
    key: `SELECT Ticket WHERE ref = '${oql(ref)}'`,
    output_fields: 'ref,title,operational_status,team_id_friendlyname,agent_id_friendlyname,start_date,last_update,finalclass'
  });
  const obj = Object.values(r.objects || {})[0];
  if (!obj) return null;
  const clase = obj.fields.finalclass;
  // El estado detallado y la prioridad dependen de la clase concreta
  const det = await llamar({
    operation: 'core/get',
    class: clase,
    key: Number(obj.key),
    output_fields: 'status,priority'
  });
  const d = Object.values(det.objects)[0].fields;
  return { ...obj.fields, status: d.status, priority: d.priority };
}

module.exports = { probarConexion, buscarOCrearPersona, crearTicket, consultarTicket, escaparHtml };
