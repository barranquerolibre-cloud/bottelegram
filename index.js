import "dotenv/config";
import TelegramBot from "node-telegram-bot-api";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/* =====================================================
   LEXCOM ASISTENTE — Bot de Telegram
   Tema: Derecho Comercial Colombiano
   Proyecto académico
   ===================================================== */

const BOT_TOKEN = process.env.BOT_TOKEN;
const APP_NAME = process.env.APP_NAME || "LexCom Asistente";
const OWNER_ID = process.env.OWNER_ID || null;

if (!BOT_TOKEN) {
  console.error("❌ Falta BOT_TOKEN en el archivo .env");
  process.exit(1);
}

/* =====================================================
   INFORMACIÓN DEL CREADOR / AUTOR DEL BOT
   ===================================================== */

const CREATOR_INFO = {
  nombre: "Willington Herrera Arroyave",
  cedula: "98658912",
  direccion: "Calle 55 Sur # 33 - 33, La Estrella, Antioquia",
  materia: "Especialización en Inteligencia Artificial en Derecho",
  universidad: "Universidad de Envigado",
  proyecto: "Bot académico de Telegram para consultas informativas sobre Derecho Comercial Colombiano",
};

function formatCreatorInfo() {
  return `👨‍💻 Información del creador del bot

Nombre:
${CREATOR_INFO.nombre}

Cédula:
${CREATOR_INFO.cedula}

Dirección:
${CREATOR_INFO.direccion}

Materia de desarrollo:
${CREATOR_INFO.materia}

Universidad:
${CREATOR_INFO.universidad}

Proyecto:
${CREATOR_INFO.proyecto}

📌 Este bot fue desarrollado como herramienta académica para demostrar el uso de inteligencia artificial y automatización conversacional aplicada al campo del Derecho Comercial.`;
}

/* =====================================================
   CONFIGURACIÓN DEL BOT
   ===================================================== */

const bot = new TelegramBot(BOT_TOKEN, {
  polling: {
    interval: 300,
    autoStart: true,
    params: {
      timeout: 10,
    },
  },
});

/* =====================================================
   SERVIDOR EXPRESS PARA RENDER
   ===================================================== */

const app = express();
const PORT = process.env.PORT || 3000;

app.get("/", (req, res) => {
  res.status(200).send(`${APP_NAME} activo ✅`);
});

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
    bot: APP_NAME,
    topic: "Derecho Comercial Colombiano",
    creator: CREATOR_INFO.nombre,
    university: CREATOR_INFO.universidad,
    uptime: process.uptime(),
    date: new Date().toISOString(),
  });
});

app.listen(PORT, () => {
  console.log(`🌐 Servidor HTTP activo en puerto ${PORT}`);
});

/* =====================================================
   CONFIGURACIÓN GENERAL
   ===================================================== */

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOG_DIR = path.join(__dirname, "logs");
const LOG_FILE = path.join(LOG_DIR, "questions.jsonl");

if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

const stats = {
  startedAt: new Date(),
  totalMessages: 0,
  totalQuestions: 0,
  totalCallbacks: 0,
  totalErrors: 0,
};

const userRateLimit = new Map();
const quizSessions = new Map();

const DISCLAIMER =
  "\n\n📌 Nota importante: Esta respuesta tiene fines informativos y académicos. No constituye asesoría jurídica personalizada ni reemplaza la consulta con un abogado.";

const SHORT_DISCLAIMER =
  "📌 Información académica y orientativa. No reemplaza asesoría jurídica profesional.";

/* =====================================================
   UTILIDADES
   ===================================================== */

function normalizeText(text = "") {
  return text
    .toString()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function logQuestion(msg, detectedTopic = null) {
  const log = {
    date: new Date().toISOString(),
    chatId: msg.chat?.id,
    userId: msg.from?.id,
    username: msg.from?.username || null,
    firstName: msg.from?.first_name || null,
    text: msg.text || null,
    detectedTopic,
  };

  fs.appendFileSync(LOG_FILE, JSON.stringify(log) + "\n", "utf8");
}

function isOwner(userId) {
  if (!OWNER_ID) return false;
  return String(userId) === String(OWNER_ID);
}

function checkRateLimit(userId) {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxMessages = 18;

  const current = userRateLimit.get(userId) || {
    count: 0,
    start: now,
  };

  if (now - current.start > windowMs) {
    userRateLimit.set(userId, {
      count: 1,
      start: now,
    });
    return true;
  }

  current.count += 1;
  userRateLimit.set(userId, current);

  return current.count <= maxMessages;
}

function buildMainKeyboard() {
  return {
    reply_markup: {
      inline_keyboard: [
        [
          { text: "📚 Ver temas", callback_data: "menu:topics" },
          { text: "📖 Glosario", callback_data: "menu:glossary" },
        ],
        [
          { text: "🧠 Quiz", callback_data: "quiz:start" },
          { text: "⚖️ Caso práctico", callback_data: "menu:case" },
        ],
        [
          { text: "👨‍💻 Creador", callback_data: "menu:creator" },
          { text: "🔎 Fuentes", callback_data: "menu:sources" },
        ],
        [
          { text: "ℹ️ Ayuda", callback_data: "menu:help" },
        ],
      ],
    },
  };
}

function buildTopicsKeyboard() {
  const rows = TOPICS.map((topic) => [
    {
      text: topic.button,
      callback_data: `topic:${topic.id}`,
    },
  ]);

  rows.push([{ text: "⬅️ Volver al inicio", callback_data: "menu:home" }]);

  return {
    reply_markup: {
      inline_keyboard: rows,
    },
  };
}

function sendLongMessage(chatId, text, options = {}) {
  const limit = 3900;

  if (text.length <= limit) {
    return bot.sendMessage(chatId, text, options);
  }

  const chunks = [];
  let current = "";

  for (const paragraph of text.split("\n\n")) {
    if ((current + "\n\n" + paragraph).length > limit) {
      chunks.push(current);
      current = paragraph;
    } else {
      current += current ? "\n\n" + paragraph : paragraph;
    }
  }

  if (current) chunks.push(current);

  return chunks.reduce((promise, chunk) => {
    return promise.then(() => bot.sendMessage(chatId, chunk, options));
  }, Promise.resolve());
}

/* =====================================================
   BASE DE CONOCIMIENTO
   ===================================================== */

const TOPICS = [
  {
    id: "comerciantes",
    button: "👤 Comerciantes",
    title: "Comerciantes y actos mercantiles",
    keywords: [
      "comerciante",
      "comerciantes",
      "acto mercantil",
      "actos mercantiles",
      "actividad mercantil",
      "actividad comercial",
      "empresa mercantil",
    ],
    answer: `👤 Comerciantes y actos mercantiles

En derecho comercial, el comerciante es la persona natural o jurídica que realiza actos mercantiles de manera habitual y profesional.

Un acto mercantil es una actividad que la ley reconoce como propia del comercio, por ejemplo la compra y venta de bienes con ánimo de lucro, la intermediación comercial, algunas operaciones bancarias, la actividad empresarial organizada y ciertos contratos propios del tráfico mercantil.

Puntos clave:
• La habitualidad es importante: no basta un acto aislado.
• El comerciante suele tener deberes formales.
• Entre esos deberes pueden estar matricularse en el registro mercantil, llevar contabilidad y conservar documentos de su actividad.
• La finalidad principal es ordenar y dar seguridad jurídica a la actividad económica.

Ejemplo:
Si una persona compra productos para revenderlos de forma constante, organizada y con ánimo de lucro, puede ser considerada comerciante.`,
  },
  {
    id: "registro",
    button: "🧾 Registro mercantil",
    title: "Registro mercantil",
    keywords: [
      "registro mercantil",
      "matricula mercantil",
      "renovacion mercantil",
      "camara de comercio",
      "certificado de existencia",
      "certificado camara",
    ],
    answer: `🧾 Registro mercantil

El registro mercantil es un mecanismo de publicidad legal mediante el cual se inscriben comerciantes, establecimientos de comercio y ciertos actos o documentos relacionados con la actividad mercantil.

Su importancia está en que permite:
• Identificar formalmente a comerciantes y empresas.
• Dar publicidad a actos relevantes.
• Facilitar la confianza en las relaciones comerciales.
• Consultar información básica sobre una empresa o establecimiento.
• Soportar trámites comerciales, bancarios y contractuales.

Ejemplo:
Cuando una empresa se constituye o un comerciante inicia formalmente su actividad, normalmente debe realizar su matrícula mercantil ante la cámara de comercio correspondiente.

También es común que se renueve periódicamente, según las reglas aplicables.`,
  },
  {
    id: "sociedades",
    button: "🏢 Sociedades",
    title: "Sociedades comerciales",
    keywords: [
      "sociedad",
      "sociedades",
      "sociedad comercial",
      "sas",
      "sociedad anonima",
      "limitada",
      "socios",
      "accionistas",
      "representante legal",
    ],
    answer: `🏢 Sociedades comerciales

Una sociedad comercial es una persona jurídica creada por una o varias personas para desarrollar actividades económicas o mercantiles.

Aspectos importantes:
• Tiene una identidad jurídica diferente a la de sus socios o accionistas.
• Puede celebrar contratos, adquirir obligaciones y ejercer derechos.
• Debe tener reglas de administración, capital, objeto social y representación.
• Según el tipo societario, cambia el alcance de la responsabilidad de los socios.

Tipos frecuentes:
• Sociedad por Acciones Simplificada, conocida como S.A.S.
• Sociedad Limitada.
• Sociedad Anónima.
• Sociedad Colectiva.
• Sociedad en Comandita.

Ejemplo:
Una S.A.S. puede ser constituida para prestar servicios tecnológicos, vender productos, operar una tienda o desarrollar cualquier actividad lícita definida en su objeto social.`,
  },
  {
    id: "establecimiento",
    button: "🏬 Establecimiento",
    title: "Establecimiento de comercio",
    keywords: [
      "establecimiento de comercio",
      "local comercial",
      "negocio",
      "punto de venta",
      "nombre comercial",
      "clientela",
    ],
    answer: `🏬 Establecimiento de comercio

El establecimiento de comercio es el conjunto de bienes organizados por el empresario para desarrollar los fines de la empresa.

Puede incluir:
• Nombre comercial.
• Enseña o marca visible del negocio.
• Mercancías.
• Mobiliario.
• Equipos.
• Contratos.
• Clientela.
• Derechos y activos relacionados con la operación.

No debe confundirse con la sociedad. La sociedad puede ser la dueña del establecimiento, pero el establecimiento es la unidad económica organizada para operar.

Ejemplo:
Una panadería puede estar registrada como empresa, pero su local, hornos, vitrinas, inventario, nombre comercial y clientela conforman el establecimiento de comercio.`,
  },
  {
    id: "contratos",
    button: "📄 Contratos",
    title: "Contratos comerciales",
    keywords: [
      "contrato",
      "contratos",
      "contrato comercial",
      "compraventa",
      "suministro",
      "agencia comercial",
      "mandato comercial",
      "transporte",
      "seguro",
      "arrendamiento comercial",
    ],
    answer: `📄 Contratos comerciales

Los contratos comerciales son acuerdos de voluntades que generan obligaciones dentro de actividades mercantiles.

Se utilizan para regular relaciones entre comerciantes, empresas, proveedores, clientes, aliados o intermediarios.

Ejemplos comunes:
• Compraventa mercantil.
• Suministro.
• Agencia comercial.
• Mandato comercial.
• Transporte.
• Seguro.
• Distribución.
• Franquicia.
• Prestación de servicios empresariales.

Elementos importantes:
• Identificación de las partes.
• Objeto del contrato.
• Obligaciones de cada parte.
• Precio o forma de pago.
• Plazos.
• Incumplimientos.
• Terminación.
• Solución de controversias.

Un contrato comercial bien redactado reduce riesgos, evita malentendidos y facilita la prueba de las obligaciones pactadas.`,
  },
  {
    id: "titulos",
    button: "💳 Títulos valores",
    title: "Títulos valores",
    keywords: [
      "titulo valor",
      "titulos valores",
      "pagare",
      "letra de cambio",
      "cheque",
      "endoso",
      "aval",
      "accion cambiaria",
    ],
    answer: `💳 Títulos valores

Los títulos valores son documentos necesarios para ejercer un derecho literal y autónomo incorporado en ellos.

En palabras simples, el documento contiene un derecho económico que puede ser exigido bajo ciertas condiciones.

Ejemplos:
• Pagaré.
• Letra de cambio.
• Cheque.
• Factura como título valor, cuando cumple los requisitos aplicables.

Conceptos clave:
• Literalidad: el derecho se entiende según lo escrito en el documento.
• Autonomía: el derecho puede circular y adquirir independencia frente a relaciones anteriores.
• Legitimación: quien posee el título en debida forma puede estar legitimado para exigirlo.
• Endoso: mecanismo para transferir algunos títulos valores.
• Aval: garantía cambiaria que respalda el pago.

Ejemplo:
Un pagaré puede servir para documentar una deuda y establecer una obligación clara de pago a favor de un acreedor.`,
  },
  {
    id: "camara",
    button: "🏛️ Cámara de comercio",
    title: "Cámaras de comercio",
    keywords: [
      "camara de comercio",
      "camaras de comercio",
      "certificado",
      "registro publico",
      "renovar matricula",
      "matricula mercantil",
    ],
    answer: `🏛️ Cámaras de comercio

Las cámaras de comercio cumplen funciones importantes dentro del sistema mercantil.

Entre sus funciones más conocidas están:
• Administrar el registro mercantil.
• Expedir certificados de existencia y representación legal.
• Registrar establecimientos de comercio.
• Apoyar procesos de formalización empresarial.
• Servir como fuente de información comercial.
• Administrar algunos registros públicos delegados.

Para los comerciantes, la cámara de comercio es una entidad clave porque permite formalizar, consultar y acreditar información relevante sobre empresas y negocios.`,
  },
  {
    id: "obligaciones",
    button: "📌 Obligaciones",
    title: "Obligaciones mercantiles",
    keywords: [
      "obligaciones mercantiles",
      "obligaciones comerciales",
      "deberes comerciante",
      "contabilidad",
      "libros de comercio",
      "facturacion",
      "deberes comerciales",
    ],
    answer: `📌 Obligaciones mercantiles

Los comerciantes pueden tener diferentes obligaciones derivadas de su actividad económica y de las normas mercantiles, tributarias, contables y administrativas.

Algunas obligaciones frecuentes:
• Matricularse en el registro mercantil cuando corresponda.
• Renovar la matrícula mercantil.
• Llevar contabilidad según las reglas aplicables.
• Conservar documentos y soportes de la actividad.
• Cumplir obligaciones contractuales.
• Atender deberes tributarios.
• Respetar normas de competencia y protección al consumidor cuando aplique.

Estas obligaciones buscan dar orden, transparencia y seguridad a las relaciones comerciales.`,
  },
  {
    id: "competencia",
    button: "⚔️ Competencia desleal",
    title: "Competencia desleal",
    keywords: [
      "competencia desleal",
      "desleal",
      "confusion",
      "engaño",
      "imitacion",
      "clientela",
      "publicidad engañosa",
    ],
    answer: `⚔️ Competencia desleal

La competencia desleal se relaciona con comportamientos empresariales contrarios a la buena fe comercial y que pueden afectar a otros participantes del mercado.

Ejemplos de conductas problemáticas:
• Generar confusión frente a otro empresario o producto.
• Usar afirmaciones engañosas.
• Desacreditar injustificadamente a un competidor.
• Imitar signos o presentaciones de forma indebida.
• Aprovecharse de la reputación ajena.
• Inducir a la ruptura contractual.

La finalidad de estas reglas es proteger la transparencia del mercado, la lealtad empresarial y la confianza de consumidores y comerciantes.`,
  },
  {
    id: "empresa",
    button: "🚀 Empresa y formalización",
    title: "Empresa y formalización",
    keywords: [
      "formalizar",
      "formalizacion",
      "crear empresa",
      "empresa",
      "emprendimiento",
      "negocio formal",
      "rut",
      "nit",
    ],
    answer: `🚀 Empresa y formalización

La formalización empresarial permite que una actividad económica opere con mayor seguridad jurídica, acceso a servicios financieros, posibilidad de contratar y mayor confianza frente a clientes y proveedores.

Pasos generales que suelen considerarse:
• Definir la actividad económica.
• Elegir la forma jurídica adecuada.
• Realizar trámites ante cámara de comercio si corresponde.
• Obtener o actualizar obligaciones tributarias.
• Organizar contabilidad y facturación.
• Definir contratos, políticas y procesos básicos.

La formalización no debe verse solo como un requisito, sino como una base para crecer de manera organizada.`,
  },
];

const GLOSSARY = [
  {
    term: "Comerciante",
    definition:
      "Persona natural o jurídica que realiza actos mercantiles de manera habitual y profesional.",
  },
  {
    term: "Acto mercantil",
    definition:
      "Actividad reconocida por la ley como propia del comercio o del tráfico empresarial.",
  },
  {
    term: "Registro mercantil",
    definition:
      "Sistema de publicidad legal donde se inscriben comerciantes, establecimientos y ciertos actos comerciales.",
  },
  {
    term: "Sociedad comercial",
    definition:
      "Persona jurídica constituida para realizar actividades económicas o mercantiles.",
  },
  {
    term: "Establecimiento de comercio",
    definition:
      "Conjunto de bienes organizados por el empresario para desarrollar los fines de la empresa.",
  },
  {
    term: "Título valor",
    definition:
      "Documento necesario para ejercer el derecho literal y autónomo que en él se incorpora.",
  },
  {
    term: "Endoso",
    definition:
      "Mecanismo mediante el cual se transfiere un título valor, cuando el tipo de título lo permite.",
  },
  {
    term: "Aval",
    definition:
      "Garantía cambiaria mediante la cual una persona respalda el pago de un título valor.",
  },
];

const QUIZ_QUESTIONS = [
  {
    question: "¿Qué caracteriza principalmente a un comerciante?",
    options: [
      "Realizar actos mercantiles de manera habitual",
      "Comprar una sola vez un producto",
      "Trabajar únicamente como empleado",
      "No tener obligaciones formales",
    ],
    correct: 0,
    explanation:
      "El comerciante se caracteriza por realizar actos mercantiles de forma habitual y profesional.",
  },
  {
    question: "¿Para qué sirve principalmente el registro mercantil?",
    options: [
      "Para reemplazar la contabilidad",
      "Para dar publicidad legal a comerciantes y actos mercantiles",
      "Para eliminar impuestos",
      "Para crear contratos laborales",
    ],
    correct: 1,
    explanation:
      "El registro mercantil permite inscribir y consultar información relevante sobre comerciantes, establecimientos y actos mercantiles.",
  },
  {
    question: "¿Cuál de estos es un título valor?",
    options: ["Contrato verbal", "Pagaré", "Factura informal sin requisitos", "Cotización"],
    correct: 1,
    explanation:
      "El pagaré es uno de los títulos valores más conocidos, junto con la letra de cambio y el cheque.",
  },
  {
    question: "¿Qué es un establecimiento de comercio?",
    options: [
      "El conjunto de bienes organizados para desarrollar una empresa",
      "Únicamente el nombre de una sociedad",
      "Solo el local físico sin bienes",
      "Un contrato de trabajo",
    ],
    correct: 0,
    explanation:
      "El establecimiento de comercio comprende bienes organizados para desarrollar los fines de la empresa.",
  },
  {
    question: "¿Qué busca evitar la competencia desleal?",
    options: [
      "La existencia de empresas",
      "La publicidad legal",
      "Conductas contrarias a la buena fe comercial",
      "La renovación mercantil",
    ],
    correct: 2,
    explanation:
      "La competencia desleal busca evitar conductas empresariales contrarias a la buena fe comercial.",
  },
];

/* =====================================================
   DETECCIÓN DE INTENCIONES
   ===================================================== */

function detectTopic(text) {
  const clean = normalizeText(text);
  let bestTopic = null;
  let bestScore = 0;

  for (const topic of TOPICS) {
    let score = 0;

    for (const keyword of topic.keywords) {
      const cleanKeyword = normalizeText(keyword);

      if (clean.includes(cleanKeyword)) {
        score += cleanKeyword.split(" ").length >= 2 ? 3 : 1;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestTopic = topic;
    }
  }

  return bestScore > 0 ? bestTopic : null;
}

function detectGreeting(text) {
  const clean = normalizeText(text);
  return [
    "hola",
    "buenas",
    "buenos dias",
    "buenas tardes",
    "buenas noches",
    "hey",
    "ola",
  ].some((item) => clean === item || clean.startsWith(`${item} `));
}

function detectThanks(text) {
  const clean = normalizeText(text);
  return ["gracias", "muchas gracias", "ok gracias", "listo gracias"].some(
    (item) => clean.includes(item)
  );
}

function detectCaseRequest(text) {
  const clean = normalizeText(text);
  return (
    clean.includes("caso") ||
    clean.includes("ejemplo") ||
    clean.includes("situacion") ||
    clean.includes("problema legal")
  );
}

function detectCreatorRequest(text) {
  const clean = normalizeText(text);

  return (
    clean.includes("creador") ||
    clean.includes("autor") ||
    clean.includes("desarrollador") ||
    clean.includes("quien hizo") ||
    clean.includes("quien creo") ||
    clean.includes("datos del creador") ||
    clean.includes("informacion del creador") ||
    clean.includes("willington") ||
    clean.includes("universidad de envigado")
  );
}

/* =====================================================
   FORMATEADORES
   ===================================================== */

function formatTopicAnswer(topic) {
  return `${topic.answer}${DISCLAIMER}`;
}

function formatTopicsList() {
  return `📚 Temas principales de ${APP_NAME}

Puedes tocar un tema o escribir tu pregunta directamente:

${TOPICS.map((topic, index) => `${index + 1}. ${topic.title}`).join("\n")}

Ejemplos de preguntas:
• ¿Qué es el registro mercantil?
• ¿Qué obligaciones tiene un comerciante?
• ¿Qué es una S.A.S.?
• ¿Qué son los títulos valores?`;
}

function formatGlossary() {
  return `📖 Glosario básico de Derecho Comercial

${GLOSSARY.map((item) => `• ${item.term}: ${item.definition}`).join("\n\n")}

Puedes preguntarme por cualquiera de estos conceptos.`;
}

function formatSources() {
  return `🔎 Fuentes recomendadas para estudiar Derecho Comercial Colombiano

Para una versión académica del bot, se recomienda contrastar las respuestas con:

• Código de Comercio colombiano.
• Leyes comerciales vigentes.
• Cámara de Comercio correspondiente.
• Superintendencia de Sociedades.
• Superintendencia de Industria y Comercio.
• SUIN-Juriscol.
• Secretaría del Senado.
• Material de clase o bibliografía entregada por el docente.

${SHORT_DISCLAIMER}`;
}

function formatHelp() {
  return `ℹ️ Cómo usar ${APP_NAME}

Puedes escribirme preguntas normales como:

• ¿Qué es un comerciante?
• ¿Qué es el registro mercantil?
• ¿Qué es una sociedad comercial?
• ¿Qué son los títulos valores?
• ¿Qué obligaciones tiene un comerciante?
• Dame un ejemplo de competencia desleal.
• ¿Quién es el creador del bot?

Comandos disponibles:
/start - Iniciar el bot
/temas - Ver temas disponibles
/glosario - Ver conceptos clave
/quiz - Practicar con preguntas
/caso - Ver cómo plantear un caso práctico
/fuentes - Ver fuentes recomendadas
/creador - Ver información del creador
/disclaimer - Ver aviso legal

${SHORT_DISCLAIMER}`;
}

function formatCaseGuide() {
  return `⚖️ Análisis orientativo de casos prácticos

Para que pueda ayudarte mejor, escribe tu caso con esta estructura:

1. ¿Quiénes participan?
2. ¿Qué ocurrió?
3. ¿Existe contrato, factura, pagaré, sociedad o registro?
4. ¿Qué problema quieres resolver?
5. ¿En qué ciudad o contexto ocurrió?

Ejemplo:
"Tengo un negocio registrado y un proveedor incumplió la entrega de mercancía. Había una orden de compra y se pagó un anticipo. ¿Qué temas comerciales debo revisar?"

Yo puedo orientarte sobre conceptos aplicables, posibles rutas de análisis y documentos que deberías revisar.

${SHORT_DISCLAIMER}`;
}

function formatDisclaimer() {
  return `📌 Aviso legal

${APP_NAME} es un bot académico e informativo sobre Derecho Comercial Colombiano.

Sus respuestas:
• No constituyen asesoría jurídica personalizada.
• No reemplazan la consulta con un abogado.
• No garantizan una solución para casos concretos.
• Deben ser verificadas con fuentes oficiales y normativa vigente.

Para decisiones legales reales, contratos, demandas, constitución de empresas o conflictos comerciales, consulta con un profesional del derecho.`;
}

/* =====================================================
   COMANDOS
   ===================================================== */

bot.onText(/^\/start$/, async (msg) => {
  stats.totalMessages += 1;

  const chatId = msg.chat.id;
  const name = msg.from?.first_name || "bienvenido";

  await bot.sendMessage(
    chatId,
    `👋 Hola, ${name}. Soy ${APP_NAME}.

Soy un asistente académico sobre Derecho Comercial Colombiano.

Puedo ayudarte con:
• Comerciantes y actos mercantiles.
• Registro mercantil.
• Sociedades comerciales.
• Contratos comerciales.
• Títulos valores.
• Establecimientos de comercio.
• Cámaras de comercio.
• Obligaciones mercantiles.

También puedes consultar la información del creador con:
/creador

${SHORT_DISCLAIMER}`,
    buildMainKeyboard()
  );
});

bot.onText(/^\/temas$/, async (msg) => {
  stats.totalMessages += 1;
  await bot.sendMessage(msg.chat.id, formatTopicsList(), buildTopicsKeyboard());
});

bot.onText(/^\/glosario$/, async (msg) => {
  stats.totalMessages += 1;
  await sendLongMessage(msg.chat.id, formatGlossary(), buildMainKeyboard());
});

bot.onText(/^\/ayuda$/, async (msg) => {
  stats.totalMessages += 1;
  await bot.sendMessage(msg.chat.id, formatHelp(), buildMainKeyboard());
});

bot.onText(/^\/fuentes$/, async (msg) => {
  stats.totalMessages += 1;
  await bot.sendMessage(msg.chat.id, formatSources(), buildMainKeyboard());
});

bot.onText(/^\/caso$/, async (msg) => {
  stats.totalMessages += 1;
  await bot.sendMessage(msg.chat.id, formatCaseGuide(), buildMainKeyboard());
});

bot.onText(/^\/creador$/, async (msg) => {
  stats.totalMessages += 1;
  await bot.sendMessage(msg.chat.id, formatCreatorInfo(), buildMainKeyboard());
});

bot.onText(/^\/autor$/, async (msg) => {
  stats.totalMessages += 1;
  await bot.sendMessage(msg.chat.id, formatCreatorInfo(), buildMainKeyboard());
});

bot.onText(/^\/disclaimer$/, async (msg) => {
  stats.totalMessages += 1;
  await bot.sendMessage(msg.chat.id, formatDisclaimer(), buildMainKeyboard());
});

bot.onText(/^\/quiz$/, async (msg) => {
  stats.totalMessages += 1;
  await startQuiz(msg.chat.id);
});

bot.onText(/^\/stats$/, async (msg) => {
  if (!isOwner(msg.from.id)) {
    await bot.sendMessage(msg.chat.id, "⛔ Este comando solo está disponible para el administrador.");
    return;
  }

  const uptimeMs = Date.now() - stats.startedAt.getTime();
  const uptimeMinutes = Math.floor(uptimeMs / 1000 / 60);

  await bot.sendMessage(
    msg.chat.id,
    `📊 Estadísticas del bot

Inicio: ${stats.startedAt.toLocaleString("es-CO")}
Tiempo activo: ${uptimeMinutes} minutos
Mensajes recibidos: ${stats.totalMessages}
Preguntas procesadas: ${stats.totalQuestions}
Botones usados: ${stats.totalCallbacks}
Errores: ${stats.totalErrors}

Archivo de logs:
${LOG_FILE}`
  );
});

/* =====================================================
   QUIZ INTERACTIVO
   ===================================================== */

async function startQuiz(chatId) {
  quizSessions.set(chatId, {
    current: 0,
    score: 0,
    active: true,
  });

  await bot.sendMessage(
    chatId,
    `🧠 Iniciemos un quiz corto de Derecho Comercial.

Son ${QUIZ_QUESTIONS.length} preguntas. Responde tocando una opción.`
  );

  await sendQuizQuestion(chatId);
}

async function sendQuizQuestion(chatId) {
  const session = quizSessions.get(chatId);

  if (!session || !session.active) {
    await bot.sendMessage(chatId, "No tienes un quiz activo. Usa /quiz para iniciar.");
    return;
  }

  const question = QUIZ_QUESTIONS[session.current];

  const keyboard = question.options.map((option, index) => [
    {
      text: option,
      callback_data: `quiz:answer:${session.current}:${index}`,
    },
  ]);

  await bot.sendMessage(
    chatId,
    `Pregunta ${session.current + 1}/${QUIZ_QUESTIONS.length}

${question.question}`,
    {
      reply_markup: {
        inline_keyboard: keyboard,
      },
    }
  );
}

async function handleQuizAnswer(query) {
  const chatId = query.message.chat.id;
  const userAnswer = Number(query.data.split(":")[3]);
  const session = quizSessions.get(chatId);

  if (!session || !session.active) {
    await bot.answerCallbackQuery(query.id, {
      text: "No tienes un quiz activo.",
    });
    return;
  }

  const question = QUIZ_QUESTIONS[session.current];
  const isCorrect = userAnswer === question.correct;

  if (isCorrect) {
    session.score += 1;
  }

  await bot.answerCallbackQuery(query.id, {
    text: isCorrect ? "✅ Correcto" : "❌ Incorrecto",
  });

  await bot.sendMessage(
    chatId,
    `${isCorrect ? "✅ Correcto." : "❌ Incorrecto."}

${question.explanation}`
  );

  session.current += 1;

  if (session.current >= QUIZ_QUESTIONS.length) {
    session.active = false;

    const result = `🏁 Quiz finalizado

Puntaje: ${session.score}/${QUIZ_QUESTIONS.length}

${
  session.score === QUIZ_QUESTIONS.length
    ? "Excelente dominio de los conceptos básicos."
    : session.score >= 3
      ? "Buen resultado. Puedes reforzar algunos conceptos con /temas."
      : "Te recomiendo repasar el glosario y los temas principales."
}`;

    quizSessions.delete(chatId);

    await bot.sendMessage(chatId, result, buildMainKeyboard());
    return;
  }

  quizSessions.set(chatId, session);
  await sendQuizQuestion(chatId);
}

/* =====================================================
   BOTONES INLINE
   ===================================================== */

bot.on("callback_query", async (query) => {
  try {
    stats.totalCallbacks += 1;

    const chatId = query.message.chat.id;
    const data = query.data;

    if (data === "menu:home") {
      await bot.answerCallbackQuery(query.id);
      await bot.sendMessage(
        chatId,
        `🏠 Menú principal de ${APP_NAME}

Selecciona una opción o escribe tu pregunta directamente.`,
        buildMainKeyboard()
      );
      return;
    }

    if (data === "menu:topics") {
      await bot.answerCallbackQuery(query.id);
      await bot.sendMessage(chatId, formatTopicsList(), buildTopicsKeyboard());
      return;
    }

    if (data === "menu:glossary") {
      await bot.answerCallbackQuery(query.id);
      await sendLongMessage(chatId, formatGlossary(), buildMainKeyboard());
      return;
    }

    if (data === "menu:help") {
      await bot.answerCallbackQuery(query.id);
      await bot.sendMessage(chatId, formatHelp(), buildMainKeyboard());
      return;
    }

    if (data === "menu:sources") {
      await bot.answerCallbackQuery(query.id);
      await bot.sendMessage(chatId, formatSources(), buildMainKeyboard());
      return;
    }

    if (data === "menu:case") {
      await bot.answerCallbackQuery(query.id);
      await bot.sendMessage(chatId, formatCaseGuide(), buildMainKeyboard());
      return;
    }

    if (data === "menu:creator") {
      await bot.answerCallbackQuery(query.id);
      await bot.sendMessage(chatId, formatCreatorInfo(), buildMainKeyboard());
      return;
    }

    if (data === "quiz:start") {
      await bot.answerCallbackQuery(query.id);
      await startQuiz(chatId);
      return;
    }

    if (data.startsWith("quiz:answer")) {
      await handleQuizAnswer(query);
      return;
    }

    if (data.startsWith("topic:")) {
      const topicId = data.replace("topic:", "");
      const topic = TOPICS.find((item) => item.id === topicId);

      await bot.answerCallbackQuery(query.id);

      if (!topic) {
        await bot.sendMessage(chatId, "No encontré ese tema. Usa /temas para ver la lista.");
        return;
      }

      await sendLongMessage(chatId, formatTopicAnswer(topic), buildTopicsKeyboard());
      return;
    }

    await bot.answerCallbackQuery(query.id, {
      text: "Opción no reconocida.",
    });
  } catch (error) {
    stats.totalErrors += 1;
    console.error("Error en callback_query:", error);
  }
});

/* =====================================================
   RESPUESTAS A MENSAJES LIBRES
   ===================================================== */

bot.on("message", async (msg) => {
  try {
    stats.totalMessages += 1;

    const chatId = msg.chat.id;
    const userId = msg.from?.id;
    const text = msg.text;

    if (!text || text.startsWith("/")) return;

    if (!checkRateLimit(userId)) {
      await bot.sendMessage(
        chatId,
        "⏳ Estás enviando muchas preguntas muy rápido. Espera un momento y vuelve a intentarlo."
      );
      return;
    }

    if (detectCreatorRequest(text)) {
      stats.totalQuestions += 1;
      logQuestion(msg, "creador");
      await bot.sendMessage(chatId, formatCreatorInfo(), buildMainKeyboard());
      return;
    }

    if (detectGreeting(text)) {
      await bot.sendMessage(
        chatId,
        `👋 Hola. Soy ${APP_NAME}. Puedes preguntarme sobre Derecho Comercial Colombiano o usar /temas para ver las categorías.

También puedes preguntarme:
¿Quién es el creador del bot?`,
        buildMainKeyboard()
      );
      return;
    }

    if (detectThanks(text)) {
      await bot.sendMessage(
        chatId,
        "Con gusto. Puedes seguir preguntando o usar /quiz para practicar conceptos."
      );
      return;
    }

    if (detectCaseRequest(text)) {
      stats.totalQuestions += 1;
      logQuestion(msg, "caso_practico");

      await bot.sendMessage(
        chatId,
        `Puedo ayudarte a ordenar el caso desde una perspectiva académica.

${formatCaseGuide()}`
      );
      return;
    }

    const topic = detectTopic(text);

    if (topic) {
      stats.totalQuestions += 1;
      logQuestion(msg, topic.id);

      await sendLongMessage(chatId, formatTopicAnswer(topic), buildTopicsKeyboard());
      return;
    }

    stats.totalQuestions += 1;
    logQuestion(msg, "sin_clasificar");

    await bot.sendMessage(
      chatId,
      `No identifiqué con claridad el tema de tu pregunta.

Puedes intentar con palabras clave como:
• comerciante
• registro mercantil
• sociedad comercial
• contrato comercial
• título valor
• establecimiento de comercio
• cámara de comercio
• competencia desleal
• creador del bot

También puedes tocar “Ver temas”.`,
      buildMainKeyboard()
    );
  } catch (error) {
    stats.totalErrors += 1;
    console.error("Error procesando mensaje:", error);

    await bot.sendMessage(
      msg.chat.id,
      "Ocurrió un error procesando tu mensaje. Intenta nuevamente."
    );
  }
});

/* =====================================================
   CONFIGURACIÓN DE COMANDOS EN TELEGRAM
   ===================================================== */

async function setupBotCommands() {
  await bot.setMyCommands([
    { command: "start", description: "Iniciar el asistente" },
    { command: "temas", description: "Ver temas disponibles" },
    { command: "glosario", description: "Consultar conceptos clave" },
    { command: "quiz", description: "Practicar con preguntas" },
    { command: "caso", description: "Aprender a plantear un caso práctico" },
    { command: "fuentes", description: "Ver fuentes recomendadas" },
    { command: "creador", description: "Ver información del creador" },
    { command: "ayuda", description: "Ver cómo usar el bot" },
    { command: "disclaimer", description: "Ver aviso legal" },
  ]);
}

/* =====================================================
   MANEJO DE ERRORES Y APAGADO
   ===================================================== */

bot.on("polling_error", (error) => {
  stats.totalErrors += 1;
  console.error("Polling error:", error.message);
});

process.on("unhandledRejection", (reason) => {
  stats.totalErrors += 1;
  console.error("Unhandled Rejection:", reason);
});

process.on("uncaughtException", (error) => {
  stats.totalErrors += 1;
  console.error("Uncaught Exception:", error);
});

process.once("SIGINT", async () => {
  console.log("\nApagando bot...");
  await bot.stopPolling();
  process.exit(0);
});

process.once("SIGTERM", async () => {
  console.log("\nApagando bot...");
  await bot.stopPolling();
  process.exit(0);
});

/* =====================================================
   INICIO
   ===================================================== */

async function bootstrap() {
  try {
    await setupBotCommands();

    console.log("=====================================");
    console.log(`✅ ${APP_NAME} activo`);
    console.log("📚 Tema: Derecho Comercial Colombiano");
    console.log(`👨‍💻 Creador: ${CREATOR_INFO.nombre}`);
    console.log(`🎓 Universidad: ${CREATOR_INFO.universidad}`);
    console.log("🤖 Bot conectado con Telegram");
    console.log(`🕒 Inicio: ${new Date().toLocaleString("es-CO")}`);
    console.log("=====================================");
  } catch (error) {
    stats.totalErrors += 1;
    console.error("Error iniciando el bot:", error);
  }
}

bootstrap();