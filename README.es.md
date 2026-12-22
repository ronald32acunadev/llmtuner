<div align="center">

<img src="electron/icon.png" alt="Logotipo de LLM Tuner" width="120">

# <img src="docs/assets/llmtuner-heading.svg" alt="" width="38">LLM Tuner

**Detecta tu hardware y encuentra la configuración más rápida para ejecutar LLMs locales con LM Studio u Ollama.**

[![Versión 0.6.1](https://img.shields.io/badge/version-0.6.1-007c99)](package.json)
[![Node.js >=24](https://img.shields.io/badge/node-%3E%3D24-007c99)](package.json)
[![Licencia: MIT](https://img.shields.io/badge/license-MIT-7800c7)](LICENSE)
[![CI](https://github.com/ronald32acunadev/llmtuner/actions/workflows/ci.yml/badge.svg)](https://github.com/ronald32acunadev/llmtuner/actions/workflows/ci.yml)

[English](README.md) · [Español](README.es.md)

</div>

LLM Tuner (`llm-tuner`, repositorio `llmtuner`) detecta tu CPU, RAM y GPUs, inspecciona los metadatos de modelos GGUF locales, mide configuraciones candidatas sobre tu hardware real y aplica el ajuste más rápido para el tamaño de contexto y el perfil de calidad que necesitas. En lugar de probar manualmente capas en GPU, cuantización de caché KV, número de hilos u orden de múltiples GPUs en cada modelo, mide el rendimiento real una sola vez y guarda presets reutilizables vinculados a la huella de tu hardware.

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="30">Contenido

- [Características principales](#características-principales)
- [Cómo funciona](#cómo-funciona)
- [Instalación](#instalación)
- [Uso](#uso)
- [Arquitectura y rutas de almacenamiento](#arquitectura-y-rutas-de-almacenamiento)
- [Desarrollo y pruebas](#desarrollo-y-pruebas)
- [Solución de problemas y notas por plataforma](#solución-de-problemas-y-notas-por-plataforma)
- [Documentación, soporte y contribuciones](#documentación-soporte-y-contribuciones)
- [Licencia](#licencia)

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="30">Características principales

- **Ajuste basado en hardware**: Detecta núcleos de CPU, RAM del sistema y topología VRAM/PCIe en una o varias GPUs mediante `systeminformation`, y planifica descarga de capas, expertos MoE en CPU, tipos de caché KV y número de hilos.
- **Soporte para LM Studio y Ollama**: Funciona con ambos motores, recomienda la mejor opción para tu equipo, gestiona modelos activos (`/ps`, `/unload`), configura rutas de almacenamiento (`/engines`) y guía la instalación local del motor o la descarga del primer modelo cuando hace falta.
- **Perfiles de carga**: Optimiza según `speed`, `balanced` (predeterminado) o `quality`, ponderando velocidad, precisión de caché KV y variantes cuantizadas descargadas.
- **Presets reutilizables por huella de hardware**: Guarda el resultado ganador por motor, modelo, longitud de contexto, perfil y huella de hardware para omitir nuevas mediciones mientras no cambien el hardware, el archivo del modelo ni sus variantes.
- **Interfaces CLI, Escritorio y Web**: Utiliza el asistente interactivo de terminal (`llm-tuner`), la aplicación de escritorio Electron (`llm-tuner-desktop`) o el panel web local (`node src/web/server.js --open`).
- **Compartición remota de GPU**: Comparte un equipo con GPU por HTTP con autenticación mediante token Bearer (`/serve`), administra equipos guardados en `/settings` y configura el inicio automático tras iniciar sesión en Windows, macOS y Linux.
- **Configuración MCP en un paso para agentes de IA**: Configura LM Studio u Ollama como servidor MCP en Claude Desktop, Claude Code, OpenCode, Antigravity, VS Code y ChatGPT / Codex (`/mcp`).
- **Interfaz bilingüe**: Interfaz completa en inglés y español (`--lang en|es`) con temas `system`, `light` y `dark`.

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="30">Cómo funciona

```mermaid
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#007c99", "primaryTextColor": "#ffffff", "primaryBorderColor": "#007c99", "lineColor": "#7800c7"}}}%%
flowchart LR
  A["Detectar hardware"] --> B["Leer metadatos del modelo"]
  B --> C{"¿Preset válido?"}
  C -- "Sí" --> F["Aplicar configuración y cargar"]
  C -- "No" --> D["Planificar y medir candidatas"]
  D --> E["Elegir ganadora y guardar preset"]
  E --> F
```

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="24">Perfiles de carga

Las decisiones sin pérdida (orden de GPUs, ubicación de capas, hilos de CPU) se aplican en todos los perfiles. Cada perfil gobierna las decisiones con pérdida (variante de pesos y cuantización de caché KV):

| Perfil | Objetivo de optimización | Selección de variante | Regla de caché KV |
| :--- | :--- | :--- | :--- |
| `speed` | Máximos tokens por segundo | Variante descargada más ligera | Todos los tipos KV soportados por el motor |
| `balanced` | Velocidad ponderada por calidad KV (predeterminado) | Variante seleccionada actualmente | Todos los tipos KV soportados por el motor |
| `quality` | Máxima fidelidad que quepa completa en GPU | Variante descargada más pesada que quepa 100 % en GPU | Solo tipos KV precisos (`f16`, `q8_0`); recurre a `balanced` si ninguna cabe |

> [!NOTE]
> El ajuste ejecuta pruebas reales de inferencia y puede descargar modelos cargados actualmente, modificar la configuración del motor y reiniciar sus servicios. Usa `--dry-run` para medir y previsualizar cambios sin guardar un preset ni aplicar la configuración final.

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="30">Instalación

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="24">Requisitos

- **Node.js 24 o superior** (`engines.node: ">=24"`, verificado en CI en Node 24 y 26 LTS)
- **LM Studio** u **Ollama** instalado en el equipo que ejecutará la inferencia (LLM Tuner también puede guiar la instalación local si no hay ningún motor instalado)
- Entorno **Electron** operativo para la aplicación de escritorio (se descarga automáticamente en la primera ejecución de `llm-tuner-desktop` cuando falta)

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="24">Instalación global (recomendada)

```bash
npm install -g llm-tuner
```

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="24">Ejecutar sin instalar

```bash
npx llm-tuner
```

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="24">Ejecutar desde el código fuente

```bash
git clone https://github.com/ronald32acunadev/llmtuner.git
cd llmtuner
npm ci
npm start
```

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="30">Uso

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="24">CLI interactiva

Ejecuta `llm-tuner` en una terminal para abrir el menú interactivo de tareas, o invoca cualquier comando directamente con prefijo `/comando` o en forma posicional `comando`:

```bash
llm-tuner
```

| Comando | Alias | Propósito |
| :--- | :--- | :--- |
| `/load` | `load` | Detectar hardware, ajustar o reutilizar un preset, aplicar configuración y cargar un modelo |
| `/ps` | `ps` | Ver modelos cargados actualmente en VRAM, cuantización y tiempo de expiración (TTL) |
| `/unload [modelo]` | `unload [modelo]` | Descargar un modelo de memoria para liberar VRAM |
| `/engines` | `engines` | Inspeccionar estado y rutas de almacenamiento de motores, listar modelos descargados o cambiar la carpeta de modelos |
| `/chat` | `chat` | Probar un modelo cargado de forma interactiva o enviar un único mensaje por script |
| `/mcp` | `mcp` | Configurar LM Studio u Ollama como servidor MCP para agentes locales de programación |
| `/presets` | `presets`, `--presets` | Listar presets de ajuste guardados en el equipo activo |
| `/serve` | `serve`, `--serve` | Compartir este equipo en la red como servidor autenticado de LLM Tuner |
| `/settings` | `settings`, `--settings` | Configurar idioma, tema, inicio automático tras login, equipos guardados y consultar credenciales del servidor local |
| `/help` | `help`, `--help`, `-h` | Mostrar la ayuda de la CLI |
| `--version` | `-v` | Mostrar la versión instalada |
| `/exit` | `exit` | Salir del menú interactivo |

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="24">Aplicación de escritorio e interfaz web local

Inicia el panel de escritorio en Electron (incluye controles nativos para el inicio automático del servidor local y mostrar/copiar el token):

```bash
llm-tuner-desktop
```

Desde un repositorio clonado:

```bash
npm run desktop
```

Para abrir el panel web local directamente en el navegador desde el código fuente (usa `http://127.0.0.1:7860` por defecto; se puede cambiar con `PORT`):

```bash
node src/web/server.js --open
```

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="24">Ejemplos no interactivos y automatizados

Ajustar y cargar un modelo en scripts o CI con salida JSON:

```bash
llm-tuner /load --engine ollama --model qwen2.5-coder:14b --ctx 16384 --profile balanced --yes --json
```

Medir y previsualizar cambios sin guardar un preset ni aplicar la configuración:

```bash
llm-tuner /load --engine lmstudio --model qwen/qwen2.5-coder-14b --ctx 8192 --candidates 4 --dry-run
```

Consultar uso activo de VRAM o descargar un modelo:

```bash
llm-tuner /ps --json
llm-tuner /unload qwen2.5-coder:14b --engine ollama
```

Enviar un mensaje puntual de prueba o consultar presets guardados:

```bash
llm-tuner /chat --engine ollama --model qwen2.5-coder:14b --prompt "Explica brevemente la cuantización de caché KV."
llm-tuner /presets --engine ollama
```

Compartir un equipo con GPU y usarlo desde otro ordenador:

```bash
# En el equipo con GPU
llm-tuner /serve --host 0.0.0.0 --port 7860

# En un cliente con ese servidor guardado en /settings
llm-tuner /load --server "Lab PC" --engine ollama --model qwen2.5-coder:14b --ctx 8192 --yes
```

Configurar puentes MCP para agentes locales de IA (la selección de agentes sigue siendo interactiva):

```bash
llm-tuner /mcp --engine lmstudio --name lmstudio-local --host http://127.0.0.1:1234/v1
```

Cambiar el directorio de almacenamiento de modelos de Ollama:

```bash
llm-tuner /engines --engine ollama --path /mnt/models/ollama
```

<details>
<summary>Referencia de opciones CLI y variables de entorno</summary>

#### <img src="docs/assets/llmtuner-heading.svg" alt="" width="20">Opciones de CLI

| Opción | Descripción | Valor predeterminado |
| :--- | :--- | :--- |
| `--engine <lmstudio\|ollama>` | Motor objetivo (`/load`, `/ps`, `/unload`, `/engines`, `/chat`, `/mcp`, `/presets`) | Pregunta interactiva (`ollama` para `/engines --path`) |
| `--model <clave>` | Clave del modelo (LM Studio) o nombre del modelo (Ollama) | Pregunta interactiva |
| `--ctx <tokens>` | Tamaño de ventana de contexto en tokens (p. ej., `8192`, `16384`) | Pregunta interactiva |
| `--profile <speed\|balanced\|quality>` | Perfil de optimización para `/load` | `balanced` |
| `--candidates <n>` | Entero positivo de configuraciones candidatas a medir | `3` |
| `--force` | Medir de nuevo aunque exista un preset válido | `false` |
| `--yes` | Omitir la confirmación final de aplicación | `false` |
| `--dry-run` | Medir y mostrar cambios propuestos sin aplicar ni guardar preset | `false` |
| `--json` | Emitir salida JSON estructurada (`/load`, `/ps`, `/engines`, `/chat`) | `false` |
| `--prompt <texto>` | Enviar un único mensaje y salir (`/chat`) | Sesión interactiva de chat |
| `--path <dir>` | Establecer el directorio de almacenamiento de modelos (`/engines`) | — |
| `--name <nombre>` | Nombre personalizado de la entrada del servidor MCP (`/mcp`) | ID del motor elegido |
| `--host <dir\|url>` | Dirección de escucha para `/serve`, o URL base del motor para `/mcp` | `0.0.0.0` (`/serve`) |
| `--port <número>` | Puerto de escucha para `/serve` | `7860` |
| `--token <token>` | Token Bearer explícito para `/serve` | Token guardado o hex aleatorio de 32 bytes |
| `--apiKey <clave>` | Clave API del motor para `/mcp` (LM Studio) | `sk-lm-local` |
| `--server <id-o-nombre>` | Seleccionar de forma persistente un equipo ya guardado | `local` |
| `--lang <en\|es>` | Guardar idioma de la interfaz | `en` |
| `--theme <system\|light\|dark>` | Guardar tema de la interfaz | `system` |
| `-h`, `--help` | Mostrar ayuda de la CLI | — |
| `-v`, `--version` | Mostrar versión instalada | — |

#### <img src="docs/assets/llmtuner-heading.svg" alt="" width="20">Variables de entorno

| Variable | Descripción | Valor predeterminado |
| :--- | :--- | :--- |
| `LLM_TUNER_CONFIG_DIR` | Sobrescribe la carpeta de configuración y presets | Ruta de configuración del SO |
| `PORT` | Puerto usado por `node src/web/server.js` | `7860` |
| `OLLAMA_HOST` | URL personalizada de la API de Ollama | `http://127.0.0.1:11434` |
| `OLLAMA_MODELS` | Ruta explícita de almacenamiento de modelos de Ollama | Predeterminado de Ollama |
| `LM_STUDIO_HOST` | URL personalizada de la API de LM Studio | `http://127.0.0.1:1234` |

</details>

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="30">Arquitectura y rutas de almacenamiento

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="24">Estructura del repositorio

```text
.
├── electron/             # Lanzador de escritorio, ventana principal, IPC preload e iconos
├── src/
│   ├── cli/              # Punto de entrada CLI, enrutador de argumentos y comandos slash
│   │   └── commands/     # load, ps, unload, engines, chat, mcp, presets, serve, settings, help
│   ├── core/             # Detección de hardware, lector GGUF, estimador, tuner, presets, MCP
│   │   ├── engines/      # Adaptadores de LM Studio y Ollama + gestor systemd de Ollama
│   │   └── mcp/          # Registro de agentes y adaptadores JSON/TOML
│   ├── i18n/             # Catálogos de mensajes en inglés y español
│   ├── platform/         # Autorización de Ollama por SO, inicio automático y servidor compartido
│   └── web/              # Servidor HTTP/SSE y recursos del panel web (src/web/public/)
├── docs/                 # Guía de usuario, documentación de autoinicio y notas de versión
├── scripts/              # Scripts auxiliares para pruebas locales y configuración de Ollama
└── test/                 # Suite de pruebas automatizadas con node:test
```

### <img src="docs/assets/llmtuner-heading.svg" alt="" width="24">Rutas de configuración y presets

LLM Tuner guarda las preferencias (`settings.json`), la configuración del servidor compartido (`server.json`), los presets medidos (`presets/`) y la caché de verificación de actualizaciones (`update-check.json`) en un directorio por usuario (sobrescribible con `LLM_TUNER_CONFIG_DIR`):

| Sistema operativo | Ruta predeterminada |
| :--- | :--- |
| Linux | `$XDG_CONFIG_HOME/llm-tuner` o `~/.config/llm-tuner` |
| macOS | `~/Library/Application Support/llm-tuner` |
| Windows | `%APPDATA%\llm-tuner` |

> [!WARNING]
> `settings.json` y `server.json` almacenan tokens de autenticación del servidor. El servidor integrado `/serve` utiliza HTTP sin TLS: no lo expongas directamente a Internet público ni pegues tokens en registros o reportes de incidencias.

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="30">Desarrollo y pruebas

LLM Tuner utiliza módulos ES puros en Node.js 24+ (verificado en Node 24 y 26 LTS) sin paso de compilación. Las pruebas emplean `node:test` y `node:assert/strict` con motores y hardware simulados para ejecutarse sin GPU ni servidor de modelos activo.

```bash
# Instalar dependencias exactas del lockfile
npm ci

# Ejecutar la suite completa de pruebas (igual que en CI)
npm test

# Ejecutar un archivo de pruebas individual
node --test test/tuner.test.js

# Iniciar CLI o Escritorio desde el código fuente
npm start
npm run desktop

# Previsualizar los archivos incluidos en el paquete npm
npm pack --dry-run
```

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="30">Solución de problemas y notas por plataforma

- **Sandbox de Electron en Linux**: `electron/launch.js` detecta automáticamente cuando `chrome-sandbox` no pertenece a `root` con modo `4755` (por ejemplo, en particiones NTFS/exFAT o instalaciones npm sin privilegios) y establece `ELECTRON_DISABLE_SANDBOX=1` para su ventana estrictamente local. También crea un acceso de escritorio en `~/.local/share/applications/llm-tuner.desktop`.
- **Cambios en el servicio Ollama en Linux/macOS/Windows**: Modificar variables de entorno o la ruta de almacenamiento de Ollama puede requerir autorización de administrador (`sudo` / polkit en Linux) o reiniciar el servicio de Ollama. Los modos JSON y no interactivos nunca solicitan contraseña y muestran el comando manual necesario.
- **Configuración de hardware en LM Studio**: Aplicar ajustes de múltiples GPUs o hardware requiere cerrar LM Studio antes; LLM Tuner crea copias de respaldo automáticas de los archivos modificados.
- **HTTP 401 o servidor remoto inaccesible**: Verifica la IP real del host (los clientes no pueden conectarse a `0.0.0.0`), las reglas del firewall, que `/serve` esté activo y que el token Bearer guardado en `/settings` coincida exactamente.
- **Alcance de MCP con servidores remotos**: Seleccionar un servidor remoto de LLM Tuner prellena su dirección en `/mcp`, pero la configuración de agentes siempre se escribe en el equipo local y los puentes se conectan directamente al puerto del motor (`1234` para LM Studio, `11434` para Ollama).

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="30">Documentación, soporte y contribuciones

- **Guía completa de usuario**: [docs/USER_GUIDE.md](docs/USER_GUIDE.md)
- **Inicio automático del servidor**: [docs/server-autostart.es.md](docs/server-autostart.es.md) ([English](docs/server-autostart.md))
- **Notas de la última versión**: [docs/releases/0.6.1.md](docs/releases/0.6.1.md)
- **Reportar errores y ayuda**: Abre una incidencia en [GitHub Issues](https://github.com/ronald32acunadev/llmtuner/issues)
- **Mantenimiento y contribuciones**: Mantenido por Ronald Daniel Acuña Arias (`@ronald32acunadev`). Se aceptan pull requests contra `main` usando Conventional Commits (por ejemplo, `fix(web): preserve dashboard inputs while polling`), pruebas que demuestren los cambios de comportamiento y con `npm test` en verde.

## <img src="docs/assets/llmtuner-heading.svg" alt="" width="30">Licencia

MIT © Ronald Daniel Acuña Arias. Consulta [LICENSE](LICENSE) para más detalles.
