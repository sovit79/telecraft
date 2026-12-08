![TeleCraft — Toolkit nativo de UX en Telegram para agentes de IA](docs/images/banner.png)

# telecraft

[한국어](README.md) · [English](README.en.md) · [中文](README.zh-CN.md) · [日本語](README.ja.md) · [Español](README.es.md)

![license](https://img.shields.io/badge/license-MIT-22d3ee) ![version](https://img.shields.io/badge/version-v0.2.0-0ea5e9) ![platform](https://img.shields.io/badge/Node.js-%3E%3D20%20%7C%20Windows%20%2F%20macOS%20%2F%20Linux-f59e0b) ![mcp](https://img.shields.io/badge/MCP-3_Editions_(7%2F16%2F24)-22d3ee)

**TeleCraft** es un SDK en TypeScript, CLI y servidor MCP de 3 niveles para que los agentes de IA (Claude Code, Cursor, Hermes, OpenClaw o bots propios) usen la interfaz nativa de Telegram en lugar de bloques de texto plano.

Incluye streaming en vivo con Bot API 9.3+ `sendMessageDraft` (con vaciado final debounced), razonamiento colapsable `<blockquote expandable>`, reacciones de estado (`👀 → ✅`), tarjetas de progreso en vivo, aprobaciones seguras para grupos (`allowedUserIds`), encuestas y quizzes, temas de foro, tablas Markdown alineadas para CJK/Emoji, persistencia opcional en JSON, soporte Webhook y un servidor integrado de Mini Apps con verificación HMAC-SHA256 de `initData` (`artifact`, `form`, `approval_diff`, `dashboard`).

📝 Página de resumen: **https://sovit79.github.io/telecraft/**

![TeleCraft v0.2.0 Ejecución real CLI y Vitest 28/28](docs/images/terminal-demo.png)

Este repositorio contiene solo código y procedimientos verificados en un PC con Windows (8 suites, 28 pruebas aprobadas). No incluye tokens. El cumplimiento de los términos de Telegram es responsabilidad del usuario.

---

## Instalación en 30 segundos

**Windows PowerShell**:

```powershell
irm https://raw.githubusercontent.com/sovit79/telecraft/main/install.ps1 | iex
```

**macOS / Linux**:

```bash
curl -fsSL https://raw.githubusercontent.com/sovit79/telecraft/main/install.sh | sh
```

---

## 3 Ediciones (ahorra tokens de contexto)

| Edición | Herramientas | Prompts | ¿Requiere polling? | Capacidades |
| --- | --- | --- | --- | --- |
| **1. Minimal** | **7** | 2 | No (solo envío) | `tg_thinking_start/update/finish` (incl. `abort: true`), `tg_send_message`, `tg_edit_message`, `tg_react`, `tg_send_chat_action` |
| **2. Standard ⭐** | **16** | 4 | Recomendado | Minimal + `tg_progress_card`, `tg_send_card`, `tg_ask_approval`, `tg_ask_choice`, `tg_wait_for_event`, `tg_get_events`, `tg_delete_message`, `tg_pin_message`, `tg_send_media` |
| **3. Full** | **24** | 6 | Recomendado | Standard + `tg_send_poll`, `tg_stop_poll`, `tg_create_topic`, `tg_manage_topic`, `tg_set_commands`, `tg_get_chat_info`, `tg_send_album`, `tg_miniapp_launch` |

![Arquitectura de TeleCraft v0.2.0](docs/images/architecture.png)

---

## Proyectos relacionados

- [telegram-agent-live-chat](https://github.com/sovit79/telegram-agent-live-chat)
- [jcode-alibaba-token-plan](https://github.com/sovit79/jcode-alibaba-token-plan)
- [gridtile](https://github.com/sovit79/gridtile)

License: [MIT](./LICENSE)

---

## ☕ Apoyo (Solana)

```
7ezFFRe8fvEPPFySXcgUZoh9sHWN7De7gDCEVceVgDGm
```

SOL, USDC y USDT se reciben en esta única dirección (solo red SPL). **Los envíos por redes distintas de SPL son irrecuperables**, y cualquiera que pida enviar a una dirección diferente es un estafador. Para apps de pago, la compra en la tienda oficial es el mejor apoyo; las criptomonedas son la segunda opción.
