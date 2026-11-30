# flow.

Una lista de tareas con **tiempo**. Cada tarea lleva un estimado, un temporizador y una barra de progreso, así que ves cuánto llevas, cuánto te falta y en qué se te fue el día.

Es una app web estática: HTML, CSS y JavaScript sin frameworks ni pasos de compilación. Pesa menos de **60 KB** y se puede alojar gratis o casi gratis en cualquier sitio.

---

## Índice

- [Funciones](#funciones)
- [Cómo se usa](#cómo-se-usa)
- [Atajos de teclado](#atajos-de-teclado)
- [Stack y decisiones técnicas](#stack-y-decisiones-técnicas)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Correr en local](#correr-en-local)
- [Despliegue](#despliegue)
  - [Railway](#railway)
  - [Alternativas gratuitas](#alternativas-gratuitas)
- [Datos y privacidad](#datos-y-privacidad)
- [Modelo de datos](#modelo-de-datos)
- [Personalización](#personalización)
- [Hoja de ruta](#hoja-de-ruta)

---

## Funciones

| | |
|---|---|
| **Tareas con tiempo estimado** | Elige 15m, 25m, 45m, 1h, 1h 30 o un número de minutos libre. |
| **Temporizador por tarea** | Pulsa ▶ para empezar. Solo corre una tarea a la vez: al iniciar otra, la anterior se pausa sola. |
| **Panel de enfoque** | Un anillo grande con la cuenta regresiva de la tarea activa, más los botones pausar, **+5 min** y completar. |
| **Tiempo extra** | Si pasas el estimado, el anillo y la barra se vuelven ámbar y el reloj cuenta `+mm:ss`. |
| **Aviso al terminar** | Al llegar al estimado suena una campanita y, si la pestaña está en segundo plano, llega una notificación del sistema. |
| **Prioridades** | Baja, media y alta, con un punto de color en cada tarea. |
| **Etiquetas y filtros** | Agrupa por `#trabajo`, `#casa`, etc. y filtra con un clic. |
| **Entrada rápida** | Escribe `Preparar presentación 45m #trabajo` y se detectan el tiempo y la etiqueta. |
| **Reordenar** | Arrastra las tareas pendientes para cambiar su orden (en escritorio). |
| **Estadísticas** | Tareas completadas, tiempo enfocado hoy, trabajo restante y una gráfica de los últimos 7 días. |
| **Deshacer** | Al eliminar una tarea o borrar las completadas tienes 5 segundos para deshacer. |
| **Tema claro / oscuro** | Sigue la preferencia del sistema y se puede cambiar a mano. |
| **Funciona sin conexión** | Es una PWA instalable: "Añadir a pantalla de inicio" en el móvil o "Instalar app" en Chrome/Edge. |
| **Respaldo** | Exporta e importa todos tus datos en `.json` desde el menú `···`. |
| **Persistente** | Si cierras la pestaña con un temporizador corriendo, al volver sigue contando. |

## Cómo se usa

1. Escribe la tarea en **"¿Qué tienes que hacer?"**.
2. Elige el tiempo estimado, la prioridad y, si quieres, una etiqueta.
3. Pulsa **Añadir** o Enter.
4. Pulsa **▶** en la tarea para arrancar el reloj. El panel de enfoque muestra la cuenta regresiva.
5. Marca el círculo de la izquierda cuando la termines. Pasa a **Completadas** con el tiempo real que te llevó.

Haz clic en el título de una tarea (o en el lápiz) para editar su título, estimado, etiqueta o prioridad, reiniciar el tiempo registrado o eliminarla.

### Sintaxis de entrada rápida

| Escribes | Resultado |
|---|---|
| `Leer capítulo 3 30m` | estimado de 30 min |
| `Correr 1h` | estimado de 60 min |
| `Proyecto final 1h30` | estimado de 90 min |
| `Estudiar 1.5h #uni` | 90 min, etiqueta `uni` |
| `Llamar al banco #pendientes` | etiqueta `pendientes`, estimado elegido en los chips |

## Atajos de teclado

| Tecla | Acción |
|---|---|
| `N` | Ir al campo de nueva tarea |
| `Espacio` | Pausar / reanudar la tarea activa |
| `Enter` | Añadir tarea (dentro del campo) |
| `Esc` | Cerrar el diálogo o el menú, o salir del campo |

## Stack y decisiones técnicas

- **Vanilla JS + CSS moderno**, sin React, sin bundler y sin `node_modules`. Hay menos que mantener, carga al instante y no hace falta compilar.
- **`localStorage`** como base de datos. No hay backend ni base de datos que pagar, y tus datos no salen del navegador.
- **El tiempo se calcula con marcas de tiempo** (`runningSince`), no sumando segundos con un intervalo. Así el reloj no se desfasa aunque el navegador congele la pestaña, y sobrevive a recargas.
- **Render parcial**: cada segundo solo se actualizan los textos y barras que cambian. La lista se reconstruye únicamente cuando cambian los datos.
- **Service worker** con estrategia *red primero*: recibes la última versión cuando hay internet y la copia en caché cuando no.
- **Tipografía**: *Instrument Serif* para títulos, *Plus Jakarta Sans* para la interfaz y *DM Mono* para los relojes, todas desde Google Fonts.
- **Accesibilidad**: botones con `aria-label`, foco visible, `aria-live` en el panel de enfoque y respeto a `prefers-reduced-motion`.
- **Servidor en producción**: [Caddy](https://caddyserver.com/) sobre Alpine. Es un binario de ~40 MB, consume poquísima RAM y comprime con gzip/zstd.

## Estructura del proyecto

```
.
├── index.html            # Estructura de la interfaz y plantillas
├── styles.css            # Diseño, temas claro/oscuro, animaciones
├── app.js                # Estado, temporizadores, render, atajos
├── sw.js                 # Service worker (modo sin conexión)
├── manifest.webmanifest  # Metadatos de la PWA
├── icon.svg              # Ícono de la app
├── Dockerfile            # Imagen de producción (Caddy)
├── Caddyfile             # Configuración del servidor estático
├── railway.json          # Configuración de build/deploy en Railway
└── .dockerignore
```

## Correr en local

No hay nada que instalar. Basta un servidor estático cualquiera:

```bash
python3 -m http.server 5173
```

Luego abre <http://localhost:5173>.

> Abrir `index.html` con doble clic también funciona, pero el service worker (modo sin conexión) solo se registra si la página se sirve por `http://`.

Para probar la imagen de producción igual que en Railway:

```bash
docker build -t flow .
docker run --rm -p 8080:8080 flow
```

## Despliegue

### Railway

El repo ya trae todo lo necesario:

- `Dockerfile`: construye una imagen de Caddy con los archivos de la app.
- `Caddyfile`: escucha en el puerto que Railway inyecta en `$PORT` y expone `/health`.
- `railway.json`: le dice a Railway que use el Dockerfile, revise `/health` y reinicie si algo falla.

Producción actual: workspace **SYNC** → proyecto **flow** → servicio **flow** (entorno `production`).

**Desde la terminal (CLI):**

```bash
railway login
railway link        # elige el workspace, el proyecto y el servicio
railway up          # sube el código y despliega
railway domain      # genera una URL pública *.up.railway.app
```

**Desde GitHub:** en Railway, *New Service → GitHub Repo → WhosAnder/Flow*. Cada `git push` a `main` vuelve a desplegar.

**Costo:** el contenedor usa ~10–20 MB de RAM y casi nada de CPU. En el plan Hobby queda muy por debajo del crédito mensual incluido.

### Alternativas gratuitas

Como es un sitio 100 % estático, también lo puedes alojar gratis, sin Docker y sin configuración:

| Servicio | Cómo |
|---|---|
| **GitHub Pages** | *Settings → Pages → Deploy from branch → `main` / root*. |
| **Cloudflare Pages** | Conecta el repo; deja vacíos el *build command* y el *output* (`/`). |
| **Netlify / Vercel** | Arrastra la carpeta o conecta el repo, sin *build command*. |

## Datos y privacidad

- Todo se guarda en el `localStorage` de **tu navegador**, bajo la clave `flow:data:v1`. No hay cuentas, servidores con datos ni analíticas.
- Los datos **no se sincronizan** entre dispositivos ni navegadores. Para moverlos usa **Exportar respaldo** e **Importar respaldo** en el menú `···`.
- Si borras los datos del sitio o usas una ventana de incógnito, se pierden. Exporta un respaldo de vez en cuando.
- Si tienes la app abierta en dos pestañas, se mantienen sincronizadas entre sí.

## Modelo de datos

```jsonc
{
  "tasks": [
    {
      "id": "lz3k9a1b2c",
      "title": "Preparar presentación",
      "tag": "trabajo",
      "prio": "high",          // "low" | "med" | "high"
      "estimate": 45,          // minutos
      "spent": 1260000,        // ms acumulados (sin contar el tramo en curso)
      "runningSince": null,    // timestamp si el reloj está corriendo
      "done": false,
      "createdAt": 1764460800000,
      "doneAt": null,
      "notified": false        // ya sonó el aviso de tiempo cumplido
    }
  ],
  "log": { "2026-11-29": 5400000 },  // ms enfocados por día (gráfica semanal)
  "activeId": "lz3k9a1b2c",
  "filter": "all",
  "doneOpen": true
}
```

## Personalización

- **Colores**: todos son variables CSS al inicio de `styles.css` (`--accent`, `--bg`, `--ok`…), con un bloque para el tema claro y otro para el oscuro.
- **Tiempos rápidos**: edita los botones `data-est` dentro de `#estChips` en `index.html`.
- **Sonido del aviso**: la función `chime()` en `app.js` genera las notas con Web Audio, sin archivos de audio.
- **Nueva versión offline**: si cambias archivos, sube `CACHE = 'flow-v1'` a `flow-v2` en `sw.js` para que los navegadores descarten la caché anterior.

## Hoja de ruta

- [ ] Sincronización opcional entre dispositivos (p. ej. con un backend ligero o Supabase)
- [ ] Reordenar con gestos táctiles en móvil
- [ ] Subtareas
- [ ] Modo Pomodoro con descansos automáticos
- [ ] Fechas límite y vista por día
