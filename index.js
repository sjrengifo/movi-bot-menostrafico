// Movi - Asistente virtual de MenosTrafico (Proyecto Final AIOps)
// Telegram + árbol de decisión + matriz de impacto + Gemini + iTop + MySQL + Express
//
// Arranque:  node index.js
// La versión de clase quedó guardada en legacy/index_fase_clase.js
const db = require('./src/db');
const itop = require('./src/itop');
const nlu = require('./src/nlu');
const tickets = require('./src/tickets');
const { iniciarServidor } = require('./src/server');

async function main() {
  // 1. Base de datos (crea o completa las tablas sin borrar datos)
  await db.migrar();
  console.log('MySQL listo (tablas tickets, conversations y bot_log)');

  // 2. iTop
  try {
    const ok = await itop.probarConexion();
    console.log(ok ? 'Conexión con iTop OK' : 'iTop rechazó las credenciales del bot');
  } catch (err) {
    console.error('No se pudo conectar con iTop (los tickets quedarán en cola):', err.message);
  }

  // 3. Gemini
  console.log(nlu.disponible() ? 'Gemini configurado' : 'Sin GEMINI_API_KEY: la IA queda desactivada');

  // 4. Telegram y reintentos hacia iTop
  const { notificar } = require('./src/bot');
  tickets.iniciarReintentos(notificar);

  // 5. Express
  iniciarServidor();
  console.log('Movi iniciado y escuchando en Telegram...');
}

main().catch(err => {
  console.error('Error al iniciar el bot:', err);
  process.exit(1);
});
