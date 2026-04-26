#!/usr/bin/e
nv node

// MCP-сервер для интеграции с VibeCode API
// Обрабатывает JSON-RPC сообщения через stdin/stdout, предоставляет инструменты для работы с API VibeCode

import { stdin, stdout, env } from "node:process";
import { Buffer } from "node:buffer";

// Конфигурация из переменных окружения
const API_BASE_URL = env.VIBECODE_BASE_URL || "https://vibecode.bitrix24.tech";
const API_KEY = env.VIBECODE_API_KEY || "";
const SERVER_NAME = "vibecode-mcp";
const SERVER_VERSION = "1.0.0";
const PROTOCOL_VERSION = "2025-06-18"; // Версия протокола MCP

// Отправка JSON-RPC сообщения в stdout с заголовком Content-Length
function writeMessage(message) {
  const body = JSON.stringify(message);
  const bytes = Buffer.byteLength(body, "utf8");
  stdout.write(`Content-Length: ${bytes}\r\n\r\n${body}`);
}

// Отправка ошибки в формате JSON-RPC
function writeError(id, code, message, data) {
  writeMessage({
    jsonrpc: "2.0",
    id,
    error: {
      code,
      message,
      data
    }
  });
}

// Отправка успешного результата в формате JSON-RPC
function writeResult(id, result) {
  writeMessage({
    jsonrpc: "2.0",
    id,
    result
  });
}

// Формирование текстового ответа для инструмента MCP
function toolText(title, payload) {
  return {
    content: [
      {
        type: "text",
        text: `${title}\n${JSON.stringify(payload, null, 2)}`
      }
    ]
  };
}

// Выполнение HTTP-запроса к API VibeCode с обработкой ошибок и повторной попыткой аутентификации
async function vibeRequest(path, options = {}) {
  if (!API_KEY) {
    throw new Error("VIBECODE_API_KEY is not set");
  }

  const method = options.method || "GET";
  const body = options.body ? JSON.stringify(options.body) : undefined;

  // Внутренняя функция запроса с заданными заголовками аутентификации
  const doRequest = async (authHeaders) => {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        "Accept": "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...authHeaders,
        ...(options.headers || {})
      },
      body
    });

    const text = await response.text();
    let data;

    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      throw new Error(`Invalid JSON from VibeCode. HTTP ${response.status}: ${text}`);
    }

    return { response, data };
  };

  // Первый запрос с заголовком X-Api-Key
  let { response, data } = await doRequest({ "X-Api-Key": API_KEY });

  // Если ответ 401/403 и в сообщении есть упоминание аутентификации, пробуем с Bearer токеном
  if (!response.ok) {
    const message = data?.error?.message || data?.error || data?.message || "";
    const shouldRetryWithBearer =
      (response.status === 401 || response.status === 403) &&
      /auth|аутентификац/i.test(String(message));

    if (shouldRetryWithBearer) {
      ({ response, data } = await doRequest({ "Authorization": `Bearer ${API_KEY}` }));
    }
  }

  // Если после повторной попытки всё ещё ошибка, генерируем исключение
  if (!response.ok) {
    const code = data?.code || data?.error?.code || "HTTP_ERROR";
    const message = data?.error?.message || data?.error || data?.message || `HTTP ${response.status}`;
    throw new Error(`${code}: ${message}`);
  }

  return data;
}

// Возвращает список инструментов (tools), предоставляемых этим MCP-сервером
function getTools() {
  return [
    {
      name: "vibecode_me",
      description: "Get current VibeCode key capabilities and available APIs from /v1/me",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false
      }
    },
    {
      name: "vibecode_models",
      description: "List available AI models from VibeCode",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false
      }
    },
    {
      name: "vibecode_api",
      description: "Call any VibeCode REST endpoint with the configured API key",
      inputSchema: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Path like /v1/deals or /v1/tasks/search"
          },
          method: {
            type: "string",
            description: "HTTP method",
            enum: ["GET", "POST", "PATCH", "DELETE"]
          },
          body: {
            type: ["object", "array", "null"],
            description: "Optional JSON body"
          }
        },
        required: ["path"],
        additionalProperties: false
      }
    },
    {
      name: "vibecode_chat",
      description: "Call a VibeCode chat-completions compatible endpoint with an explicit model",
      inputSchema: {
        type: "object",
        properties: {
          model: {
            type: "string",
            description: "Model id, for example bitrix/google/gemma-4-26B-A4B-thinking"
          },
          messages: {
            type: "array",
            description: "Chat messages array",
            items: {
              type: "object",
              properties: {
                role: {
                  type: "string"
                },
                content: {
                  type: "string"
                }
              },
              required: ["role", "content"],
              additionalProperties: true
            }
          },
          temperature: {
            type: "number"
          },
          max_tokens: {
            type: "number"
          },
          endpoint: {
            type: "string",
            description: "Optional override if your AI endpoint differs from the default"
          }
        },
        required: ["model", "messages"],
        additionalProperties: false
      }
    }
  ];
}

// Обработка вызова конкретного инструмента по имени
async function handleToolCall(name, args) {
  switch (name) {
    case "vibecode_me": {
      const result = await vibeRequest("/v1/me");
      return toolText("VibeCode /v1/me", result);
    }

    case "vibecode_models": {
      const result = await vibeRequest("/v1/ai/models");
      return toolText("VibeCode models", result);
    }

    case "vibecode_api": {
      const path = args?.path;
      const method = args?.method || "GET";
      const body = Object.prototype.hasOwnProperty.call(args || {}, "body") ? args.body : undefined;

      if (!path || typeof path !== "string" || !path.startsWith("/")) {
        throw new Error("Argument 'path' must start with '/'");
      }

      const result = await vibeRequest(path, { method, body });
      return toolText(`VibeCode API ${method} ${path}`, result);
    }

    case "vibecode_chat": {
      const endpoint = args?.endpoint || "/v1/ai/chat/completions";
      const body = {
        model: args.model,
        messages: args.messages,
        temperature: args.temperature ?? 0.2,
        max_tokens: args.max_tokens ?? 1200
      };

      const result = await vibeRequest(endpoint, {
        method: "POST",
        body
      });

      return toolText(`VibeCode chat ${args.model}`, result);
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

// Обработка входящего JSON-RPC сообщения
async function handleRequest(message) {
  const { id, method, params } = message;

  try {
    if (method === "initialize") {
      // Инициализация MCP-сессии
      writeResult(id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {
          tools: {}
        },
        serverInfo: {
          name: SERVER_NAME,
          version: SERVER_VERSION
        }
      });
      return;
    }

    if (method === "notifications/initialized") {
      // Уведомление об успешной инициализации (игнорируем)
      return;
    }

    if (method === "ping") {
      // Ответ на ping-запрос
      writeResult(id, {});
      return;
    }

    if (method === "tools/list") {
      // Возврат списка доступных инструментов
      writeResult(id, { tools: getTools() });
      return;
    }

    if (method === "tools/call") {
      // Вызов инструмента
      const name = params?.name;
      const args = params?.arguments || {};
      const result = await handleToolCall(name, args);
      writeResult(id, result);
      return;
    }

    if (method && method.startsWith("notifications/")) {
      // Игнорируем все уведомления
      return;
    }

    // Если метод не распознан, возвращаем ошибку
    writeError(id, -32601, `Method not found: ${method}`);
  } catch (error) {
    // Обработка исключений и отправка ошибки клиенту
    writeError(id, -32000, error instanceof Error ? error.message : String(error));
  }
}

// Буфер для накопления входящих данных из stdin
let inputBuffer = Buffer.alloc(0);

// Извлечение значения Content-Length из заголовков
function readContentLength(headersText) {
  const lines = headersText.split("\r\n");
  for (const line of lines) {
    const match = line.match(/^content-length:\s*(\d+)$/i);
    if (match) {
      return Number.parseInt(match[1], 10);
    }
  }

  return null;
}

// Чтение тела сообщения из буфера (формат MCP: заголовки + пустая строка + JSON)
function readMessageBody() {
  const headerEnd = inputBuffer.indexOf("\r\n\r\n");
  if (headerEnd === -1) {
    return null;
  }

  const headersText = inputBuffer.subarray(0, headerEnd).toString("utf8");
  const contentLength = readContentLength(headersText);
  if (contentLength === null || Number.isNaN(contentLength) || contentLength < 0) {
    inputBuffer = Buffer.alloc(0);
    return null;
  }

  const bodyStart = headerEnd + 4;
  const bodyEnd = bodyStart + contentLength;
  if (inputBuffer.length < bodyEnd) {
    return null;
  }

  const body = inputBuffer.subarray(bodyStart, bodyEnd).toString("utf8");
  inputBuffer = inputBuffer.subarray(bodyEnd);
  return body;
}

// Обработка данных, поступающих в stdin
stdin.on("data", (chunk) => {
  const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, "utf8");
  inputBuffer = Buffer.concat([inputBuffer, bytes]);

  while (true) {
    const body = readMessageBody();
    if (body === null) {
      return;
    }

    let message;
    try {
      message = JSON.parse(body);
    } catch {
      continue;
    }

    void handleRequest(message);
  }
});

// Начало чтения из stdin
stdin.resume();
