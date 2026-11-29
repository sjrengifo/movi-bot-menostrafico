require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');
const mysql = require('mysql');

// Configurar conexión a MySQL
const db = mysql.createConnection({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'GuerillaPopayan_bot'
});

db.connect(err => {
  if (err) throw err;
  console.log('Conectado a la base de datos MySQL');
});

// Crear el bot
const bot = new TelegramBot(process.env.TELEGRAM_BOT_TOKEN, {polling: true});

// Estados y datos de usuarios
const userStates = {};

// Opciones del menú
const mainMenu = {
  reply_markup: {
    inline_keyboard: [
      [{text: '1. Brecha de Seguridad', callback_data: 'security'}],
      [{text: '2. Caída de Servicio', callback_data: 'service'}],
      [{text: '3. Daño Ambiental', callback_data: 'environment'}]
    ]
  }
};

const securitySubMenu = {
  reply_markup: {
    inline_keyboard: [
      [{text: 'a. Intrusión', callback_data: 'intrusion'}],
      [{text: 'b. Robo de información', callback_data: 'data_theft'}],
      [{text: 'c. Otro caso', callback_data: 'other_security'}]
    ]
  }
};

const serviceSubMenu = {
  reply_markup: {
    inline_keyboard: [
      [{text: 'a. Servicio no carga', callback_data: 'not_loading'}],
      [{text: 'b. Error 401', callback_data: 'error_401'}],
      [{text: 'c. Otro problema', callback_data: 'other_service'}]
    ]
  }
};

const environmentSubMenu = {
  reply_markup: {
    inline_keyboard: [
      [{text: 'a. Plaga animal o biológica', callback_data: 'pest'}],
      [{text: 'b. Incendio o inundación', callback_data: 'fire_flood'}],
      [{text: 'c. Otro daño ambiental', callback_data: 'other_environment'}]
    ]
  }
};

// Determinar impacto
function getImpact(incidentType, subType) {
  const impacts = {
    security: {
      intrusion: {category: 'Alta', priority: 1, time: '2 horas'},
      data_theft: {category: 'Crítica', priority: 1, time: '1 hora'},
      other_security: {category: 'Media', priority: 2, time: '4 horas'}
    },
    service: {
      not_loading: {category: 'Media', priority: 2, time: '4 horas'},
      error_401: {category: 'Alta', priority: 1, time: '2 horas'},
      other_service: {category: 'Baja', priority: 3, time: '8 horas'}
    },
    environment: {
      pest: {category: 'Baja', priority: 3, time: '24 horas'},
      fire_flood: {category: 'Crítica', priority: 1, time: '30 minutos'},
      other_environment: {category: 'Media', priority: 2, time: '12 horas'}
    }
  };
  
  return impacts[incidentType][subType] || {category: 'Media', priority: 2, time: '8 horas'};
}

// Manejador de mensajes
bot.on('message', (msg) => {
  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const text = msg.text;

  if (!userStates[userId]) {
    userStates[userId] = {step: 'start'};
    bot.sendMessage(chatId, '¡Hola! Soy Smart, tu asistente de Smart City. ¿En qué puedo colaborarte hoy?', mainMenu);
    return;
  }

  const userState = userStates[userId];

  switch (userState.step) {
    case 'awaiting_name':
      userState.name = text;
      userState.step = 'awaiting_id';
      bot.sendMessage(chatId, 'Por favor ingresa tu número de cédula:');
      break;
      
    case 'awaiting_id':
      userState.idNumber = text;
      userState.step = 'awaiting_phone';
      bot.sendMessage(chatId, 'Por favor ingresa tu número de teléfono:');
      break;
      
    case 'awaiting_phone':
      userState.phone = text;
      userState.step = 'awaiting_subtype';
      
      if (userState.incidentType === 'security') {
        bot.sendMessage(chatId, 'Selecciona el tipo de brecha de seguridad:', securitySubMenu);
      } else if (userState.incidentType === 'service') {
        bot.sendMessage(chatId, 'Selecciona el tipo de caída de servicio:', serviceSubMenu);
      } else {
        bot.sendMessage(chatId, 'Selecciona el tipo de daño ambiental:', environmentSubMenu);
      }
      break;
      
    case 'awaiting_other':
      userState.subType = `Otro: ${text}`;
      userState.step = 'awaiting_description';
      bot.sendMessage(chatId, 'Por favor describe el problema con detalle:');
      break;
      
    case 'awaiting_description':
      userState.description = text;
      saveTicket(chatId, userId);
      break;
  }
});

// Manejador de botones
bot.on('callback_query', (query) => {
  const chatId = query.message.chat.id;
  const userId = query.from.id;
  const data = query.data;

  if (!userStates[userId]) {
    userStates[userId] = {step: 'start'};
  }

  const userState = userStates[userId];

  if (['security', 'service', 'environment'].includes(data)) {
    userState.incidentType = data;
    userState.step = 'awaiting_name';
    bot.sendMessage(chatId, 'Por favor ingresa tu nombre completo:');
  } 
  else if (data.startsWith('other_')) {
    userState.step = 'awaiting_other';
    bot.sendMessage(chatId, 'Por favor especifica el tipo de problema:');
  }
  else {
    userState.subType = data;
    userState.step = 'awaiting_description';
    bot.sendMessage(chatId, 'Por favor describe el problema con detalle:');
  }

  bot.answerCallbackQuery(query.id);
});

// Guardar ticket en la base de datos
function saveTicket(chatId, userId) {
  const userState = userStates[userId];
  const impact = getImpact(userState.incidentType, userState.subType);

  const ticket = {
    full_name: userState.name,
    user_id: userState.idNumber,
    phone: userState.phone,
    incident_type: userState.incidentType,
    sub_type: userState.subType,
    description: userState.description,
    category: impact.category,
    priority: impact.priority,
    resolution_time: impact.time,
    status: 'open',
    created_at: new Date()
  };

  db.query('INSERT INTO tickets SET ?', ticket, (err, result) => {
    if (err) {
      console.error(err);
      bot.sendMessage(chatId, 'Ocurrió un error al guardar tu ticket. Por favor intenta nuevamente.');
      return;
    }

    const ticketId = result.insertId;
    const response = `
✅ <b>Ticket creado exitosamente</b> ✅

<b>ID del Ticket:</b> ${ticketId}
<b>Nombre:</b> ${ticket.full_name}
<b>Cédula:</b> ${ticket.user_id}
<b>Teléfono:</b> ${ticket.phone}
<b>Tipo de incidente:</b> ${ticket.incident_type}
<b>Subtipo:</b> ${ticket.sub_type}
<b>Descripción:</b> ${ticket.description}

<b>Impacto:</b>
- <b>Categoría:</b> ${ticket.category}
- <b>Prioridad:</b> ${ticket.priority}
- <b>Tiempo de resolución:</b> ${ticket.resolution_time}

Nuestro equipo está trabajando en tu solicitud. Gracias por reportarlo.
    `;

    bot.sendMessage(chatId, response, {parse_mode: 'HTML'});
    delete userStates[userId];
  });
}

console.log('Bot iniciado y escuchando...');