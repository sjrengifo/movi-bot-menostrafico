// NLU con Gemini: interpreta el texto libre del usuario y devuelve un JSON.
// El LLM solo propone intención, familia y subtipo con un nivel de confianza.
// La prioridad y los tiempos los fija siempre la matriz de catalog.js.
const { GoogleGenAI, Type } = require('@google/genai');
const config = require('./config');
const catalogo = require('./catalog');
const { INFO_GENERAL } = require('./knowledge');

const ai = config.gemini.apiKey ? new GoogleGenAI({ apiKey: config.gemini.apiKey }) : null;

const CLAVES_SUBTIPO = catalogo.SUBTIPOS.map(s => s.clave);
const CLAVES_FAMILIA = catalogo.FAMILIAS.map(f => f.clave);

const INSTRUCCIONES = `
Eres Movi, el asistente virtual de MenosTrafico para el Sistema de Gestión del Tráfico Vehicular de Cali.
Tu trabajo es entender lo que escribe el usuario y clasificarlo. Responde SOLO con el JSON pedido.

Intenciones posibles:
- "reportar": el usuario cuenta una falla o pide algo que debe quedar como caso (incidente o requerimiento).
- "pregunta": el usuario pregunta algo general sobre el servicio, los tiempos o cómo funciona algo.
- "estado": el usuario quiere saber cómo va un caso (puede mencionar un número como R-000016 o I-000007).
- "saludo": solo saluda o agradece.
- "otro": no tiene relación con el servicio.

Para "reportar" elige UN subtipo del catálogo (usa exactamente la clave) y su familia.
Recuerda: un incidente es algo que dejó de funcionar o funciona peor de lo pactado;
un requerimiento es pedir algo estándar (acceso, reporte, cambio programado, orientación) sin que nada falle.
Si no estás seguro del subtipo pero sí de la familia, deja una confianza media (entre 0.45 y 0.75).
Si no sabes ni la familia, usa confianza baja (menos de 0.45).

Para "pregunta" y "saludo" escribe una respuesta corta, amable y en español de Colombia,
usando SOLO la información de abajo. Si la respuesta no está ahí, dilo y ofrece registrar el caso.
Nunca inventes tiempos, precios ni datos que no estén en la información.

Catálogo (familia, clave del subtipo y descripción):
${catalogo.catalogoParaLLM()}

Tiempos de atención por prioridad:
${catalogo.tablaSlaParaLLM()}

Información del servicio:
${INFO_GENERAL}
`.trim();

const ESQUEMA = {
  type: Type.OBJECT,
  properties: {
    intencion: { type: Type.STRING, enum: ['reportar', 'pregunta', 'estado', 'saludo', 'otro'] },
    familia: { type: Type.STRING, description: 'Clave de familia M1 a M5, o vacío' },
    subtipo: { type: Type.STRING, description: 'Clave exacta del subtipo del catálogo, o vacío' },
    confianza: { type: Type.NUMBER, description: 'Entre 0 y 1' },
    resumen: { type: Type.STRING, description: 'Título corto del caso, máximo 80 caracteres' },
    respuesta: { type: Type.STRING, description: 'Respuesta para preguntas o saludos, o vacío' },
    referencia: { type: Type.STRING, description: 'Número de caso mencionado (R-, I-), o vacío' }
  },
  required: ['intencion', 'familia', 'subtipo', 'confianza', 'resumen', 'respuesta', 'referencia']
};

// Quita datos personales antes de enviar el texto al LLM (Ley 1581 de 2013)
function anonimizar(texto) {
  return String(texto || '')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[correo]')
    .replace(/\b\d[\d .-]{6,}\d\b/g, '[número]')
    .slice(0, 1500);
}

async function interpretar(texto) {
  if (!ai) {
    return { intencion: 'otro', familia: '', subtipo: '', confianza: 0, resumen: '', respuesta: '', referencia: '', error: 'sin_api_key' };
  }
  try {
    const pedir = modelo => ai.models.generateContent({
      model: modelo,
      contents: anonimizar(texto),
      config: {
        systemInstruction: INSTRUCCIONES,
        responseMimeType: 'application/json',
        responseSchema: ESQUEMA,
        temperature: 0.2,
        httpOptions: { timeout: config.gemini.timeoutMs }
      }
    });
    let r;
    try {
      r = await pedir(config.gemini.modelo);
    } catch (err) {
      console.error(`[NLU] Falló ${config.gemini.modelo}, probando ${config.gemini.modeloRespaldo}:`, err.message.slice(0, 120));
      r = await pedir(config.gemini.modeloRespaldo);
    }
    const datos = JSON.parse(r.text);

    // Validación: nunca confiamos ciegamente en la salida del modelo
    if (!CLAVES_SUBTIPO.includes(datos.subtipo)) datos.subtipo = '';
    if (!CLAVES_FAMILIA.includes(datos.familia)) datos.familia = '';
    if (datos.subtipo) datos.familia = catalogo.subtipoPorClave[datos.subtipo].familia;
    datos.confianza = Math.max(0, Math.min(1, Number(datos.confianza) || 0));
    if (datos.intencion === 'reportar' && !datos.subtipo) {
      datos.confianza = Math.min(datos.confianza, datos.familia ? 0.6 : 0.3);
    }
    datos.resumen = String(datos.resumen || '').slice(0, 80);
    datos.referencia = String(datos.referencia || '').toUpperCase().trim();
    return datos;
  } catch (err) {
    console.error('[NLU] Error con Gemini:', err.message);
    return { intencion: 'otro', familia: '', subtipo: '', confianza: 0, resumen: '', respuesta: '', referencia: '', error: err.message };
  }
}

module.exports = { interpretar, anonimizar, disponible: () => Boolean(ai) };
