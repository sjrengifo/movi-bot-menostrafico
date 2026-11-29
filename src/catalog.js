// Catálogo de servicios de MenosTrafico y matriz de impacto.
// Es el ÚNICO lugar que decide tipo de ticket, impacto, urgencia, prioridad y tiempos.
// El LLM solo propone un subtipo; nunca fija la prioridad ni el SLA.
//
// Los nombres de servicio y subcategoría son los mismos que están en iTop,
// así el ticket queda amarrado al catálogo y al SLA del acuerdo con la Alcaldía.

// ---------------------------------------------------------------------------
// Matriz de prioridad (igual a la de iTop: impacto x urgencia -> prioridad)
// Impacto: 1 = un departamento, 2 = un servicio, 3 = una persona
// Urgencia: 1 = crítica, 2 = alta, 3 = media, 4 = baja
// Prioridad: 1 = crítica ... 4 = baja
// ---------------------------------------------------------------------------
const MATRIZ_PRIORIDAD = {
  1: { 1: 1, 2: 1, 3: 2, 4: 4 },
  2: { 1: 1, 2: 2, 3: 3, 4: 4 },
  3: { 1: 2, 2: 3, 3: 3, 4: 4 }
};

// Niveles de prioridad con sus tiempos (sección 6.5 de la propuesta y SLT de iTop)
const NIVELES = {
  1: {
    categoria: 'Crítica', color: '🔴',
    incidente: { respuesta: '15 minutos', solucion: '2 horas' },
    requerimiento: { respuesta: '30 minutos', solucion: '4 horas' }
  },
  2: {
    categoria: 'Alta', color: '🟠',
    incidente: { respuesta: '30 minutos', solucion: '4 horas' },
    requerimiento: { respuesta: '1 hora', solucion: '8 horas' }
  },
  3: {
    categoria: 'Media', color: '🟡',
    incidente: { respuesta: '2 horas', solucion: '8 horas' },
    requerimiento: { respuesta: '4 horas', solucion: '24 horas' }
  },
  4: {
    categoria: 'Baja', color: '🟢',
    incidente: { respuesta: '8 horas', solucion: '5 días hábiles' },
    requerimiento: { respuesta: '8 horas', solucion: '5 días hábiles' }
  }
};

const TEXTO_IMPACTO = { 1: 'Un departamento o zona', 2: 'Un servicio', 3: 'Una persona' };
const TEXTO_URGENCIA = { 1: 'Crítica', 2: 'Alta', 3: 'Media', 4: 'Baja' };

// ---------------------------------------------------------------------------
// Familias de servicio (nivel 1 del menú) = procesos misionales M1 a M5
// ---------------------------------------------------------------------------
const FAMILIAS = [
  { clave: 'M1', emoji: '📡', nombre: 'Monitoreo del Tráfico' },
  { clave: 'M2', emoji: '📊', nombre: 'Reportes y Análisis' },
  { clave: 'M3', emoji: '🚦', nombre: 'Semáforos' },
  { clave: 'M4', emoji: '🚧', nombre: 'Accidentes y Bloqueos' },
  { clave: 'M5', emoji: '📱', nombre: 'App y Atención al Ciudadano' }
];

// ---------------------------------------------------------------------------
// Subtipos (nivel 2 del menú). Cada uno corresponde a una subcategoría de iTop.
// tipo: 'incidente' (algo falla) o 'requerimiento' (se pide algo sin falla)
// ---------------------------------------------------------------------------
const SUBTIPOS = [
  // M1 - Monitoreo del Tráfico
  { clave: 'mon_zona', familia: 'M1', tipo: 'incidente', boton: 'Se cayó el monitoreo de una zona',
    servicio: 'Monitoreo de Tráfico en Tiempo Real', subcategoria: 'Pérdida de monitoreo de una zona', impacto: 1, urgencia: 1 },
  { clave: 'mon_sensor', familia: 'M1', tipo: 'incidente', boton: 'Un sensor o cámara no reporta datos',
    servicio: 'Monitoreo de Tráfico en Tiempo Real', subcategoria: 'Falla de sensor IoT o cámara', impacto: 2, urgencia: 3 },
  { clave: 'cam_video', familia: 'M1', tipo: 'incidente', boton: 'El video en vivo no carga o se congela',
    servicio: 'Visualización de Cámaras en Vivo', subcategoria: 'Video de cámara no disponible o congelado', impacto: 2, urgencia: 3 },
  { clave: 'his_error', familia: 'M1', tipo: 'incidente', boton: 'Error al consultar datos históricos',
    servicio: 'Consulta Histórica de Datos de Tráfico', subcategoria: 'Error en la consulta de datos históricos', impacto: 3, urgencia: 4 },
  { clave: 'mon_acceso', familia: 'M1', tipo: 'requerimiento', boton: 'Pedir acceso al tablero de monitoreo',
    servicio: 'Monitoreo de Tráfico en Tiempo Real', subcategoria: 'Solicitud de acceso al tablero de monitoreo', impacto: 3, urgencia: 3 },
  { clave: 'cam_acceso', familia: 'M1', tipo: 'requerimiento', boton: 'Pedir acceso a las cámaras en vivo',
    servicio: 'Visualización de Cámaras en Vivo', subcategoria: 'Solicitud de acceso a cámaras en vivo', impacto: 3, urgencia: 3 },
  { clave: 'his_extraccion', familia: 'M1', tipo: 'requerimiento', boton: 'Pedir una extracción de datos históricos',
    servicio: 'Consulta Histórica de Datos de Tráfico', subcategoria: 'Solicitud de extracción de datos históricos', impacto: 3, urgencia: 4 },

  // M2 - Reportes y Análisis
  { clave: 'ana_precision', familia: 'M2', tipo: 'incidente', boton: 'La predicción de tráfico está fallando',
    servicio: 'Analítica Predictiva de Flujos', subcategoria: 'Predicción por debajo de la precisión pactada', impacto: 2, urgencia: 3 },
  { clave: 'tab_error', familia: 'M2', tipo: 'incidente', boton: 'Un tablero de Power BI no se actualiza',
    servicio: 'Tableros e Indicadores de Gestión', subcategoria: 'Error en tablero o informe de Power BI', impacto: 2, urgencia: 4 },
  { clave: 'rep_error', familia: 'M2', tipo: 'incidente', boton: 'Un reporte no llegó o tiene errores',
    servicio: 'Generación de Reportes e Informes de Movilidad', subcategoria: 'Reporte no generado o con datos incorrectos', impacto: 3, urgencia: 3 },
  { clave: 'rep_pedido', familia: 'M2', tipo: 'requerimiento', boton: 'Pedir un informe o reporte',
    servicio: 'Generación de Reportes e Informes de Movilidad', subcategoria: 'Solicitud de informe o reporte personalizado', impacto: 3, urgencia: 4 },
  { clave: 'tab_pedido', familia: 'M2', tipo: 'requerimiento', boton: 'Pedir un tablero o indicador nuevo',
    servicio: 'Tableros e Indicadores de Gestión', subcategoria: 'Solicitud de nuevo tablero o indicador', impacto: 3, urgencia: 4 },
  { clave: 'ana_reentreno', familia: 'M2', tipo: 'requerimiento', boton: 'Pedir ajuste del modelo predictivo',
    servicio: 'Analítica Predictiva de Flujos', subcategoria: 'Solicitud de ajuste o reentrenamiento del modelo', impacto: 3, urgencia: 4 },

  // M3 - Semáforos
  { clave: 'ctl_falla', familia: 'M3', tipo: 'incidente', boton: 'Un semáforo o controlador está fallando',
    servicio: 'Control Adaptativo de Semaforización', subcategoria: 'Falla de controlador semafórico', impacto: 2, urgencia: 2 },
  { clave: 'eme_falla', familia: 'M3', tipo: 'incidente', boton: 'Falló la prioridad a un vehículo de emergencia',
    servicio: 'Prioridad Semafórica para Vehículos de Emergencia', subcategoria: 'Falla en la prioridad semafórica de emergencia', impacto: 2, urgencia: 1 },
  { clave: 'pla_falla', familia: 'M3', tipo: 'incidente', boton: 'Un plan especial no se activó',
    servicio: 'Programación de Planes Semafóricos Especiales', subcategoria: 'Plan especial no aplicado en la fecha programada', impacto: 2, urgencia: 2 },
  { clave: 'pla_pedido', familia: 'M3', tipo: 'requerimiento', boton: 'Programar un plan especial (obra, evento)',
    servicio: 'Programación de Planes Semafóricos Especiales', subcategoria: 'Solicitud de ajuste de plan semafórico', impacto: 2, urgencia: 3 },
  { clave: 'ctl_estudio', familia: 'M3', tipo: 'requerimiento', boton: 'Pedir estudio de tiempos de un corredor',
    servicio: 'Control Adaptativo de Semaforización', subcategoria: 'Solicitud de estudio de tiempos de un corredor', impacto: 3, urgencia: 4 },
  { clave: 'eme_registro', familia: 'M3', tipo: 'requerimiento', boton: 'Registrar corredor o vehículos de emergencia',
    servicio: 'Prioridad Semafórica para Vehículos de Emergencia', subcategoria: 'Solicitud de registro de corredores o vehículos de emergencia', impacto: 3, urgencia: 3 },

  // M4 - Accidentes y Bloqueos
  { clave: 'inc_deteccion', familia: 'M4', tipo: 'incidente', boton: 'No se están detectando los accidentes',
    servicio: 'Gestión de Incidentes de Tráfico', subcategoria: 'Falla en la detección o notificación de accidentes y bloqueos', impacto: 2, urgencia: 1 },
  { clave: 'coo_falla', familia: 'M4', tipo: 'incidente', boton: 'Los agentes no reciben los avisos',
    servicio: 'Coordinación de Respuesta con Agentes de Tránsito', subcategoria: 'Falla en el canal de coordinación con agentes', impacto: 2, urgencia: 2 },
  { clave: 'reg_error', familia: 'M4', tipo: 'incidente', boton: 'Un accidente no quedó registrado',
    servicio: 'Registro e Historial de Accidentes y Bloqueos', subcategoria: 'Error en el registro de accidentes y bloqueos', impacto: 3, urgencia: 3 },
  { clave: 'inc_reglas', familia: 'M4', tipo: 'requerimiento', boton: 'Pedir ajuste de las reglas de detección',
    servicio: 'Gestión de Incidentes de Tráfico', subcategoria: 'Solicitud de ajuste de las reglas de detección', impacto: 3, urgencia: 4 },
  { clave: 'coo_inclusion', familia: 'M4', tipo: 'requerimiento', boton: 'Agregar agentes o grupos a los avisos',
    servicio: 'Coordinación de Respuesta con Agentes de Tránsito', subcategoria: 'Solicitud de inclusión de agentes o grupos en la coordinación', impacto: 3, urgencia: 3 },
  { clave: 'reg_consolidado', familia: 'M4', tipo: 'requerimiento', boton: 'Pedir consolidado de accidentes',
    servicio: 'Registro e Historial de Accidentes y Bloqueos', subcategoria: 'Solicitud de consolidado de accidentes y bloqueos', impacto: 3, urgencia: 4 },

  // M5 - App y Atención al Ciudadano
  { clave: 'app_caida', familia: 'M5', tipo: 'incidente', boton: 'La app no carga o tiene errores',
    servicio: 'Información de Movilidad al Ciudadano (App)', subcategoria: 'App ciudadana no disponible o con error', impacto: 2, urgencia: 2 },
  { clave: 'ale_falla', familia: 'M5', tipo: 'incidente', boton: 'No me llegan las alertas de tráfico',
    servicio: 'Alertas y Notificaciones de Tráfico', subcategoria: 'Alertas push no recibidas', impacto: 3, urgencia: 3 },
  { clave: 'ate_canal', familia: 'M5', tipo: 'incidente', boton: 'La línea o el correo de atención no funciona',
    servicio: 'Atención y Soporte al Ciudadano', subcategoria: 'Canal de atención al ciudadano no disponible', impacto: 2, urgencia: 3 },
  { clave: 'ate_consulta', familia: 'M5', tipo: 'requerimiento', boton: 'Tengo una duda sobre la app',
    servicio: 'Atención y Soporte al Ciudadano', subcategoria: 'Consulta u orientación al ciudadano', impacto: 3, urgencia: 4 },
  { clave: 'app_mejora', familia: 'M5', tipo: 'requerimiento', boton: 'Proponer una mejora para la app',
    servicio: 'Información de Movilidad al Ciudadano (App)', subcategoria: 'Solicitud de mejora de la app', impacto: 3, urgencia: 4 },
  { clave: 'ale_pedido', familia: 'M5', tipo: 'requerimiento', boton: 'Pedir una alerta o zona nueva',
    servicio: 'Alertas y Notificaciones de Tráfico', subcategoria: 'Solicitud de nueva alerta o zona de notificación', impacto: 3, urgencia: 4 }
];

const familiaPorClave = Object.fromEntries(FAMILIAS.map(f => [f.clave, f]));
const subtipoPorClave = Object.fromEntries(SUBTIPOS.map(s => [s.clave, s]));

function subtiposDeFamilia(claveFamilia) {
  return SUBTIPOS.filter(s => s.familia === claveFamilia);
}

// Calcula la prioridad y los tiempos de un subtipo usando la matriz
function evaluarImpacto(claveSubtipo) {
  const s = subtipoPorClave[claveSubtipo];
  if (!s) throw new Error(`Subtipo desconocido: ${claveSubtipo}`);
  const prioridad = MATRIZ_PRIORIDAD[s.impacto][s.urgencia];
  const nivel = NIVELES[prioridad];
  const tiempos = s.tipo === 'incidente' ? nivel.incidente : nivel.requerimiento;
  return {
    prioridad,
    categoria: nivel.categoria,
    color: nivel.color,
    impacto: s.impacto,
    urgencia: s.urgencia,
    textoImpacto: TEXTO_IMPACTO[s.impacto],
    textoUrgencia: TEXTO_URGENCIA[s.urgencia],
    tiempoRespuesta: tiempos.respuesta,
    tiempoSolucion: tiempos.solucion
  };
}

// Texto del catálogo para darle contexto al LLM (sin datos personales)
function catalogoParaLLM() {
  return FAMILIAS.map(f => {
    const lineas = subtiposDeFamilia(f.clave)
      .map(s => `  - ${s.clave}: ${s.boton} (${s.tipo}; servicio "${s.servicio}")`)
      .join('\n');
    return `${f.clave} ${f.nombre}:\n${lineas}`;
  }).join('\n');
}

function tablaSlaParaLLM() {
  return Object.entries(NIVELES).map(([p, n]) =>
    `P${p} ${n.categoria}: incidente respuesta ${n.incidente.respuesta} y solución ${n.incidente.solucion}; ` +
    `requerimiento respuesta ${n.requerimiento.respuesta} y solución ${n.requerimiento.solucion}`
  ).join('\n');
}

module.exports = {
  FAMILIAS,
  SUBTIPOS,
  NIVELES,
  MATRIZ_PRIORIDAD,
  familiaPorClave,
  subtipoPorClave,
  subtiposDeFamilia,
  evaluarImpacto,
  catalogoParaLLM,
  tablaSlaParaLLM
};
