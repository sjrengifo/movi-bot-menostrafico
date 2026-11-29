// Configuración central del bot. Todo sale del archivo .env
require('dotenv').config();

function requerida(nombre) {
  const valor = process.env[nombre];
  if (!valor) {
    throw new Error(`Falta la variable ${nombre} en el archivo .env`);
  }
  return valor;
}

module.exports = {
  telegramToken: requerida('TELEGRAM_BOT_TOKEN'),

  db: {
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'GuerillaPopayan_bot'
  },

  itop: {
    url: (process.env.ITOP_URL || 'http://localhost/itop/web').replace(/\/$/, ''),
    usuario: requerida('ITOP_USER'),
    clave: requerida('ITOP_PASSWORD'),
    // Organización cliente a la que se le abren los tickets
    organizacion: process.env.ITOP_ORG || 'Alcaldía de Santiago de Cali'
  },

  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
    modelo: process.env.GEMINI_MODEL || 'gemini-3.5-flash',
    // Si el modelo principal falla, se intenta con este
    modeloRespaldo: process.env.GEMINI_MODEL_RESPALDO || 'gemini-3.1-flash-lite',
    // Tiempo máximo de espera por respuesta (ms)
    timeoutMs: 12000
  },

  puerto: Number(process.env.PORT || 3000),

  // Umbrales de confianza del NLU (ver flujo del usuario en el enunciado)
  confianzaAlta: 0.75,
  confianzaMedia: 0.45,

  // Reintentos hacia iTop
  maxReintentos: 5,
  intervaloReintentosMs: 60 * 1000
};
