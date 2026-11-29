// Acceso a MySQL (XAMPP). Guarda tickets, estado de las conversaciones y bitácora.
const mysql = require('mysql');
const config = require('./config');

const pool = mysql.createPool({ ...config.db, connectionLimit: 5, charset: 'utf8mb4' });

function consulta(sql, params = []) {
  return new Promise((resolve, reject) => {
    pool.query(sql, params, (err, resultado) => (err ? reject(err) : resolve(resultado)));
  });
}

// Migraciones seguras: solo crean tablas o agregan columnas, nunca borran datos
async function migrar() {
  await consulta(`CREATE TABLE IF NOT EXISTS tickets (
    id INT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL, user_id VARCHAR(20) NOT NULL, phone VARCHAR(20) NOT NULL,
    incident_type VARCHAR(50) NOT NULL, sub_type VARCHAR(50) NOT NULL, description TEXT NOT NULL,
    category VARCHAR(20) NOT NULL, priority INT NOT NULL, resolution_time VARCHAR(20) NOT NULL,
    status VARCHAR(20) DEFAULT 'open',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`);

  // Columnas nuevas del proyecto final
  const columnas = {
    telegram_id: 'VARCHAR(30) NULL',
    chat_id: 'VARCHAR(30) NULL',
    family: 'VARCHAR(10) NULL',
    service: 'VARCHAR(120) NULL',
    subcategory: 'VARCHAR(150) NULL',
    ticket_class: 'VARCHAR(20) NULL',
    impact: 'INT NULL',
    urgency: 'INT NULL',
    response_time: 'VARCHAR(40) NULL',
    title: 'VARCHAR(255) NULL',
    channel: "VARCHAR(20) NOT NULL DEFAULT 'menu'",
    nlu_confidence: 'DECIMAL(4,2) NULL',
    itop_id: 'INT NULL',
    itop_ref: 'VARCHAR(20) NULL',
    itop_status: "VARCHAR(20) NOT NULL DEFAULT 'pendiente'",
    itop_retries: 'INT NOT NULL DEFAULT 0',
    itop_error: 'TEXT NULL'
  };
  const existentes = await consulta(
    'SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?',
    [config.db.database, 'tickets']
  );
  const nombres = existentes.map(c => c.COLUMN_NAME);
  for (const [col, tipo] of Object.entries(columnas)) {
    if (!nombres.includes(col)) await consulta(`ALTER TABLE tickets ADD COLUMN ${col} ${tipo}`);
  }
  // sub_type y resolution_time quedaban cortos para los textos del catálogo
  await consulta('ALTER TABLE tickets MODIFY sub_type VARCHAR(150) NOT NULL');
  await consulta('ALTER TABLE tickets MODIFY resolution_time VARCHAR(40) NOT NULL');

  await consulta(`CREATE TABLE IF NOT EXISTS conversations (
    telegram_id VARCHAR(30) PRIMARY KEY,
    state TEXT NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`);

  await consulta(`CREATE TABLE IF NOT EXISTS bot_log (
    id INT AUTO_INCREMENT PRIMARY KEY,
    telegram_id VARCHAR(30) NULL,
    direction VARCHAR(10) NOT NULL,
    message TEXT NULL,
    meta TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
}

// --- Estado de la conversación (persistido para no perderlo al reiniciar) ---
async function leerEstado(telegramId) {
  const filas = await consulta('SELECT state FROM conversations WHERE telegram_id = ?', [String(telegramId)]);
  return filas.length ? JSON.parse(filas[0].state) : null;
}

async function guardarEstado(telegramId, estado) {
  await consulta(
    'INSERT INTO conversations (telegram_id, state) VALUES (?, ?) ON DUPLICATE KEY UPDATE state = VALUES(state)',
    [String(telegramId), JSON.stringify(estado)]
  );
}

async function borrarEstado(telegramId) {
  await consulta('DELETE FROM conversations WHERE telegram_id = ?', [String(telegramId)]);
}

// --- Bitácora ---
async function registrar(telegramId, direccion, mensaje, meta = null) {
  try {
    await consulta('INSERT INTO bot_log (telegram_id, direction, message, meta) VALUES (?, ?, ?, ?)',
      [telegramId ? String(telegramId) : null, direccion, String(mensaje || '').slice(0, 4000), meta ? JSON.stringify(meta) : null]);
  } catch (err) {
    console.error('[DB] No se pudo escribir la bitácora:', err.message);
  }
}

// --- Tickets ---
async function insertarTicket(t) {
  const r = await consulta('INSERT INTO tickets SET ?', [t]);
  return r.insertId;
}

async function actualizarTicket(id, campos) {
  await consulta('UPDATE tickets SET ? WHERE id = ?', [campos, id]);
}

async function ticketsPendientes(maxReintentos) {
  return consulta(
    "SELECT * FROM tickets WHERE itop_status IN ('pendiente','error') AND itop_retries < ? AND telegram_id IS NOT NULL ORDER BY id",
    [maxReintentos]
  );
}

// Último ticket del usuario, para ofrecerle reutilizar sus datos
async function ultimosDatosUsuario(telegramId) {
  const filas = await consulta(
    'SELECT full_name, user_id, phone FROM tickets WHERE telegram_id = ? ORDER BY id DESC LIMIT 1',
    [String(telegramId)]
  );
  return filas[0] || null;
}

async function ticketDeUsuario(telegramId, ref) {
  const filas = await consulta('SELECT * FROM tickets WHERE telegram_id = ? AND itop_ref = ? LIMIT 1', [String(telegramId), ref]);
  return filas[0] || null;
}

async function ticketsDeUsuario(telegramId, limite = 5) {
  return consulta(
    'SELECT id, itop_ref, title, category, itop_status, created_at FROM tickets WHERE telegram_id = ? ORDER BY id DESC LIMIT ?',
    [String(telegramId), limite]
  );
}

async function ultimosTickets(limite = 20) {
  return consulta(
    'SELECT id, created_at, itop_ref, ticket_class, family, subcategory, category, priority, response_time, resolution_time, channel, nlu_confidence, itop_status FROM tickets ORDER BY id DESC LIMIT ?',
    [limite]
  );
}

async function ping() {
  await consulta('SELECT 1');
  return true;
}

module.exports = {
  consulta, migrar, leerEstado, guardarEstado, borrarEstado, registrar,
  insertarTicket, actualizarTicket, ticketsPendientes, ultimosDatosUsuario,
  ticketDeUsuario, ticketsDeUsuario, ultimosTickets, ping
};
