# VibeCode MCP Server

Минимальный MCP-сервер для работы с VibeCode через `stdio`.

## Что умеет

- `vibecode_me` — вызывает `/v1/me`
- `vibecode_models` — вызывает `/v1/ai/models`
- `vibecode_api` — универсальный вызов любого REST endpoint VibeCode
- `vibecode_chat` — вызов chat-completions с явным выбором модели

## Подготовка

Нужен Node.js 18+.

Ключ храните в переменной окружения:

```powershell
$env:VIBECODE_API_KEY="vibe_api_NEW_KEY_HERE"
```

При необходимости можно переопределить базовый URL:

```powershell
$env:VIBECODE_BASE_URL="https://vibecode.bitrix24.tech"
```

## Ручной запуск

Из папки `vibecode-mcp`:

```powershell
node server.js
```

Сервер работает по MCP `stdio`, поэтому в консоли он не печатает обычный интерфейс и ожидает JSON-RPC сообщения от MCP-клиента.

## Конфиг MCP-клиента

Пример:

```json
{
  "mcpServers": {
    "vibecode": {
      "command": "node",
      "args": [
        "C:/Users/Smitsonit/OneDrive/Рабочий стол/Новая папка/vibecode-mcp/server.js"
      ],
      "env": {
        "VIBECODE_API_KEY": "vibe_api_NEW_KEY_HERE",
        "VIBECODE_BASE_URL": "https://vibecode.bitrix24.tech"
      }
    }
  }
}
```

## Как использовать после подключения

Примеры запросов агенту:

- `Проверь возможности моего ключа через VibeCode`
- `Покажи список моделей VibeCode`
- `Используй vibecode_chat с моделью bitrix/google/gemma-4-26B-A4B-thinking и придумай три идеи модуля для Bitrix`
- `Через vibecode_api создай сделку в /v1/deals`

## Важное допущение

Инструмент `vibecode_chat` по умолчанию использует endpoint:

```text
/v1/ai/chat/completions
```

Если в вашей реальной конфигурации VibeCode путь другой, передайте его в аргументе `endpoint` или поправьте код сервера.
