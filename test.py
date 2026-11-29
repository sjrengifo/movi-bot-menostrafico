# Prueba rápida del token del bot (Paso 2 de la guía).
# El token ya no va escrito en el código: se lee del archivo .env
import os
import telebot

def leer_token():
    token = os.environ.get("TELEGRAM_BOT_TOKEN")
    if token:
        return token
    with open(os.path.join(os.path.dirname(__file__), ".env"), encoding="utf-8") as f:
        for linea in f:
            if linea.startswith("TELEGRAM_BOT_TOKEN="):
                return linea.split("=", 1)[1].strip()
    raise SystemExit("No encontré TELEGRAM_BOT_TOKEN en el .env")

bot = telebot.TeleBot(leer_token())

@bot.message_handler(commands=['start'])
def send_welcome(message):
    bot.reply_to(message, "¡Hola! Soy Movi, el bot de MenosTrafico 🤖")

bot.polling()
