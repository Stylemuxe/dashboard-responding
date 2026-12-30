# Agente de Responding · Equilibrio Total

Contesta solo, cada 5 minutos, los **comentarios y mensajes de Facebook e Instagram** de estas páginas,
usando Claude y el Manual de Responding del dashboard:

| Cuenta (id del dashboard) | Facebook | Instagram | Activo desde |
|---|---|---|---|
| `edomex` · Equilibrio Total Edomex | facebook.com/EquilibrioTotalEdomex (110427318472531) | @equilibriototaledomex | 12-dic-2026 |
| `et` · Equilibrio Total (página principal) | facebook.com/EulibrioTotal (103426168998997) | @equilibriototalmx | 15-dic-2026 |

- Todo lo dirige al WhatsApp **https://wa.link/equilibriototal**.
- Nunca da precios ni direcciones exactas. Si la respuesta trae un precio o un mapa, el script
  la cambia antes de publicarla.
- Las quejas las contesta con empatía, sin discutir y sin ofrecer descuentos.
- Ignora el spam y lo que ya contestó alguien del equipo.
- Solo atiende lo que llegue **después** de activarlo; no contesta el atraso viejo.
- Cada respuesta queda en el Sheet de Responding: en `registros` sale en el dashboard
  con la etiqueta **🤖 Agente**, y en `agente_log` se ve qué llegó y qué contestó.

## Instalación (una sola vez, ~10 min)

### 1. Llave de Claude
1. Entra a **platform.claude.com** (la Claude Console; es una cuenta aparte de tu plan de Claude).
2. **Billing**: carga saldo, por ejemplo 10 USD. Se cobra solo lo que se usa.
3. **API Keys → Create Key**: cópiala. No la mandes por chat ni la pegues en el código.

### 2. Pegar el agente en el Apps Script del Sheet de Responding
1. Abre el **Sheet de Responding**, el mismo que usa el dashboard: **Extensiones → Apps Script**.
2. Junto a "Archivos", da clic en **＋ → Secuencia de comandos** y nómbralo `agente_responding`.
3. Borra lo que traiga y pega **todo** el contenido de `agente/agente_responding.gs`. Guarda (💾).
   No toques `apps_script.gs` ni la implementación web: el agente va aparte.

### 3. Guardar las llaves (privadas)
En Apps Script, ve a **⚙️ Configuración del proyecto → Propiedades del script → Agregar propiedad**:

| Propiedad | Valor |
|---|---|
| `META_TOKEN` | El token largo de Meta de la app **"Claude Fabian"** (es `TOKEN_LAURA` en `ETH_Dashboard\actualizar_meta.py`) |
| `ANTHROPIC_API_KEY` | La llave del paso 1 |
| `CLAUDE_MODELO` | *(opcional)* `claude-opus-5-5` (default, el más inteligente) o `claude-haiku-5-5` (económico) |

### 4. Probar (no publica nada)
1. Arriba, en el selector de funciones, elige **`probar`** y presiona **▶ Ejecutar**.
2. La primera vez pide permisos: revisar la cuenta → **Configuración avanzada → Ir a … → Permitir**.
3. En el **Registro de ejecución** deben salir ✅ Página, ✅ Instagram y ✅ Claude contestó.
4. Abre la pestaña **`agente_log`** del Sheet. Las filas con `estado = simulacion` muestran
   qué **habría** contestado a lo de los últimos 3 días. Léelas: si algo no te gusta, avísame y ajusto las reglas.

### 5. Activar
Elige la función **`activar`** → **▶ Ejecutar**. Desde ese momento revisa cada 5 minutos y publica.
Para apagarlo: función **`detener`** → ▶.

### 6. Mensajes de Instagram (revisar una vez)
Para que el agente vea los DMs de Instagram, en la app de Instagram de @equilibriototaledomex ve a
**Configuración → Mensajes y respuestas a historias → Herramientas conectadas → Permitir acceso a los mensajes** (activado).
Hoy la API no ve ninguna conversación de Instagram, así que es probable que este interruptor esté apagado.

**Revisión del 24-dic-2026 (los DMs de Instagram no se contestan desde el 21-dic, en ninguna de las dos cuentas):**
- La app Claude Fabian **sí** tiene suscrito el campo `messages` de Instagram, y las dos páginas tienen `feed,messages`.
  Aun así Meta nunca ha mandado un aviso de DM real (solo llegan los de comentarios).
- Equilibrio Total: `/conversations?platform=instagram` da Timeout aunque se pida 1 sola conversación y solo el id
  (probado con v21, v24 y v27, y con las carpetas inbox/general/other). Es una falla del lado de Meta; antes del 21-dic sí leía.
- Edomex: la bandeja sale con 0 conversaciones, señal de que "Permitir acceso a los mensajes" está apagado.
- En la app de Meta, `instagram_manage_messages` está en "Listo para la prueba" (acceso estándar). Según la documentación de
  Meta, sin **Revisión de la app aprobada** los avisos de mensajes solo llegan de personas con rol en la app. Para recibir
  los DMs de cualquier cliente hay que pedir **acceso avanzado** a `instagram_manage_messages` en Revisión de la app.
- Ese interruptor solo existe en la app del celular: en instagram.com no aparece.
- Diagnósticos de solo lectura: `diagnosticoInstagram()` (suscripción de la app y bandeja de cada cuenta) y
  `probarBandejaInstagram()` (formas ligeras de leer la bandeja de la página principal).
- 28-dic-2026: desde el 26-dic el error a veces dice "Please reduce the amount of data". Se probó pedir menos (1 conversación
  solo con id, 5 con fecha, 3 con 2 mensajes): **todo** da Timeout a los ~26 s. No es por la cantidad de datos; no sirve
  aligerar la consulta. Sigue siendo del lado de Meta.

## Costos aproximados
Cada respuesta lleva el manual (~5 mil tokens, guardado en caché) más el comentario.
- **Opus 5.5**: ~0.5 a 3.5 centavos de dólar por respuesta.
- **Haiku 5.5**: ~0.1 centavos de dólar por respuesta.
Si se acaba el saldo, el agente se detiene y llega un correo de aviso, uno al día como máximo.

## Si algo falla
- Llega un correo "⚠️ Agente de Responding … con error" y la pestaña `agente_log` dice el motivo.
- **Token de Meta**: el acceso a datos de la app "Claude Fabian" vence el **24-ene-2027**. Antes de esa
  fecha hay que renovarlo y actualizar `META_TOKEN`.
- Si cambias el Manual en el dashboard, corre `python agente/construir.py` y vuelve a pegar el `.gs`.

## Agregar otra cuenta
En `agente_responding.gs`, copia el bloque de la cuenta dentro de `AGENTES`. Cambia `id` (el mismo del
dashboard), `nombre`, `pageId`, `igId`, `whatsapp` y `servicios`, y pon `activo: true`.
Ojo: el número de `facebook.com/profile.php?id=…` **no** es el ID de página; pídele a Claude que lo busque.
Luego vuelve a correr `activar`.

## Memoria y aprendizaje

- La pestaña `agente_aprendizaje` del Sheet es la memoria del agente: filas de tipo `regla` (obligatorias) o `ejemplo` (respuestas ideales). Pon `NO` en la columna `activo` para apagar una sin borrarla.
- Aprende solo de dos fuentes: las respuestas que el equipo escribe a mano en los comentarios, y las correcciones que se escriben en la columna `correccion` de `agente_log`. Si la corrección empieza con `regla:`, se guarda como regla.

## Autoevaluación diaria (el agente aprende solo)

- `autoevaluar()` corre cada noche a las 23 h (hora de México). Claude revisa, de 15 en 15, todo lo que el agente
  contestó o ignoró desde la última revisión, contra el manual y la memoria.
- Lo que estuvo mal entra a `agente_aprendizaje` como ejemplo corregido (`origen = auditoria`); si un error se repite o
  es grave, se vuelve regla (máximo 2 por lote y 25 activas por cuenta: las más viejas se apagan solas); las mejores
  respuestas quedan como ejemplo (`origen = auditoria_buena`).
- Al terminar manda un correo "🧠 Agente de Responding: lo que aprendió hoy" con la calificación, las reglas nuevas y
  cada respuesta corregida (antes y ahora). En `agente_log` queda una línea `autoevaluacion: NN/100 · …`.
- Para quitar algo que aprendió: `activo = NO` en su fila. Para apagarla: `detenerAutoevaluacion()`; para volver a
  programarla: `activarAutoevaluacion()`.
- Orden de importancia de los ejemplos: correcciones del equipo, manuales, auditoría, respuestas del equipo, auditoría buena.
- Primera corrida (22-dic-2026): Edomex 86/100 (24 revisadas, 4 corregidas), Equilibrio Total 81/100 (82 revisadas, 17 corregidas).

## Avisos de Meta (webhook): comentarios que las listas no traen

Los anuncios de dos formatos (video 9:16 para Reels/Historias + 4:5 para feed, los que sube
`pauta-sucursal/scripts/meta/armar_campana.py`) generan una **copia para Reels** que ninguna lista de la
API muestra (ni `ads_posts`, ni `videos`, ni `advideos`). Los comentarios hechos ahí no aparecían en ninguna
vuelta; Business Suite sí los muestra (hilo "FB_AD_POST" con enlace `/reel/<video>/`). Caso detectado el
17-dic-2026 en "AJUSCO AD5 OFERTA PRIMERO - 9 DIC".

Solución (activa desde el 17-dic-2026): Meta **avisa cada comentario nuevo** al web app del dashboard
(`doPost` en `Código.gs` / `apps_script.gs`), el agente lo apunta en la pestaña `agente_avisos` y la
siguiente vuelta de `revisar()` lo atiende **antes que nada**, volviendo a leer el comentario en Meta
(un aviso falso no puede hacerle publicar nada). Cubre Facebook (campo `feed`), comentarios de Instagram
(campo `comments`) y, desde el 21-dic-2026, **mensajes directos de Instagram** (campo `messages`): la bandeja de
Instagram de la página principal no se puede leer por la API (Meta corta la consulta con "reduce the amount of
data" / Timeout), así que esos avisos son la única vía; se apuntan con red `instagram_dm` y el agente contesta por
el Send API, usando la conversación si Meta la deja leer o los avisos previos de esa persona como hilo.

Alta, si hubiera que repetirla:
1. En Apps Script corre `configurarWebhook()`: imprime la URL `/exec` y la clave de verificación
   (propiedad `WEBHOOK_VERIFY`). Tras cualquier cambio en `Código.gs`, publica **Nueva versión** de la
   implementación web (la URL no cambia).
2. En developers.facebook.com → app **Claude Fabian** (828564366504719) → Webhooks: en **Page** y en
   **Instagram** pega la URL y la clave, "Verificar y guardar", y activa `feed` (Page) y `comments` + `messages` (Instagram).
3. Corre `suscribirPaginas()` (o `POST /<pageId>/subscribed_apps?subscribed_fields=feed,messages` con el token de página).
4. Cualquier cambio en `recibirWebhook_` o `doPost` corre con la **versión publicada** del web app: publica
   "Versión nueva" en Gestionar implementaciones (la URL no cambia).

Estados en `agente_avisos`: `pendiente` (por atender), `hecho`, `ya atendido`, `propio` (lo escribió la
página), `fuera de fecha`, `fuera de ventana` (mensaje de más de 23 h: Meta ya no deja contestarlo), `sin texto`, `no disponible: …` (borrado o sin permiso).

## TikTok: comentarios de anuncios

Solo los comentarios de **primer nivel en anuncios** de la cuenta publicitaria **Equilibrio Total0911**
(`7277654909682565121`). TikTok no deja leer comentarios orgánicos ni mensajes por esta vía, y guarda los comentarios 90 días.

- App de desarrollador: **"Agente Responding ETH"** en https://business-api.tiktok.com/portal/apps
  (cuenta de TikTok for Business del Chrome laboral). Permisos: Ad comments (todo), Ad account information, Read ads.
  Redirect URL = la URL `/exec` del web app. El perfil de desarrollador tarda hasta 3 días en aprobarse.
- Alta, cuando TikTok apruebe la app:
  1. Propiedades del script: `TIKTOK_APP_ID` (App ID) y `TIKTOK_SECRET` (Secret), de My Apps → App Detail.
     El Secret se copia y se pega directo en Apps Script; no se escribe en el chat ni en archivos.
  2. Publicar **Versión nueva** del web app (doGet recibe el regreso de TikTok).
  3. Correr `enlaceTikTok()`, abrir el enlace del registro de ejecución y autorizar la cuenta publicitaria.
     Al volver, el web app cambia el código por el token y lo guarda solo en `TIKTOK_TOKEN`. Desde ese momento
     (`INICIO_tiktok`) contesta lo nuevo; lo anterior no.
- Ojo: si al volver de TikTok Google abre la dirección con `/macros/u/1/s/…` y dice "Página no encontrada"
  (pasa con varias cuentas de Google abiertas), revisar en **Ejecuciones** si corrió `doGet`; si no, abrir la misma
  dirección quitando `/u/1` antes de que pase 1 hora (el código de TikTok vence y sirve una sola vez).
- `probarTikTok()` (solo lectura) dice cuántos grupos de anuncios y comentarios ve el agente.
- Cada vuelta lee los grupos de anuncios (`/ad/get/`, 1 h en caché) y los comentarios de los últimos 7 días
  (`/comment/list/`), contesta con `/comment/post/` usando la misma identidad del anuncio y oculta quejas, groserías
  y spam con `/comment/status/update/`. Respuestas de máximo 150 caracteres (si no cabe, va una versión corta con el WhatsApp).
- En TikTok el WhatsApp es **https://wa.link/equilibriototal-tiktok** (campo `whatsappTikTok` del agente `et`, se mide aparte).
  El agente lo cambia solo en respuestas de TikTok; Facebook e Instagram siguen con el enlace general.
- En `agente_log` y en el dashboard salen con red `tiktok`, en la cuenta Equilibrio Total.
- Comentarios cuyo anuncio ya no existe (TikTok los devuelve con `ad_id` 0): la API rechaza la respuesta
  ("52404 Internal error"). El agente no los manda a Claude; los anota en `agente_log` como `sin_anuncio` con el enlace
  del video para contestarlos a mano en la app. Un anuncio pausado o con la campaña apagada sí se puede contestar.
- `diagnosticoTikTok()` (solo lectura): cada comentario de los últimos 90 días con su anuncio, estado, identidad y qué pasó.
- Atrasados de TikTok: propiedad `TIKTOK_DIAS` (hasta 90) y `INICIO_tiktok` hacia atrás. Lee en tramos de 30 días
  con todas las páginas; cuando una vuelta completa ya no encuentra nada, `TIKTOK_DIAS` se borra sola y vuelve a 7 días.

## Comentarios atrasados

- `ponerAlCorriente()` junta los comentarios sin respuesta de los últimos 365 días (propiedad `ATRASO_DIAS`) y contesta 20 cada 5 minutos, del más nuevo al más viejo. Avance en la pestaña `agente_cola`. Se apaga sola al terminar y manda un correo. Para pararla: `detenerAtrasados()`.
- Si el comentario tiene más de 7 días, la respuesta empieza con una disculpa por la demora.
- Cada respuesta guarda cuándo se escribió el comentario: columna O (`fecha_comentario`) de `agente_log` y `"d"` en el
  registro del dashboard. Lo contestado con **más de 7 días de retraso** es un *atrasado*: el dashboard lo saca de
  Respondidos, de la tasa de llegada, de negativos y de las gráficas del periodo, y lo muestra en Gráficas →
  "🕰️ Comentarios atrasados contestados por el agente" (por mes en que se escribió, cuenta y red) y en Historial → 🕰️ Atrasados.
  El CSV trae `fecha_del_comentario` y `atrasado`.
- `fechasDeComentarios()` (una sola vez, ya corrida el 22-dic-2026) rellenó esas fechas en lo contestado antes de este cambio:
  desde `agente_cola` o preguntando a Meta; los comentarios que Meta ya no encuentra quedan como "sin fecha".

## Quejas

- Las quejas en comentarios públicos se contestan y luego se ocultan (no se borran; se pueden volver a mostrar). Se apaga con `OCULTAR_QUEJAS = false`.
- Las fallas pasajeras de Meta se reintentan solas y no mandan correo.

### Libro de quejas para Calidad (desde el 29-dic-2026): SOLO reseñas de Google

- Decisión de Fabian (29-dic-2026): al libro de Calidad **solo van las quejas de las reseñas de Google**. Lo de Facebook, Instagram y TikTok **no** se anota (se quitó `registrarQueja_` y los campos `sede` / `resumen_queja` del agente; el agente sigue contestando y ocultando lo negativo como siempre).
- Libro: **"Quejas de reseñas de Google – Seguimiento Calidad"**, id `10Y1HwrFzx--_bZLrHmmhpncgeliS_tIbOB0Uj4Werc8`, en la cuenta personal de Fabian. Es un archivo **aparte** a propósito: nunca se comparte el Sheet del agente (quien lo edita puede ver las llaves).
- Queja = reseña de 1 a 3 estrellas. Arrancó con las 205 de 2021 a dic-2026 (todas ya contestadas).
- Una pestaña por mes (2025 y 2026; antes de 2025, una por año), de la más nueva a la más vieja, y **Resumen** (por mes: quejas, atendidas, pendientes, % atendido; por sede No/Sí; por estrellas). Plantilla oculta `_plantilla` (sheetId 800) para crear meses nuevos.
- Columnas: folio, fecha, sede, estrellas, usuario, reseña, respuesta publicada, fecha de respuesta, quejas de ese usuario, **¿Calidad ya la atendió? (No/Sí, etiqueta de color)**, responsable, paciente/teléfono, acciones y notas, fecha de cierre, id_reseña (oculta). J a N son de Calidad: nadie más las toca.
- Fechas exactas: la página business.google.com/reviews trae los datos en el script `ds:3` (x[8] fecha ms, x[19] estrellas, x[27] código de tienda, x[14] respuesta). Las siguientes páginas llegan por `batchexecute`.
- **Portal de Reseñas de Google** (antes "App de Calidad"; el nombre lo pidió Fabian el 29-dic-2026, no decirle "Portal de Calidad"): página sobre el libro para que Calidad dé seguimiento a cada queja. **Link que se comparte:** https://stylemuxe.github.io/dashboard-responding/resenas-google/ (GitHub Pages). El link de Apps Script sirve la misma página: https://script.google.com/macros/s/AKfycbyb17L-dNL1hx3vojDUiOEtPC3y46JGvpbUrVIug15uquEtWv3vw1DJWTRY8iCUI76Q_g/exec . Proyecto de Apps Script aparte "App Calidad - Quejas de Google" (id `1xJcMimxucdbj7CKMaO_8SltX-UNGLYOgm4xjBxPM9SfAK8nu6O34D1Gy`), versión 6 desde el 29-dic-2026.
  - Código: la página se escribe en `calidad/portal.src.html` (una sola fuente). `python calidad/armar.py` arma las dos copias: `resenas-google/index.html` (Pages) y la variable `PAGINA` de `calidad/app_calidad.gs` (Apps Script). Esas dos copias no se editan a mano.
  - Para publicar un cambio, **primero el servidor y luego Pages**: pegar `calidad/app_calidad.gs` en el editor, guardar, correr `probarApi()` (prueba con el libro real y deja la fila como estaba), Implementar > Gestionar implementaciones > Editar > "Versión nueva" > Implementar (así el link no cambia). Después, `git push` de `resenas-google/`. Al revés, una página nueva hablaría con un servidor viejo.
  - Acceso (decisión de Fabian para no batallar con permisos): abre para cualquiera con el link, sin iniciar sesión, pero **pide una clave** (propiedad `CLAVE_CALIDAD` del script, nunca en el código ni en git). Pide el nombre una vez y con él firma las notas. El libro sigue privado. `nuevaClave()` crea otra clave: la anterior deja de servir y la página que esté abierta pide entrar de nuevo. `probarClave()`, `probarApp()`, `probarApi()` y `resumenDatos()` comprueban que todo funcione. 20 claves malas en 15 min bloquean 15 min.
  - Cómo guarda: campo por campo (solo lo que la persona tocó), sin botón de guardar. La **bitácora** (columna M) es de solo agregar: cada nota queda como `[dd/MM/yyyy HH:mm · Nombre] texto`; marcar atendida o reabrir agrega su renglón (`✓` / `↩`), y "Deshacer" justo después de marcar quita ese renglón en vez de agregar otro. Todos ven lo mismo: la página revisa cada 60 s la propiedad `VERSION` del script y vuelve a traer el libro si cambió.
  - `?demo` al final del link abre una demostración con datos inventados, sin clave y sin tocar el libro (para juntas y capacitación).
  - Diseño: para este portal Fabian dejó libres los colores y el logo (29-dic-2026); tiene modo día y noche. No aplica a otras piezas de ETH.
  - En un Chrome con varias cuentas de Google abiertas, el link `/exec` puede dar "No se puede abrir el archivo" (Google lo manda a /u/1/): por eso se comparte el de GitHub Pages.
  - Video de cómo funciona (720p, narrado con la voz de Dany): se graba sobre `?demo` con Edge sin ventana (transmisión de pantalla de DevTools); no va en git. Dos cosas que ya fallaron: (1) a los ~5 s de abrir, el navegador acomoda su ventana y le quita 34 px de alto, así que hay que esperar ~6 s antes de medirla y tirar cualquier cuadro que no mida 1440×810, o el video "se hace grande y chiquito"; no mezclar capturas con la transmisión. (2) Revisar la voz con un transcriptor antes de entregar: sin coma antes de "de Equilibrio Total" la marca se oía como "equilibria". Los programas quedaron en `calidad/video/` tal como se corrieron (al moverlos ahí solo se revisó la sintaxis, no se volvieron a correr): `grabar.js` graba y abre `http://127.0.0.1:8766/index.html`, así que antes hay que servir `resenas-google/` en ese puerto; `piloto.js` es el recorrido con sus subtítulos; `armar_video.py <carpeta de trabajo> <salida.mp4>` graba, revisa el encuadre y mezcla; `remezcla.py` vuelve a mezclar la voz sobre una toma ya grabada y trae fijos los tiempos y la carpeta de la toma del 29-dic. Las 13 frases de voz están en `calidad/video/voz/` solo en esta compu (fuera de git; si faltan, se regeneran con ElevenLabs); la frase 11 dura 4.5 s, así que la última tiene que empezar después de que termine, como hace `remezcla.py`.
