// Base de conocimiento: soluciones guiadas por subtipo.
// Si un subtipo tiene solución guiada, el bot la muestra primero y pregunta si se resolvió.
// Si no se resolvió (o no tiene), el caso termina en un ticket de iTop.
//
// Los casos críticos (por ejemplo, una zona sin monitoreo o un semáforo fallando)
// NO tienen solución guiada a propósito: van directo a ticket para no demorar la atención.

const SOLUCIONES = {
  ale_falla: {
    titulo: 'Revisemos por qué no te llegan las alertas',
    pasos: [
      'Abre los ajustes de tu celular, busca la App Smart Traffic y confirma que las notificaciones estén activadas.',
      'Dentro de la app entra a Perfil → Alertas y revisa que tengas al menos una ruta o zona guardada.',
      'Desactiva el ahorro de batería para la app, porque en algunos Android bloquea las notificaciones en segundo plano.',
      'Actualiza la app a la última versión desde Play Store o App Store.',
      'Cierra sesión y vuelve a entrar para que se renueve el registro de notificaciones.'
    ]
  },
  app_caida: {
    titulo: 'Probemos esto antes de escalar la falla de la app',
    pasos: [
      'Revisa que tengas conexión a internet abriendo cualquier otra página o app.',
      'Cierra la app por completo y vuelve a abrirla.',
      'Actualiza la App Smart Traffic a la última versión.',
      'Si usas Android, ve a Ajustes → Apps → Smart Traffic → Almacenamiento y borra la caché.',
      'Si la app sigue sin cargar, no es un problema de tu celular y lo escalamos.'
    ]
  },
  ate_consulta: {
    titulo: 'Estas son las dudas más frecuentes de la App Smart Traffic',
    pasos: [
      'Para activar las alertas: Perfil → Alertas → Agregar ruta o zona, y acepta el permiso de notificaciones.',
      'Para ver el estado del tráfico: en la pantalla principal, los colores del mapa van de verde (fluido) a rojo (congestionado).',
      'Para planear una ruta: toca Buscar, escribe el destino y la app te muestra el tiempo estimado con el tráfico actual.',
      'La información se actualiza como máximo cada 60 segundos.',
      'Si tu duda es otra, cuéntamela y la dejamos registrada para que te respondan.'
    ]
  },
  his_error: {
    titulo: 'Algunas consultas históricas fallan por el tamaño del rango',
    pasos: [
      'Intenta consultar un rango de fechas más corto, por ejemplo una semana a la vez.',
      'Filtra por zona o por intersección en lugar de consultar toda la ciudad.',
      'Recarga el tablero e inicia sesión de nuevo con tu usuario municipal.',
      'Si necesitas un periodo muy largo, es mejor pedir una extracción de datos históricos.'
    ]
  },
  tab_error: {
    titulo: 'Revisemos el tablero de Power BI',
    pasos: [
      'Mira la fecha de "Última actualización" en la parte de arriba del tablero.',
      'Los tableros se actualizan una vez al día. Si la fecha es de hoy o de ayer, el dato está al día.',
      'Usa el botón Actualizar del navegador y vuelve a abrir el tablero desde el enlace de SharePoint.',
      'Si la última actualización tiene más de un día, es una falla y la escalamos.'
    ]
  },
  rep_error: {
    titulo: 'Antes de reportar el informe, revisa esto',
    pasos: [
      'El informe mensual se entrega en máximo 5 días hábiles después del cierre del mes.',
      'Si todavía no se cumple ese plazo, el informe aún está dentro del tiempo pactado.',
      'Revisa la carpeta de informes en SharePoint de la Secretaría de Movilidad, que es donde se publica.',
      'Si ya pasó el plazo o el informe tiene datos errados, lo escalamos.'
    ]
  },
  pla_pedido: {
    titulo: 'Así se pide un plan semafórico especial',
    pasos: [
      'El plan se debe pedir con al menos 48 horas de anticipación.',
      'Ten a la mano el corredor o las calles afectadas, la fecha y hora de inicio y de fin, y el motivo (obra, evento o cierre).',
      'La ingeniera de tráfico prepara el plan y lo deja programado para que se active solo.',
      'Si ya tienes estos datos, sigamos para dejar la solicitud registrada.'
    ]
  },
  mon_acceso: {
    titulo: 'Sobre el acceso al tablero de monitoreo',
    pasos: [
      'El acceso se da con tu usuario municipal de Microsoft 365, porque el tablero está federado con Entra ID.',
      'Si ya tienes usuario y solo no puedes entrar, prueba cerrar sesión de Microsoft y volver a entrar.',
      'Si es un acceso nuevo, lo debe aprobar la Secretaría de Movilidad y lo dejamos registrado como requerimiento.'
    ]
  },
  cam_acceso: {
    titulo: 'Sobre el acceso a las cámaras en vivo',
    pasos: [
      'El video en vivo se ve dentro del dashboard del Centro de Control con tu usuario municipal.',
      'Los permisos de video son más restringidos que los del tablero, así que siempre necesitan aprobación.',
      'Sigamos para dejar la solicitud registrada.'
    ]
  }
};

// Información general que puede usar el LLM para responder preguntas
const INFO_GENERAL = `
MenosTrafico S.A.S. opera el Sistema de Gestión del Tráfico Vehicular para la Alcaldía de Santiago de Cali.
El servicio funciona 24/7 sobre 493 intersecciones agrupadas en 10 zonas, con sensores IoT, cámaras con radar,
controladores semafóricos ATC, 10 gateways zonales, red de fibra óptica con respaldo 5G y una plataforma en AWS.
La mesa de servicio usa iTop (ITIL) como punto único de contacto, con atención por Telegram, teléfono 24/7, correo y portal.
Niveles de soporte: N1 Centro de Control, N2 ingeniería y analítica, N3 especialistas y proveedores (TecniVial, RedFibra Andina, AWS, CiberGuard, Mobile Labs).
Metas de disponibilidad: monitoreo, control y plataforma al menos 99.5 %; app ciudadana al menos 99 %; conectividad al menos 99.9 %.
La app ciudadana se llama App Smart Traffic (iOS y Android) y actualiza la información en máximo 60 segundos.
Un incidente es algo que dejó de funcionar o funciona peor de lo pactado. Un requerimiento es pedir algo estándar sin que nada esté fallando.
Para emergencias en la vía (accidentes con heridos) se debe llamar al 123; el bot no reemplaza la línea de emergencias.
`.trim();

function tieneSolucion(claveSubtipo) {
  return Boolean(SOLUCIONES[claveSubtipo]);
}

function solucion(claveSubtipo) {
  return SOLUCIONES[claveSubtipo] || null;
}

module.exports = { SOLUCIONES, INFO_GENERAL, tieneSolucion, solucion };
