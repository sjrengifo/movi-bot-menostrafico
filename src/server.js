// Backend Express: salud del sistema y consulta rápida de tickets para la demo
const express = require('express');
const config = require('./config');
const db = require('./db');
const itop = require('./itop');
const nlu = require('./nlu');

function iniciarServidor() {
  const app = express();

  // Estado de cada componente de la arquitectura
  app.get('/health', async (req, res) => {
    const estado = { telegram: 'ok', mysql: 'error', itop: 'error', gemini: nlu.disponible() ? 'configurado' : 'sin API key' };
    try { await db.ping(); estado.mysql = 'ok'; } catch (e) { estado.mysql = e.message; }
    try { estado.itop = (await itop.probarConexion()) ? 'ok' : 'credenciales rechazadas'; } catch (e) { estado.itop = e.message; }
    res.json(estado);
  });

  // Últimos tickets registrados por el bot (sin datos personales)
  app.get('/tickets', async (req, res) => {
    try {
      res.json(await db.ultimosTickets(Number(req.query.limite) || 20));
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/', (req, res) => res.send('Movi - bot de MenosTrafico. Rutas: /health y /tickets'));

  // Solo escucha en el propio computador
  app.listen(config.puerto, '127.0.0.1', () =>
    console.log(`Servidor Express en http://localhost:${config.puerto} (rutas /health y /tickets)`));
}

module.exports = { iniciarServidor };
