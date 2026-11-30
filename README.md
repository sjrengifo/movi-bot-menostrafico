# Movi · Asistente virtual de MenosTrafico

Bot de Telegram para la mesa de servicio del Sistema de Gestión del Tráfico Vehicular de Cali.
Proyecto final del curso **Operaciones de TI – Introducción a AIOps**.

Movi entiende lo que el usuario escribe con sus palabras (Gemini), lo ubica en el catálogo de
servicios con un árbol de decisión, ofrece una solución guiada cuando existe y, si el caso no se
resuelve, abre automáticamente el ticket en **iTop** con la prioridad que fija la matriz de impacto.

> El LLM interpreta; el árbol y la matriz deciden; iTop recibe el ticket.

📄 **Documentación completa:** [docs/documentacion.pdf](docs/documentacion.pdf)

## Arquitectura

```
Usuario (Telegram)
      │
      ▼
src/bot.js ── orquestador: estado de la conversación, menús y comandos
      ├── src/nlu.js ────────► Gemini: devuelve JSON {intención, familia, subtipo, confianza}
      ├── src/catalog.js       catálogo M1–M5 + matriz impacto × urgencia → prioridad y SLA
      ├── src/knowledge.js     soluciones guiadas por subtipo
      └── src/tickets.js ────► src/itop.js: API REST de iTop (core/create, con reintentos)
                         └───► src/db.js: MySQL (tickets, conversaciones y bitácora)
src/server.js ── Express: /health y /tickets
```

| Componente | Tecnología |
|---|---|
| Canal | Telegram (`node-telegram-bot-api`) |
| Backend | Node.js + Express |
| IA (NLU) | Google Gemini (`@google/genai`), con modelo de respaldo |
| ITSM | iTop 3.2 (módulos ITIL de requerimientos e incidentes) vía REST |
| Base de datos | MySQL (XAMPP) |

## Flujo del usuario

1. El usuario escribe su caso o elige una opción del menú.
2. Gemini clasifica el texto:
   - **Confianza alta:** el bot confirma el subtipo con botones Sí / No.
   - **Confianza media:** muestra el submenú de la familia detectada.
   - **Confianza baja o error:** muestra el menú principal.
3. Si el subtipo tiene solución guiada, el bot muestra los pasos y pregunta si se resolvió.
4. Si no se resolvió, pide los datos que falten, aplica la matriz y crea el ticket en iTop
   (`Incident` si algo falla, `UserRequest` si es una solicitud).
5. El usuario recibe el número de caso (por ejemplo `I-000018`) con su prioridad y tiempos.
   Con `/estado <número>` consulta cómo va.

Antes de enviar el texto a Gemini se ocultan cédulas, teléfonos y correos. La IA nunca fija la
prioridad ni los tiempos: eso lo decide siempre `src/catalog.js`.

## Catálogo y matriz de impacto

Cinco familias de servicio (nivel 1) con incidentes y requerimientos (nivel 2):
📡 Monitoreo del Tráfico · 📊 Reportes y Análisis · 🚦 Semáforos · 🚧 Accidentes y Bloqueos ·
📱 App y Atención al Ciudadano.

| Prioridad | Categoría | Incidente (respuesta / solución) | Requerimiento (respuesta / solución) |
|---|---|---|---|
| P1 | 🔴 Crítica | 15 min / 2 h | 30 min / 4 h |
| P2 | 🟠 Alta | 30 min / 4 h | 1 h / 8 h |
| P3 | 🟡 Media | 2 h / 8 h | 4 h / 24 h |
| P4 | 🟢 Baja | 8 h / 5 días hábiles | 8 h / 5 días hábiles |

La prioridad sale de impacto (1 = departamento o zona, 2 = servicio, 3 = persona) × urgencia
(1 = crítica … 4 = baja), igual que en iTop.

## Instalación

Requisitos: Node.js 20 o superior, XAMPP (MySQL y Apache) con iTop instalado, un bot creado con
@BotFather y una API key de Gemini.

```bash
npm install
cp .env.example .env     # completar los valores
node index.js
```

Al arrancar, el bot crea o completa las tablas de MySQL, prueba la conexión con iTop y queda
escuchando en Telegram. El estado de cada componente se ve en `http://localhost:3000/health`.

En iTop se necesita un usuario con el perfil **REST Services User** y la organización cliente
indicada en `ITOP_ORG`, con los servicios y subcategorías del catálogo.

### Comandos del bot

| Comando | Qué hace |
|---|---|
| `/start`, `/menu` | Muestra el menú principal |
| `/estado R-000016` | Consulta el estado de un caso en iTop |
| `/cancelar` | Cancela el caso en curso |
| `/ayuda` | Muestra la ayuda |

`test.py` es la prueba rápida del token de la guía de clase (`python test.py` responde a `/start`).
La versión del bot hecha en clase está en `legacy/index_fase_clase.js`.

## Evidencias

🎥 **Video de la demo:** https://drive.google.com/file/d/1-JkJLFzLawUsMIZk_WirrGbRwQ95IWag/view?usp=sharing

| | |
|---|---|
| ![Panel de iTop](evidencias/01_itop_panel.jpg) | ![Menú principal de Movi](evidencias/02_menu_principal.jpg) |
| Panel de iTop antes de la demo | Bienvenida y menú principal en Telegram |
| ![Submenú de la familia App](evidencias/03_submenu_app.jpg) | ![Caso descrito con IA](evidencias/04_caso_con_ia.jpg) |
| Segundo nivel del árbol (incidentes ⚠️ y requerimientos 📝) | El usuario describe su caso y Gemini lo clasifica |
