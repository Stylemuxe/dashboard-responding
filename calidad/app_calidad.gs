/**
 * Portal de Reseñas de Google · Quejas de reseñas de Google para Calidad (Equilibrio Total)
 * -----------------------------------------------------------------
 * Proyecto de Apps Script aparte del agente de responding ("App Calidad - Quejas de Google"):
 * aquí no hay ninguna llave de Meta, TikTok ni Anthropic.
 *
 * El libro es la base de datos y la memoria: una pestaña por mes ("Diciembre 2026", "Año 2024"...),
 * columnas A–O. El portal solo lee y escribe las columnas de Calidad:
 *   J ¿Calidad ya la atendió? (No/Sí) · K Responsable · L Paciente / teléfono
 *   M Bitácora de notas · N Fecha de cierre
 * Nunca toca A–I ni O (los llena la revisión diaria de reseñas).
 *
 * Bitácora (columna M): cada nota es un renglón "[dd/MM/aaaa HH:mm · Nombre] texto". El portal
 * solo AGREGA renglones (nunca borra ni reescribe), así dos personas no se pisan y todos ven
 * quién escribió qué y cuándo. Marcar como atendida o reabrir también deja su renglón.
 *
 * Dónde vive la página: en GitHub Pages (calidad/index.html del repo dashboard-responding) y
 * habla con este proyecto por doPost (JSON). El link /exec de este proyecto sirve la misma página.
 * El código de la página se arma con calidad/armar.py desde calidad/portal.src.html.
 *
 * Acceso (decisión de Fabian, 29-dic-2026): abre con el link, sin iniciar sesión, y pide una CLAVE.
 * El libro sigue privado: el portal lo lee y escribe con la cuenta de Fabian.
 *   Publicar: App web · Ejecutar como: yo · Quién tiene acceso: cualquier usuario.
 *   La clave vive en Propiedades del script (CLAVE_CALIDAD), nunca en este código ni en git.
 *   nuevaClave() crea una clave nueva (la anterior deja de servir) y la muestra en el registro.
 *   Tras 20 claves equivocadas en 15 minutos el portal se bloquea 15 minutos.
 */

var LIBRO_ID = "10Y1HwrFzx--_bZLrHmmhpncgeliS_tIbOB0Uj4Werc8";
var ZONA = "America/Mexico_City";
var MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
var RE_HOJA = new RegExp("^((" + MESES.join("|") + ") (\\d{4})|Año (\\d{4}))$");
var TOPE_BITACORA = 45000;   // una celda de Sheets aguanta 50,000 caracteres

/** El link /exec de este proyecto: la misma página, servida por Google. */
function doGet() {
  return HtmlService.createHtmlOutput(PAGINA.split("__LOGO__").join(LOGO_ETH))
    .setTitle("Portal de Reseñas de Google · Equilibrio Total")
    .addMetaTag("viewport", "width=device-width, initial-scale=1")
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/** La página montada en GitHub Pages pide y guarda todo por aquí (JSON). */
function doPost(e) {
  var r;
  try {
    var p = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    r = api(p.accion, p.datos, p.clave);
  } catch (err) {
    r = { ok: false, error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

/** Una sola puerta para todo lo que pide la página (por doPost o por google.script.run). */
function api(accion, datos, clave) {
  try {
    if (accion === "ping") return { ok: true, app: "calidad" };
    revisarClave_(clave);
    var r;
    if (accion === "entrar" || accion === "datos") r = getDatos_();
    else if (accion === "version") r = { version: version_() };
    else if (accion === "guardar") r = guardar_(datos || {});
    else if (accion === "nota") r = nota_(datos || {});
    else throw new Error("No conozco esa acción.");
    r.ok = true;
    return r;
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}

function libro_() { return SpreadsheetApp.openById(LIBRO_ID); }

function claveHoja_(nombre) {
  var m = nombre.match(RE_HOJA);
  if (!m) return null;
  return m[4] ? m[4] + "-00" : m[3] + "-" + ("0" + (MESES.indexOf(m[2]) + 1)).slice(-2);
}

function fecha_(v, formato) {
  if (!v) return "";
  if (v instanceof Date) return Utilities.formatDate(v, ZONA, formato);
  return String(v);
}

/** Cada vez que alguien guarda algo sube este número: así las páginas abiertas saben que hay cambios. */
function version_() { return Number(PropertiesService.getScriptProperties().getProperty("VERSION") || 0); }
function subeVersion_() {
  var v = version_() + 1;
  PropertiesService.getScriptProperties().setProperty("VERSION", String(v));
  return v;
}

/** Todas las quejas de todas las pestañas de mes, más la lista de pestañas (de la más nueva a la más vieja). */
function getDatos_() {
  var hojas = libro_().getSheets()
    .map(function (sh) { return { sh: sh, nombre: sh.getName(), clave: claveHoja_(sh.getName()) }; })
    .filter(function (h) { return h.clave; })
    .sort(function (a, b) { return a.clave < b.clave ? 1 : -1; });
  var quejas = [];
  hojas.forEach(function (h) {
    var n = h.sh.getLastRow();
    if (n < 2) return;
    h.sh.getRange(2, 1, n - 1, 15).getValues().forEach(function (r, i) {
      if (!r[0] && !r[14]) return;
      quejas.push({
        hoja: h.nombre, fila: i + 2, folio: String(r[0]),
        fecha: fecha_(r[1], "dd/MM/yyyy HH:mm"), orden: r[1] instanceof Date ? r[1].getTime() : 0,
        sede: String(r[2] || "Sin sede"), estrellas: Number(r[3]) || 0, usuario: String(r[4] || ""),
        resena: String(r[5] || ""), respuesta: String(r[6] || ""), fechaResp: fecha_(r[7], "dd/MM/yyyy HH:mm"),
        conteo: Number(r[8]) || 1, atendida: String(r[9]) === "Sí", responsable: String(r[10] || ""),
        paciente: String(r[11] || ""), notas: String(r[12] || ""), cierre: fecha_(r[13], "yyyy-MM-dd"),
        id: String(r[14] || "")
      });
    });
  });
  return { meses: hojas.map(function (h) { return h.nombre; }), quejas: quejas, actualizado: fecha_(new Date(), "dd/MM/yyyy HH:mm"), version: version_() };
}

/** La fila de una queja: la que dice la página si sigue siendo esa; si no, la busca por su id (columna O) o su folio. */
function filaDe_(sh, q) {
  var id = String(q.id || ""), folio = String(q.folio || ""), fila = Number(q.fila) || 0, ultima = sh.getLastRow();
  if (fila >= 2 && fila <= ultima) {
    var v = sh.getRange(fila, 1, 1, 15).getValues()[0];
    if (String(v[14]) === id && (id || String(v[0]) === folio)) return fila;
  }
  if (ultima >= 2) {
    var filas = sh.getRange(2, 1, ultima - 1, 15).getValues(), i;
    if (id) { for (i = 0; i < filas.length; i++) if (String(filas[i][14]) === id) return i + 2; }
    else if (folio) { for (i = 0; i < filas.length; i++) if (String(filas[i][0]) === folio) return i + 2; }
  }
  throw new Error("No encontré la queja " + folio + " en " + q.hoja + ". Actualiza la página.");
}

function autor_(a) {
  a = String(a || "").replace(/[\[\]\r\n]/g, " ").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "").slice(0, 40);
  return a || "Calidad";
}
function sello_(autor) { return "[" + fecha_(new Date(), "dd/MM/yyyy HH:mm") + " · " + autor_(autor) + "] "; }
function agrega_(bitacora, renglon) {
  var t = (bitacora ? String(bitacora).replace(/\s+$/, "") + "\n" : "") + renglon;
  if (t.length > TOPE_BITACORA) throw new Error("La bitácora de esta queja está llena. Avísale a Fabian.");
  return t;
}

/** Para "Deshacer": si el último renglón es ese aviso del sistema, de esa misma persona, lo quita. Si no, devuelve null. */
function quitaUltimo_(bitacora, autor, texto) {
  var r = String(bitacora || "").replace(/\s+$/, "").split("\n"), ult = r[r.length - 1] || "";
  var m = ult.match(/^\[\d{2}\/\d{2}\/\d{4} \d{2}:\d{2} · ([^\]]*)\] (.*)$/);
  if (!m || m[1] !== autor_(autor) || m[2] !== texto) return null;
  r.pop();
  return r.join("\n");
}

/**
 * Guarda el seguimiento de una queja: estado (J), responsable (K), paciente (L) y cierre (N).
 * Solo cambia lo que la página manda; lo demás se queda como está en el libro, así dos personas
 * que editan cosas distintas de la misma queja no se pisan. Devuelve cómo quedó la fila.
 * La bitácora (M) no se reescribe; solo se le agrega un renglón si la queja cambia de estado.
 * K, L y M se guardan como texto tal cual (un teléfono "+52…" o un "=" no se vuelven fórmula).
 */
function guardar_(q) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = libro_().getSheetByName(q.hoja);
    if (!sh) throw new Error("No encontré la pestaña " + q.hoja);
    var fila = filaDe_(sh, q);
    var actual = sh.getRange(fila, 10, 1, 5).getValues()[0];
    var antes = String(actual[0]) === "Sí";
    var ahora = q.atendida === undefined ? antes : !!q.atendida;
    var responsable = q.responsable === undefined ? String(actual[1] || "") : String(q.responsable || "").slice(0, 200);
    var paciente = q.paciente === undefined ? String(actual[2] || "") : String(q.paciente || "").slice(0, 300);
    var cierre = actual[4];
    if (q.cierre !== undefined) cierre = /^\d{4}-\d{2}-\d{2}$/.test(String(q.cierre || "")) ? new Date(q.cierre + "T12:00:00") : "";
    if (ahora && !cierre) cierre = new Date();
    var notas = String(actual[3] || "");
    if (q.notas !== undefined) notas = String(q.notas || "").slice(0, 5000);   // páginas viejas que aún mandan el texto completo
    else if (antes !== ahora) {
      // "Deshacer" en la página: en vez de sumar otro aviso, quita el que se acaba de poner
      var sinUltimo = q.deshacer ? quitaUltimo_(notas, q.autor, ahora ? "↩ Reabrió la queja" : "✓ Marcó la queja como atendida") : null;
      notas = sinUltimo !== null ? sinUltimo : agrega_(notas, sello_(q.autor) + (ahora ? "✓ Marcó la queja como atendida" : "↩ Reabrió la queja"));
    }
    if (antes !== ahora || !String(actual[0])) sh.getRange(fila, 10).setValue(ahora ? "Sí" : "No");
    sh.getRange(fila, 11, 1, 3).setNumberFormat("@").setValues([[responsable, paciente, notas]]);
    if (q.cierre !== undefined || (cierre && !actual[4])) sh.getRange(fila, 14).setValue(cierre);
    return {
      fila: fila, atendida: ahora, responsable: responsable, paciente: paciente, cierre: fecha_(cierre, "yyyy-MM-dd"),
      notas: notas, guardado: fecha_(new Date(), "HH:mm"), version: subeVersion_()
    };
  } finally {
    lock.releaseLock();
  }
}

/** Agrega una nota a la bitácora de una queja, firmada con nombre y hora. */
function nota_(d) {
  var texto = String(d.texto || "").replace(/\r\n?/g, "\n").replace(/^\s+|\s+$/g, "").slice(0, 2000);
  if (!texto) throw new Error("La nota está vacía.");
  // un renglón que empiece como sello ("[dd/MM/aaaa …") se confundiría con otra nota: se le antepone un espacio
  texto = texto.split("\n").map(function (l) { return /^\[\d{2}\/\d{2}\/\d{4} /.test(l) ? " " + l : l; }).join("\n");
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = libro_().getSheetByName(d.hoja);
    if (!sh) throw new Error("No encontré la pestaña " + d.hoja);
    var fila = filaDe_(sh, d), celda = sh.getRange(fila, 13);
    var notas = agrega_(String(celda.getValue() || ""), sello_(d.autor) + texto);
    celda.setNumberFormat("@").setValue(notas);
    return { fila: fila, notas: notas, guardado: fecha_(new Date(), "HH:mm"), version: subeVersion_() };
  } finally {
    lock.releaseLock();
  }
}


/* ---------- Acceso con clave ---------- */
function claveGuardada_() { return PropertiesService.getScriptProperties().getProperty("CLAVE_CALIDAD") || ""; }

function revisarClave_(clave) {
  var cache = CacheService.getScriptCache();
  var fallos = Number(cache.get("fallos") || 0);
  if (fallos >= 20) throw new Error("Demasiados intentos. Espera 15 minutos.");
  var buena = claveGuardada_();
  if (!buena) throw new Error("El portal aún no tiene clave. Avísale a Fabian.");
  if (String(clave || "").replace(/\s+/g, "").toUpperCase() !== buena) {
    cache.put("fallos", String(fallos + 1), 900);
    throw new Error("CLAVE: La clave no es correcta.");
  }
}

/** Lo que llamaba la página anterior (por si alguien la tiene abierta): siempre con la clave. */
function entrar(clave) { revisarClave_(clave); return getDatos_(); }
function getDatos(clave) { revisarClave_(clave); return getDatos_(); }
function guardar(q, clave) { revisarClave_(clave); var r = guardar_(q); r.ok = true; return r; }

/** Corre esto en el editor para crear o cambiar la clave; sale en el registro de ejecución. */
function nuevaClave() {
  var letras = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", c = "";
  for (var i = 0; i < 6; i++) c += letras.charAt(Math.floor(Math.random() * letras.length));
  c = "CAL-" + c;
  PropertiesService.getScriptProperties().setProperty("CLAVE_CALIDAD", c);
  CacheService.getScriptCache().remove("fallos");
  Logger.log("Clave nueva del portal de Calidad: " + c);
}

/** Prueba de la clave: una equivocada debe fallar y la buena debe entrar. */
function probarClave() {
  var mala = "";
  try { getDatos("NO-ES-LA-CLAVE"); mala = "ENTRÓ (mal)"; } catch (e) { mala = "rechazada (" + e.message + ")"; }
  CacheService.getScriptCache().remove("fallos");
  var d = getDatos(claveGuardada_());
  Logger.log("Clave equivocada: " + mala + " · clave buena: entró, " + d.quejas.length + " quejas");
}

/**
 * Prueba completa desde el editor, por la misma puerta que usa la página (doPost):
 * entra, deja una nota, marca una queja como atendida y la regresa EXACTAMENTE como estaba.
 * No muestra la clave ni datos de pacientes en el registro.
 */
function probarApi() {
  function post(o) { return JSON.parse(doPost({ postData: { contents: JSON.stringify(o) } }).getContent()); }
  var clave = claveGuardada_(), sale = [];
  sale.push("ping: " + JSON.stringify(post({ accion: "ping" })));
  var mala = post({ accion: "entrar", clave: "NO-ES-LA-CLAVE" });
  CacheService.getScriptCache().remove("fallos");
  sale.push("clave equivocada: " + (mala.ok ? "ENTRÓ (mal)" : "rechazada"));
  sale.push("sin clave no guarda: " + (post({ accion: "nota", datos: { texto: "x" } }).ok ? "GUARDÓ (mal)" : "rechazado"));
  CacheService.getScriptCache().remove("fallos");
  var d = post({ accion: "entrar", clave: clave });
  sale.push("entrar: " + (d.ok ? d.quejas.length + " quejas · " + d.meses.length + " pestañas · versión " + d.version : "FALLÓ: " + d.error));
  var q = d.ok ? d.quejas.filter(function (x) { return !x.atendida; })[0] : null;
  if (q) {
    var sh = libro_().getSheetByName(q.hoja), rango = sh.getRange(q.fila, 10, 1, 5);
    var original = rango.getValues(), formatos = rango.getNumberFormats();
    var base = { hoja: q.hoja, fila: q.fila, id: q.id, folio: q.folio };
    var n = post({ accion: "nota", clave: clave, datos: { hoja: base.hoja, fila: base.fila, id: base.id, folio: base.folio, texto: "Nota de prueba\ncon dos renglones", autor: "Prueba [x]" } });
    sale.push("nota: " + (n.ok ? "guardada → " + n.notas.split("\n").slice(-2).join(" ⏎ ") : "FALLÓ: " + n.error));
    post({ accion: "guardar", clave: clave, datos: { hoja: base.hoja, fila: base.fila, id: base.id, folio: base.folio, responsable: "Prueba", autor: "Prueba" } });
    var g = post({ accion: "guardar", clave: clave, datos: { hoja: base.hoja, fila: base.fila, id: base.id, folio: base.folio, atendida: true, paciente: "+52 55 0000 0000", cierre: "", autor: "Prueba" } });
    var leido = rango.getDisplayValues()[0];
    sale.push("guardar por partes: " + (g.ok ? "J=" + leido[0] + " · K=" + leido[1] + " (se conservó) · L=" + leido[2] + " · cierre=" + g.cierre + " · último renglón: " + g.notas.split("\n").pop() : "FALLÓ: " + g.error));
    rango.setNumberFormats(formatos).setValues(original);
    var fin = rango.getDisplayValues()[0];
    sale.push(q.folio + " regresada como estaba: J=" + fin[0] + " · K con " + fin[1].length + " letras · L con " + fin[2].length + " · M con " + fin[3].length + " (antes " + String(original[0][3] || "").length + ")");
  } else if (d.ok) sale.push("No hay quejas pendientes para probar notas.");
  Logger.log(sale.join("\n"));
}

/** Diagnóstico sin datos personales: solo conteos y tamaños, para revisar que la página aguante los datos reales. */
function resumenDatos() {
  var d = getDatos_(), q = d.quejas, sedes = {}, est = {}, hojas = {};
  function largo(k) { return q.reduce(function (m, x) { return Math.max(m, String(x[k] || "").length); }, 0); }
  function cuantas(f) { return q.filter(f).length; }
  q.forEach(function (x) { sedes[x.sede] = (sedes[x.sede] || 0) + 1; est[x.estrellas] = (est[x.estrellas] || 0) + 1; hojas[x.hoja] = (hojas[x.hoja] || 0) + 1; });
  Logger.log([
    "quejas " + q.length + " · pestañas " + d.meses.length + " · por atender " + cuantas(function (x) { return !x.atendida; }),
    "largo máximo → usuario " + largo("usuario") + " · reseña " + largo("resena") + " · respuesta " + largo("respuesta") + " · sede " + largo("sede") + " · bitácora " + largo("notas") + " · responsable " + largo("responsable") + " · folio " + largo("folio"),
    "sin texto " + cuantas(function (x) { return !x.resena; }) + " · sin respuesta " + cuantas(function (x) { return !x.respuesta; }) + " · sin fecha " + cuantas(function (x) { return !x.orden; }) + " · sin id " + cuantas(function (x) { return !x.id; }) + " · con más de una queja " + cuantas(function (x) { return x.conteo > 1; }) + " (máx " + q.reduce(function (m, x) { return Math.max(m, x.conteo || 0); }, 0) + ")",
    "con bitácora " + cuantas(function (x) { return x.notas; }) + " · con responsable " + cuantas(function (x) { return x.responsable; }) + " · con paciente " + cuantas(function (x) { return x.paciente; }) + " · con cierre " + cuantas(function (x) { return x.cierre; }),
    "estrellas " + JSON.stringify(est),
    "sedes (" + Object.keys(sedes).length + ") " + JSON.stringify(sedes),
    "por pestaña " + JSON.stringify(hojas),
    "forma de las fechas → fecha " + (q[0] ? q[0].fecha.replace(/\d/g, "9") : "") + " · respuesta " + (q[0] ? q[0].fechaResp.replace(/\d/g, "9") : "") + " · cierre " + ((q.filter(function (x) { return x.cierre; })[0] || {}).cierre || "(ninguno)").replace(/\d/g, "9")
  ].join("\n"));
}

/** Prueba anterior, se conserva: lee todo, marca una queja como atendida y la regresa como estaba. */
function probarApp() {
  var d = getDatos_();
  Logger.log("Pestañas: " + d.meses.length + " · quejas: " + d.quejas.length);
  var q = d.quejas.filter(function (x) { return !x.atendida; })[0];
  if (!q) { Logger.log("No hay quejas pendientes para probar."); return; }
  var sh = libro_().getSheetByName(q.hoja), rango = sh.getRange(q.fila, 10, 1, 5);
  var original = rango.getValues(), formatos = rango.getNumberFormats();
  var r1 = guardar_({ hoja: q.hoja, fila: q.fila, id: q.id, folio: q.folio, atendida: true, responsable: q.responsable, paciente: q.paciente, cierre: q.cierre, autor: "Prueba" });
  var leida = sh.getRange(r1.fila, 10).getValue();
  rango.setNumberFormats(formatos).setValues(original);
  Logger.log(q.folio + " en " + q.hoja + ": marcada → " + leida + " · regresada → " + sh.getRange(r1.fila, 10).getValue());
}


var PAGINA = `<!DOCTYPE html>
<html lang="es" data-tema="claro"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Portal de Reseñas de Google · Equilibrio Total</title>
<meta name="robots" content="noindex, nofollow">
<base target="_top">
<script>try{var t0=localStorage.getItem("calidadTema");if(t0)document.documentElement.setAttribute("data-tema",t0)}catch(e){}</script>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400..600;1,9..144,400..600&family=Montserrat:ital,wght@0,400..800;1,400..600&display=swap" rel="stylesheet">
<style>
/* ═══════════════════════════════════════════════════════════════════
   Portal de Reseñas de Google · Equilibrio Total
   Fuente: calidad/portal.src.html  →  se arma con calidad/armar.py
   Vidrio sobre color vivo. Base de marca (petróleo, profundo, oliva, marfil)
   más un coral para lo que espera atención.
   ═══════════════════════════════════════════════════════════════════ */
:root{
  --petroleo:#3F7A89;--profundo:#1F3A5F;--oliva:#A7BA8D;--marfil:#F4EDE3;--tinta:#101C2E;--coral:#E8674A;--coral-s:#FF9B7D;--agua:#7FB5C2;
  --fondo:#F4EDE3;
  --txt:#101C2E;--txt2:rgba(16,28,46,.76);--txt3:rgba(16,28,46,.64);
  --vid:rgba(255,255,255,.56);--vid2:rgba(255,255,255,.76);--vid-b:rgba(255,255,255,.62);--vid-luz:rgba(255,255,255,.92);
  --rim1:rgba(255,255,255,.95);--rim2:rgba(255,255,255,.55);
  --sol:#FFFFFF;--sol2:rgba(255,255,255,.5);
  --pelo:rgba(16,28,46,.09);--pelo2:rgba(16,28,46,.17);
  --campo:rgba(255,255,255,.86);
  --marca:#1F3A5F;--accion:#2F6B7B;
  --pend:#E8674A;--pend-t:#B83F24;--pend-f:rgba(232,103,74,.13);
  --ok:#A7BA8D;--ok-t:#4F6C30;--ok-f:rgba(167,186,141,.36);
  --g-p:#E8674A;--g-o:#A7BA8D;
  --seg:#3F7A89;--seg-t:#2F6B7B;--seg-f:rgba(63,122,137,.14);
  --b1:rgba(63,122,137,.74);--b2:rgba(167,186,141,.88);--b3:rgba(232,103,74,.46);--b4:rgba(31,58,95,.34);
  --som:0 30px 60px -34px rgba(16,28,46,.45),0 2px 8px -2px rgba(16,28,46,.08);
  --som2:0 44px 80px -36px rgba(16,28,46,.6),0 4px 14px -4px rgba(16,28,46,.12);
  --blur:blur(30px) saturate(185%);
  --ease:cubic-bezier(.2,.8,.2,1);--sale:cubic-bezier(.4,0,1,1);
  --r1:28px;--r2:22px;--r3:16px;--r4:12px;
}
html[data-tema=noche]{
  --fondo:#091321;
  --txt:#F3EDE4;--txt2:rgba(243,237,228,.74);--txt3:rgba(243,237,228,.58);
  --vid:rgba(255,255,255,.062);--vid2:rgba(20,34,54,.78);--vid-b:rgba(255,255,255,.10);--vid-luz:rgba(255,255,255,.13);
  --rim1:rgba(255,255,255,.34);--rim2:rgba(255,255,255,.10);
  --sol:rgba(255,255,255,.115);--sol2:rgba(255,255,255,.045);
  --pelo:rgba(255,255,255,.09);--pelo2:rgba(255,255,255,.18);
  --campo:rgba(255,255,255,.07);
  --marca:#F3EDE4;--accion:#7FB5C2;
  --pend:#FF9B7D;--pend-t:#FFB29A;--pend-f:rgba(255,155,125,.15);
  --ok:#A7BA8D;--ok-t:#C3DAA6;--ok-f:rgba(167,186,141,.19);
  --g-p:#FF8F70;--g-o:#5C8F4A;
  --seg:#7FB5C2;--seg-t:#9CCBD6;--seg-f:rgba(127,181,194,.16);
  --b1:rgba(63,122,137,.60);--b2:rgba(96,128,76,.40);--b3:rgba(232,103,74,.26);--b4:rgba(47,86,150,.50);
  --som:0 30px 70px -30px rgba(0,0,0,.8),0 2px 8px -2px rgba(0,0,0,.35);
  --som2:0 44px 90px -30px rgba(0,0,0,.9);
  --blur:blur(30px) saturate(160%);
  color-scheme:dark;
}
*{box-sizing:border-box}
html{height:100%;-webkit-text-size-adjust:100%}
body{margin:0;min-height:100%;font-family:Montserrat,system-ui,-apple-system,"Segoe UI",Arial,sans-serif;font-size:14px;line-height:1.45;color:var(--txt);background:var(--fondo);-webkit-font-smoothing:antialiased;overflow-x:hidden;transition:background .5s var(--ease),color .3s}
button,input,select,textarea{font-family:inherit;color:inherit;font-size:inherit}
button{cursor:pointer}
h1,h2,h3,p{margin:0}
.oculto{display:none!important}
.serif{font-family:Fraunces,Georgia,"Times New Roman",serif;font-optical-sizing:auto}
svg.ic{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}
:focus-visible{outline:2.5px solid var(--accion);outline-offset:2px}
.rueda{overflow-y:auto}
.rueda::-webkit-scrollbar{width:10px;height:10px}
.rueda::-webkit-scrollbar-track{background:transparent}
.rueda::-webkit-scrollbar-thumb{background:var(--pelo2);border-radius:10px;border:3px solid transparent;background-clip:padding-box}
.rueda::-webkit-scrollbar-thumb:hover{background:var(--txt3);border:3px solid transparent;background-clip:padding-box}
@supports not selector(::-webkit-scrollbar){.rueda{scrollbar-width:thin;scrollbar-color:var(--pelo2) transparent}}

/* ── Fondo vivo: manchas de color que se mueven despacio ── */
.fondo{position:fixed;inset:0;z-index:-1;overflow:hidden;background:var(--fondo);transition:background .5s var(--ease)}
.fondo i{position:absolute;border-radius:50%;will-change:transform;animation:deriva 38s ease-in-out infinite alternate}
.fondo .a{width:78vmax;height:78vmax;left:-28vmax;top:-34vmax;background:radial-gradient(closest-side,var(--b1),transparent)}
.fondo .b{width:66vmax;height:66vmax;right:-22vmax;top:6vh;background:radial-gradient(closest-side,var(--b2),transparent);animation-duration:46s;animation-delay:-12s}
.fondo .c{width:60vmax;height:60vmax;left:24vw;bottom:-36vmax;background:radial-gradient(closest-side,var(--b3),transparent);animation-duration:52s;animation-delay:-20s}
.fondo .d{width:52vmax;height:52vmax;left:-14vmax;bottom:-22vmax;background:radial-gradient(closest-side,var(--b4),transparent);animation-duration:60s;animation-delay:-30s}
.fondo b{position:absolute;inset:0;opacity:.07;mix-blend-mode:soft-light;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='220' height='220' filter='url(%23n)'/%3E%3C/svg%3E")}
@keyframes deriva{from{transform:translate3d(0,0,0) scale(1)}to{transform:translate3d(6vw,5vh,0) scale(1.12)}}

/* ── Vidrio ── */
.vidrio{position:relative;background:var(--vid);border:1px solid var(--vid-b);box-shadow:inset 0 1px 0 var(--vid-luz),var(--som);-webkit-backdrop-filter:var(--blur);backdrop-filter:var(--blur)}
.vidrio::before{content:"";position:absolute;inset:-1px;border-radius:inherit;padding:1px;pointer-events:none;z-index:2;
  background:linear-gradient(140deg,var(--rim1),transparent 26%,transparent 72%,var(--rim2));
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0)}
@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){.vidrio{background:var(--vid2)}}

/* ── Piezas comunes ── */
.eti{font-size:10.5px;font-weight:700;letter-spacing:.13em;text-transform:uppercase;color:var(--txt3)}
.btn{border:0;border-radius:999px;padding:12px 22px;font-weight:700;font-size:14px;color:#F4EDE3;background:linear-gradient(135deg,#1F3A5F,#3F7A89);box-shadow:0 14px 28px -14px rgba(16,28,46,.9),inset 0 1px 0 rgba(255,255,255,.22);display:inline-flex;align-items:center;justify-content:center;gap:9px;transition:transform .16s var(--ease),box-shadow .2s,opacity .2s,filter .2s;white-space:nowrap}
.btn:hover{transform:translateY(-1.5px);filter:brightness(1.08)}
.btn:active{transform:translateY(0) scale(.975)}
.btn:disabled{opacity:.55;cursor:default;transform:none;filter:none}
html[data-tema=noche] .btn{background:linear-gradient(135deg,#3F7A89,#7FB5C2);color:#0B1626;box-shadow:0 14px 30px -14px rgba(127,181,194,.7),inset 0 1px 0 rgba(255,255,255,.4)}
.lig{border:1px solid var(--pelo2);background:var(--sol2);color:var(--marca);border-radius:999px;padding:9px 15px;font-weight:700;font-size:12.5px;display:inline-flex;align-items:center;gap:7px;transition:background .15s,transform .16s var(--ease);white-space:nowrap}
.lig:hover{background:var(--sol);transform:translateY(-1px)}
.lig:active{transform:scale(.97)}
.ico{width:40px;height:40px;border-radius:50%;border:1px solid var(--pelo);background:var(--sol2);color:var(--marca);display:inline-grid;place-items:center;transition:background .15s,transform .16s var(--ease);flex:none}
.ico:hover{background:var(--sol);transform:translateY(-1px)}
.ico:active{transform:scale(.94)}
.ico.gira svg{animation:gira .9s linear infinite}
@keyframes gira{to{transform:rotate(360deg)}}
.av{width:42px;height:42px;border-radius:15px;display:grid;place-items:center;font-weight:800;font-size:16px;color:#F4EDE3;flex:none;position:relative;box-shadow:inset 0 1px 0 rgba(255,255,255,.3)}
.av.ch{width:30px;height:30px;border-radius:11px;font-size:12.5px}
.av.gr{width:50px;height:50px;border-radius:18px;font-size:19px}
.estr{letter-spacing:1.5px;font-size:12px;white-space:nowrap;line-height:1}
.estr .l{color:var(--pend)} .estr .v{color:var(--pelo2)}
.pild{border-radius:999px;padding:2px 9px;font-size:11px;font-weight:700;white-space:nowrap;display:inline-flex;align-items:center;gap:5px}
.pild.rep{background:var(--txt);color:var(--fondo)}
.pild svg{width:12px;height:12px}
.est-p{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:700;white-space:nowrap}
.est-p i{width:8px;height:8px;border-radius:50%;flex:none}
.est-p.pend{color:var(--pend-t)} .est-p.pend i{background:var(--pend);box-shadow:0 0 0 3px var(--pend-f)}
.est-p.seg{color:var(--seg-t)} .est-p.seg i{background:var(--seg);box-shadow:0 0 0 3px var(--seg-f)}
.est-p.ok{color:var(--ok-t)} .est-p.ok i{background:var(--ok);box-shadow:0 0 0 3px var(--ok-f)}
@keyframes entra{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes aparece{from{opacity:0}to{opacity:1}}

/* ═════════ Carga ═════════ */
.carga{position:fixed;inset:0;display:grid;place-items:center;z-index:60}
.carga div{text-align:center;animation:aparece .5s both}
.carga img{width:300px;max-width:70vw;display:block;margin:0 auto 26px}
.carga span{display:block;width:170px;height:4px;border-radius:4px;background:var(--pelo);margin:0 auto;overflow:hidden;position:relative}
.carga span::after{content:"";position:absolute;inset:0;width:40%;border-radius:4px;background:linear-gradient(90deg,var(--petroleo),var(--coral-s));animation:corre 1.15s var(--ease) infinite}
.carga p{margin-top:16px;font-size:12.5px;color:var(--txt3);font-weight:500}
@keyframes corre{from{transform:translateX(-110%)}to{transform:translateX(280%)}}
html[data-tema=noche] img[data-logo]{filter:brightness(0) invert(1);opacity:.94}

/* ═════════ Entrada ═════════ */
.entrada{min-height:100vh;min-height:100dvh;display:grid;grid-template-columns:1.08fr .92fr;gap:0}
.escena{position:relative;overflow:hidden;isolation:isolate;margin:14px 0 14px 14px;border-radius:34px;color:#F4EDE3;padding:42px 46px;display:flex;flex-direction:column;justify-content:space-between;gap:28px;
  background:radial-gradient(110% 80% at 0% 0%,#2E6E82 0%,rgba(46,110,130,0) 58%),radial-gradient(80% 70% at 108% 108%,rgba(232,103,74,.70),rgba(232,103,74,0) 62%),radial-gradient(60% 50% at 78% 12%,rgba(167,186,141,.38),rgba(167,186,141,0) 70%),linear-gradient(160deg,#1F3A5F,#0E1A2C);
  box-shadow:0 50px 90px -44px rgba(16,28,46,.85),inset 0 1px 0 rgba(255,255,255,.16)}
.escena::before{content:"";position:absolute;z-index:-1;right:-200px;top:-220px;width:620px;height:620px;border-radius:50%;border:1px solid rgba(244,237,227,.16);box-shadow:0 0 0 80px rgba(244,237,227,.035),0 0 0 170px rgba(244,237,227,.022)}
.escena::after{content:"";position:absolute;inset:0;z-index:-1;opacity:.09;mix-blend-mode:soft-light;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='220' height='220' filter='url(%23n)'/%3E%3C/svg%3E")}
.e-marca{display:flex;align-items:center;gap:12px;font-weight:700;font-size:12px;letter-spacing:.16em;text-transform:uppercase;opacity:.9}
.e-marca svg{width:34px;height:34px}
.escena h1{font-size:clamp(38px,4.6vw,68px);line-height:1.0;font-weight:800;letter-spacing:-.04em}
.escena h1 em{display:block;font-family:Fraunces,Georgia,serif;font-style:italic;font-weight:400;letter-spacing:-.02em;color:#FFC7B3}
.escena .bajada{margin-top:20px;max-width:28em;font-size:15.5px;line-height:1.6;opacity:.86}
.muestras{position:relative;height:178px;max-width:440px}
.muestra{position:absolute;border-radius:22px;padding:16px 18px;background:rgba(244,237,227,.11);border:1px solid rgba(244,237,227,.24);box-shadow:inset 0 1px 0 rgba(255,255,255,.28),0 30px 50px -30px rgba(0,0,0,.6);-webkit-backdrop-filter:blur(18px) saturate(160%);backdrop-filter:blur(18px) saturate(160%);animation:flota 8s ease-in-out infinite alternate}
.muestra.uno{left:0;top:0;width:340px}
.muestra.dos{right:0;bottom:0;width:230px;animation-delay:-4s;display:flex;align-items:center;gap:11px;font-weight:700;font-size:13.5px;background:rgba(167,186,141,.22);border-color:rgba(190,212,160,.5)}
.muestra.dos i{width:30px;height:30px;border-radius:50%;background:#A7BA8D;color:#101C2E;display:grid;place-items:center;flex:none}
.muestra.dos small{display:block;font-weight:500;font-size:11.5px;opacity:.8}
.m-f{display:flex;align-items:center;gap:11px}
.m-f .av{width:36px;height:36px;border-radius:13px;font-size:14px;background:linear-gradient(140deg,#3F7A89,#7FB5C2)}
.m-f b{display:block;font-size:13.5px}
.m-f .est{font-size:11px;letter-spacing:1.5px;color:#FF9B7D}
.m-f .est u{text-decoration:none;color:rgba(244,237,227,.3)}
.m-f .ch{margin-left:auto;font-size:10.5px;font-weight:700;padding:4px 10px;border-radius:999px;background:rgba(255,155,125,.22);color:#FFC7B3;white-space:nowrap}
.muestra p{font-family:Fraunces,Georgia,serif;font-size:15px;line-height:1.45;margin-top:11px;opacity:.94}
@keyframes flota{from{transform:translateY(0)}to{transform:translateY(-10px)}}
.puerta{display:grid;place-items:center;padding:28px}
.puerta-in{width:100%;max-width:430px;border-radius:32px;padding:34px 32px 28px;animation:entra .7s var(--ease) both}
.puerta .logo{width:300px;max-width:86%;height:auto;display:block;margin-bottom:28px}
.puerta h2{font-size:28px;font-weight:800;letter-spacing:-.03em;color:var(--marca)}
.puerta .sub{margin:6px 0 22px;color:var(--txt2);font-size:14px}
.cmp{display:block;margin-bottom:12px}
.cmp>span:first-child{display:block;font-size:11.5px;font-weight:700;color:var(--txt2);margin:0 0 6px 4px}
.cmp-in{position:relative;display:block}
.cmp input{width:100%;border:1.5px solid var(--pelo2);background:var(--campo);border-radius:16px;padding:15px 17px;font-size:16px;font-weight:600;color:var(--txt);transition:border-color .18s,box-shadow .18s}
.cmp input::placeholder{color:var(--txt3);font-weight:500}
.cmp input:focus{outline:none;border-color:var(--accion);box-shadow:0 0 0 5px var(--seg-f)}
.cmp input.clave{letter-spacing:.14em;text-transform:uppercase;font-weight:700;padding-right:52px}
.cmp input.clave::placeholder{letter-spacing:.12em}
.cmp-in button{position:absolute;right:7px;top:50%;transform:translateY(-50%);width:38px;height:38px;border:0;border-radius:11px;background:transparent;color:var(--txt3);display:grid;place-items:center}
.cmp-in button:hover{background:var(--pelo);color:var(--txt)}
.rec{display:flex;gap:9px;align-items:center;font-size:13px;color:var(--txt2);margin:14px 0 18px 2px;cursor:pointer;user-select:none}
.rec input{accent-color:var(--petroleo);width:17px;height:17px}
.puerta .btn{width:100%;padding:16px;font-size:16px}
.puerta .error{margin-top:12px;min-height:20px;font-size:13.5px;font-weight:600;color:var(--pend-t);text-align:center}
.puerta .error.tiembla{animation:tiembla .34s var(--ease)}
@keyframes tiembla{20%{transform:translateX(-9px)}45%{transform:translateX(8px)}70%{transform:translateX(-5px)}100%{transform:none}}
.o-demo{margin-top:6px;padding-top:16px;border-top:1px solid var(--pelo);display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:12.5px;color:var(--txt3)}
.o-demo button{border:0;background:none;padding:6px 0;color:var(--accion);font-weight:700;font-size:13px;text-decoration:underline;text-underline-offset:4px}
.puerta .lema{margin-top:20px;font-family:Fraunces,Georgia,serif;font-style:italic;color:var(--txt3);font-size:14px;text-align:center}

/* ═════════ App ═════════ */
.app{min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;gap:12px;padding:14px;max-width:1720px;margin:0 auto}
.nav{background:var(--vid2);display:flex;align-items:center;justify-content:space-between;gap:14px;border-radius:24px;padding:8px 9px 8px 20px;min-height:58px;animation:entra .5s var(--ease) both;z-index:9}
.nav-i{display:flex;align-items:center;gap:14px;min-width:0}
.nav .logo{height:36px;width:auto;display:block}
.nav-sep{width:1px;height:26px;background:var(--pelo2)}
.nav-area{display:flex;align-items:center;gap:9px;font-size:14.5px;font-weight:700;color:var(--marca);white-space:nowrap}
.nav-area svg{width:30px;height:30px}
.nav-area small{display:block;font-weight:500;font-size:11px;color:var(--txt3);margin-top:-1px}
.chip-demo{border-radius:999px;padding:5px 12px;background:var(--pend-f);color:var(--pend-t);font-size:11.5px;font-weight:700;white-space:nowrap}
.nav-d{display:flex;align-items:center;gap:7px}
.pulso{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:600;color:var(--txt3);padding:0 8px;white-space:nowrap}
.pulso i{width:8px;height:8px;border-radius:50%;background:var(--ok);box-shadow:0 0 0 0 var(--ok-f);animation:late 2.6s ease-out infinite}
.pulso.mal i{background:var(--pend);animation:none}
.pulso.env i{background:var(--seg)}
@keyframes late{0%{box-shadow:0 0 0 0 rgba(167,186,141,.7)}70%,100%{box-shadow:0 0 0 9px rgba(167,186,141,0)}}
.yo{height:40px;border-radius:999px;border:1px solid var(--pelo);background:var(--sol2);padding:0 14px 0 5px;display:inline-flex;align-items:center;gap:9px;font-weight:700;font-size:13px;color:var(--marca);transition:background .15s;max-width:180px}
.yo:hover{background:var(--sol)}
.yo span:last-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

.mesa{display:grid;gap:12px}
.tes{border-radius:var(--r1);padding:18px 20px;animation:entra .6s var(--ease) both}
.t-cab{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
.t-cab h3{font-size:15px;font-weight:700;letter-spacing:-.01em;color:var(--marca)}

/* Héroe: la cifra */
.heroe{border-radius:var(--r1);color:#F4EDE3;padding:18px 20px 20px;position:relative;overflow:hidden;isolation:isolate;flex:none;animation:entra .6s var(--ease) both;
  background:radial-gradient(120% 100% at 0% 0%,#2E6E82 0%,rgba(46,110,130,0) 56%),radial-gradient(95% 95% at 112% 118%,var(--h-brillo,rgba(232,103,74,.66)),transparent 62%),linear-gradient(160deg,#1F3A5F,#0E1A2C);
  box-shadow:0 34px 60px -30px rgba(16,28,46,.85),inset 0 1px 0 rgba(255,255,255,.18)}
.heroe.cero{--h-brillo:rgba(167,186,141,.62)}
html[data-tema=noche] .heroe{box-shadow:0 34px 70px -30px rgba(0,0,0,.9),inset 0 1px 0 rgba(255,255,255,.2),0 0 0 1px rgba(255,255,255,.08)}
.heroe::before{content:"";position:absolute;z-index:-1;right:-150px;bottom:-210px;pointer-events:none;width:440px;height:440px;border-radius:50%;border:1px solid rgba(244,237,227,.17);box-shadow:0 0 0 46px rgba(244,237,227,.04),0 0 0 100px rgba(244,237,227,.026);animation:respira 9s ease-in-out infinite alternate}
.heroe::after{content:"";position:absolute;inset:0;z-index:-1;opacity:.1;mix-blend-mode:soft-light;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='220' height='220' filter='url(%23n)'/%3E%3C/svg%3E")}
@keyframes respira{from{transform:scale(1)}to{transform:scale(1.08)}}
.heroe .luz{position:absolute;inset:0;z-index:-1;pointer-events:none;opacity:0;transition:opacity .45s var(--ease);background:radial-gradient(280px circle at var(--mx,50%) var(--my,40%),rgba(255,255,255,.17),transparent 62%)}
.heroe:hover .luz{opacity:1}
.h-top{display:flex;align-items:center;justify-content:space-between;gap:10px}
.heroe .eti{color:rgba(244,237,227,.74);white-space:nowrap;font-size:10px;letter-spacing:.1em}
.sel-per{position:relative;display:block;min-width:0}
.sel-per select{appearance:none;-webkit-appearance:none;border:1px solid rgba(244,237,227,.3);background:rgba(244,237,227,.13);color:#F4EDE3;border-radius:999px;padding:8px 30px 8px 13px;font-weight:700;font-size:12px;cursor:pointer;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);max-width:100%;text-overflow:ellipsis;transition:background .15s}
.sel-per select:hover{background:rgba(244,237,227,.2)}
.sel-per select option{color:#101C2E;background:#fff}
.sel-per::after{content:"";position:absolute;right:13px;top:50%;width:6px;height:6px;border-right:2px solid #F4EDE3;border-bottom:2px solid #F4EDE3;transform:translateY(-70%) rotate(45deg);pointer-events:none}
.h-num{display:flex;align-items:flex-end;gap:14px;margin:14px 0 4px}
.h-num b{font-size:calc(var(--hn,108px)*var(--hk,1));line-height:.82;font-weight:800;letter-spacing:-.065em;font-variant-numeric:tabular-nums;background:linear-gradient(180deg,#FFE3D8 0%,#FFAE95 48%,#F0785A 100%);-webkit-background-clip:text;background-clip:text;color:transparent;padding-right:6px;filter:drop-shadow(0 10px 26px rgba(232,103,74,.4))}
.heroe.cero .h-num b{background-image:linear-gradient(180deg,#F1F7E6 0%,#C6D9AE 50%,#A7BA8D 100%);filter:drop-shadow(0 10px 26px rgba(167,186,141,.4))}
.h-num b.d3{--hk:.74}.h-num b.d4{--hk:.58}
.h-num p{padding-bottom:5px;font-size:21px;line-height:1.02;font-weight:700;letter-spacing:-.02em}
.h-num p em{display:block;font-family:Fraunces,Georgia,serif;font-style:italic;font-weight:400;font-size:25px;letter-spacing:-.01em;color:#FFD3C3;margin-top:1px}
.heroe.cero .h-num p em{color:#D6E7C0}
.h-sub{font-size:12.5px;opacity:.82;margin:10px 0 14px;min-height:18px}
.riel{height:7px;border-radius:7px;background:rgba(244,237,227,.17);overflow:hidden}
.riel i{display:block;height:100%;width:0;border-radius:7px;background:linear-gradient(90deg,#8FA574,#C6D9AE);transition:width .9s var(--ease)}
.h-av-t{display:flex;justify-content:space-between;font-size:11.5px;font-weight:600;margin-top:7px;opacity:.86}

/* La que más lleva esperando */
.espera{display:flex;align-items:center;gap:14px;text-align:left;width:100%;padding:14px 16px 14px 18px;font:inherit;transition:transform .18s var(--ease),box-shadow .2s;flex:none;animation-delay:.05s}
.espera:hover:not(:disabled){transform:translateY(-2px);box-shadow:inset 0 1px 0 var(--vid-luz),var(--som2)}
.espera:disabled{cursor:default}
.e-num{display:flex;align-items:baseline;gap:5px;color:var(--pend-t);flex:none}
.e-num b{font-size:38px;line-height:1;font-weight:800;letter-spacing:-.05em;font-variant-numeric:tabular-nums}
.e-num small{font-size:12px;font-weight:700}
.espera.cero .e-num{color:var(--ok-t)}
.e-txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;font-size:12.5px;font-weight:600;color:var(--txt2)}
.e-txt span:last-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.e-ir{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:var(--sol2);border:1px solid var(--pelo);color:var(--marca);flex:none;transition:transform .2s var(--ease)}
.espera:hover:not(:disabled) .e-ir{transform:translateX(3px)}
.espera:disabled .e-ir{display:none}

/* Quejas por mes */
.meses{display:flex;flex-direction:column;flex:none;animation-delay:.1s;padding-bottom:12px}
.ley{display:flex;gap:11px;font-size:10.5px;color:var(--txt2);font-weight:600}
.ley span{display:flex;align-items:center;gap:5px}
.ley i{width:9px;height:9px;border-radius:3px;display:inline-block}
.ley .p{background:var(--g-p)} .ley .o{background:var(--g-o)}
.grafica{height:150px;display:flex;align-items:flex-end;gap:2px;margin-top:10px;position:relative}
.col{flex:1;min-width:0;height:100%;border:0;background:transparent;padding:0;display:flex;flex-direction:column;justify-content:flex-end;border-radius:11px;position:relative;transition:background .15s}
.col:hover{background:var(--pelo)}
.col.act{background:var(--sol2);box-shadow:inset 0 0 0 1px var(--pelo)}
.col .pila{display:flex;flex-direction:column-reverse;gap:2px;margin:0 4px}
.col .pila i{display:block;border-radius:2px;transform-origin:bottom;animation:crece .7s var(--ease) both}
.col .pila i:last-child{border-radius:5px 5px 2px 2px}
.col .pila .p{background:var(--g-p)} .col .pila .o{background:var(--g-o)}
@keyframes crece{from{transform:scaleY(0)}to{transform:scaleY(1)}}
.col .n{font-size:10.5px;font-weight:700;color:var(--txt);text-align:center;margin-bottom:3px;opacity:0;transition:opacity .15s}
.col.act .n,.col:hover .n{opacity:1}
.col .m{font-size:9.5px;font-weight:600;color:var(--txt3);text-align:center;padding:6px 0 5px;text-transform:lowercase}
.col.act .m{color:var(--txt);font-weight:700}
.tip{position:absolute;z-index:6;pointer-events:none;background:#101C2E;color:#F4EDE3;border-radius:12px;padding:8px 11px;font-size:11.5px;line-height:1.45;white-space:nowrap;transform:translate(-50%,-100%) translateY(4px);opacity:0;transition:opacity .12s,transform .12s var(--ease);box-shadow:0 14px 30px -12px rgba(0,0,0,.6)}
.tip.ver{opacity:1;transform:translate(-50%,-100%)}
.tip b{display:block;font-size:12px}

/* Por sede */
.sedes{animation-delay:.15s;padding:18px 12px 12px;display:flex;flex-direction:column}
.sedes #sedes{flex:1;min-height:0}
.sedes .t-cab{padding:0 8px 6px}
.sd{display:block;width:100%;border:0;background:transparent;text-align:left;padding:8px 9px 9px;border-radius:13px;transition:background .15s}
.sd:hover{background:var(--pelo)}
.sd .l{display:flex;justify-content:space-between;gap:8px;font-size:12.5px;font-weight:600;color:var(--txt)}
.sd .l span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sd .l b{font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap}
.sd .l b small{font-weight:500;color:var(--txt3);font-size:11px}
.sd .ba{display:flex;gap:2px;margin-top:6px;height:6px}
.sd .ba i{display:block;height:100%;border-radius:6px;transition:width .7s var(--ease);min-width:3px}
.sd .ba .p{background:var(--g-p)} .sd .ba .o{background:var(--g-o)}
.sd[aria-pressed=true]{background:var(--marca)}
.sd[aria-pressed=true] .l{color:var(--fondo)}
.sd[aria-pressed=true] .l b small{color:var(--fondo);opacity:.7}

/* Bandeja */
.bandeja{border-radius:var(--r1);animation:entra .6s var(--ease) .08s both;display:flex;flex-direction:column}
.b-cab{padding:16px 14px 10px;border-bottom:1px solid var(--pelo)}
.b-tit{display:flex;align-items:baseline;justify-content:space-between;padding:0 6px 12px}
.b-tit h2{font-size:21px;font-weight:800;letter-spacing:-.03em;color:var(--marca)}
.b-tit span{font-size:12px;color:var(--txt3);font-weight:600}
.pest{display:flex;padding:3px;border-radius:999px;background:var(--pelo)}
.pest button{flex:1;border:0;background:transparent;color:var(--txt2);padding:8px 6px;border-radius:999px;font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center;gap:6px;transition:background .2s var(--ease),color .2s,box-shadow .2s;white-space:nowrap}
.pest button b{font-size:10.5px;font-weight:800;min-width:20px;padding:1px 6px;border-radius:999px;background:var(--pelo);font-variant-numeric:tabular-nums}
.pest button[aria-pressed=true]{background:var(--sol);color:var(--marca);box-shadow:0 4px 12px -4px rgba(16,28,46,.35),inset 0 1px 0 var(--vid-luz)}
.pest button[data-e=pend][aria-pressed=true] b{background:var(--pend);color:#101C2E}
.pest button[data-e=ok][aria-pressed=true] b{background:var(--ok);color:#101C2E}
.pest button[data-e=todas][aria-pressed=true] b{background:var(--marca);color:var(--fondo)}
.busca{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}
.b-in{position:relative;flex:1 1 150px;display:block;min-width:0}
.b-in svg{position:absolute;left:13px;top:50%;transform:translateY(-50%);color:var(--txt3);width:16px;height:16px}
.b-in input{width:100%;border:1px solid var(--pelo);background:var(--campo);border-radius:999px;padding:10px 14px 10px 37px;font-size:13px;font-weight:500;transition:border-color .18s,box-shadow .18s}
.b-in input::placeholder{color:var(--txt3)}
.b-in input:focus{outline:none;border-color:var(--accion);box-shadow:0 0 0 4px var(--seg-f)}
.sel-sede{position:relative;display:none}
.sel-sede select{appearance:none;-webkit-appearance:none;border:1px solid var(--pelo);background:var(--campo);border-radius:999px;padding:10px 30px 10px 14px;font-size:13px;font-weight:600;max-width:160px}
.sel-sede select option{color:#101C2E;background:#fff}
.sel-sede::after{content:"";position:absolute;right:13px;top:50%;width:6px;height:6px;border-right:2px solid var(--txt2);border-bottom:2px solid var(--txt2);transform:translateY(-70%) rotate(45deg);pointer-events:none}
.estre{display:flex;gap:4px;flex:none}
.estre button{border:1px solid var(--pelo);background:var(--campo);border-radius:999px;height:39px;min-width:42px;padding:0 9px;font-size:12.5px;font-weight:700;color:var(--txt2);display:inline-flex;align-items:center;justify-content:center;gap:2px;transition:background .15s,color .15s,border-color .15s,transform .16s var(--ease)}
.estre button i{font-style:normal;font-size:11px;color:var(--pend)}
.estre button:hover{background:var(--sol)}
.estre button:active{transform:scale(.95)}
.estre button[aria-pressed=true]{background:var(--marca);border-color:var(--marca);color:var(--fondo)}
.estre button[aria-pressed=true] i{color:inherit}
.activos{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.activos:empty{display:none}
.act-chip{border:0;border-radius:999px;background:var(--marca);color:var(--fondo);font-size:11.5px;font-weight:700;padding:5px 8px 5px 12px;display:inline-flex;align-items:center;gap:5px;animation:entra .25s var(--ease) both}
.act-chip svg{width:13px;height:13px;opacity:.8}
.lista{padding:8px;display:flex;flex-direction:column;gap:4px}
.fila{display:grid;grid-template-columns:42px minmax(0,1fr);gap:12px;width:100%;text-align:left;border:1px solid transparent;background:transparent;border-radius:18px;padding:11px 12px 12px 11px;position:relative;transition:background .14s,box-shadow .2s,border-color .2s;flex:none}
.fila.nueva{animation:entra .4s var(--ease) both}
.fila:hover{background:var(--sol2)}
.fila.sel{background:var(--sol);border-color:var(--pelo);box-shadow:0 16px 30px -22px rgba(16,28,46,.7),inset 0 1px 0 var(--vid-luz)}
.fila.sel::before{content:"";position:absolute;left:-1px;top:14px;bottom:14px;width:4px;border-radius:0 4px 4px 0;background:var(--pend)}
.fila.sel.e-seg::before{background:var(--seg)} .fila.sel.e-ok::before{background:var(--ok)}
.fila .av .hecho{position:absolute;right:-5px;bottom:-5px;width:20px;height:20px;border-radius:50%;background:var(--ok);color:#101C2E;display:grid;place-items:center;border:2px solid var(--fondo)}
.fila .av .hecho svg{width:11px;height:11px;stroke-width:3.2}
.fila .l1{display:flex;justify-content:space-between;gap:10px;align-items:baseline}
.fila .l1 b{font-size:14px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fila .l1 time{font-size:11.5px;color:var(--txt3);font-weight:600;white-space:nowrap}
.fila .l2{display:flex;align-items:center;gap:5px 9px;margin-top:4px;font-size:11.5px;color:var(--txt2);font-weight:600;flex-wrap:wrap}
.fila .l3{margin-top:6px;font-size:12.5px;line-height:1.45;color:var(--txt2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.fila .nn{display:inline-flex;align-items:center;gap:4px;color:var(--txt3)}
.fila .nn svg{width:13px;height:13px}
.vacio{padding:46px 22px;text-align:center;color:var(--txt2);font-size:13.5px;animation:aparece .4s both}
.vacio svg{width:56px;height:56px;display:block;margin:0 auto 12px}
.vacio b{display:block;font-size:18px;color:var(--marca);margin-bottom:4px;letter-spacing:-.02em}
.vacio .lig{margin-top:14px}
.b-pie{padding:9px 16px 11px;border-top:1px solid var(--pelo);font-size:11.5px;color:var(--txt3);font-weight:500;display:flex;align-items:center;gap:6px}
kbd{font-family:inherit;font-size:11px;font-weight:700;min-width:20px;height:20px;border-radius:6px;border:1px solid var(--pelo2);background:var(--sol2);display:inline-grid;place-items:center;color:var(--txt2)}

/* Detalle */
.detalle{border-radius:var(--r1);animation:entra .6s var(--ease) .14s both;display:flex;flex-direction:column;overflow:hidden;background:var(--vid2)}
.det-scroll{padding:20px 26px 22px}
.det-in{animation:cambia .34s var(--ease) both;max-width:860px;margin:0 auto}
.det-in.quieta{animation:none}
@keyframes cambia{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.d-top{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.d-id{display:flex;align-items:center;gap:9px;flex-wrap:wrap;font-size:12.5px;color:var(--txt2);font-weight:600}
.folio{font-weight:800;font-size:12px;letter-spacing:.05em;color:var(--fondo);background:var(--marca);border-radius:999px;padding:5px 11px}
.d-nav{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--txt3);font-weight:700}
.d-nav .ico{width:34px;height:34px}
.d-nav .ico:disabled{opacity:.35;cursor:default;transform:none}
.atras{display:none}
.pasos{display:grid;grid-template-columns:repeat(4,1fr);margin:20px 0 2px}
.paso{position:relative;padding:22px 8px 0 0;font-size:11.5px;color:var(--txt3);font-weight:500;min-width:0}
.paso span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.paso::before{content:"";position:absolute;left:0;top:4px;width:13px;height:13px;border-radius:50%;background:var(--fondo);border:2px solid var(--pelo2);z-index:1;transition:background .3s,border-color .3s,box-shadow .3s}
.paso::after{content:"";position:absolute;left:13px;right:0;top:10px;height:2px;background:var(--pelo2);transition:background .3s}
.paso:last-child::after{display:none}
.paso b{display:block;font-size:12.5px;font-weight:700;color:var(--txt2)}
.paso.h::before{background:var(--seg);border-color:var(--seg)}
.paso.h::after{background:var(--seg)}
.paso.h b{color:var(--txt)}
.paso.fin.h::before{background:var(--ok);border-color:var(--ok);box-shadow:0 0 0 4px var(--ok-f)}
.paso.ahora::before{border-color:var(--pend);box-shadow:0 0 0 4px var(--pend-f)}
.voz{margin-top:22px;display:flex;align-items:center;gap:14px}
.voz h2{font-size:20px;font-weight:800;letter-spacing:-.025em;color:var(--marca);line-height:1.15}
.voz .meta{display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap;font-size:12.5px;color:var(--txt2);margin-top:4px;font-weight:600}
.voz .meta .hace{color:var(--pend-t);font-weight:700}
.cita{position:relative;margin:16px 0 0;padding-left:22px;font-family:Fraunces,Georgia,serif;font-size:clamp(18px,1.5vw,21px);line-height:1.52;font-weight:400;color:var(--txt);white-space:pre-wrap;overflow-wrap:anywhere}
.cita::before{content:"";position:absolute;left:0;top:6px;bottom:6px;width:3px;border-radius:3px;background:linear-gradient(180deg,var(--pend),transparent)}
.cita.media{font-size:17.5px;line-height:1.56}
.cita.larga{font-size:16px;line-height:1.62}
.cita.corta{display:-webkit-box;-webkit-line-clamp:9;-webkit-box-orient:vertical;overflow:hidden}
.ver-mas{border:0;background:none;padding:4px 0;margin:6px 0 0 22px;color:var(--seg-t);font-weight:700;font-size:12.5px;text-decoration:underline;text-underline-offset:4px}
.cita.sin{font-family:inherit;font-style:italic;font-size:14.5px;color:var(--txt3)}
.cita.sin::before{background:var(--pelo2)}
.repite{margin-top:14px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;border-radius:var(--r3);padding:9px 10px 9px 14px;background:var(--pelo);font-size:12.5px;font-weight:600}
.resp{margin:18px 0 0 22px;border-radius:6px 20px 20px 20px;background:var(--seg-f);border:1px solid var(--seg-f);padding:13px 16px}
.resp .q{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:700;color:var(--seg-t);margin-bottom:5px;flex-wrap:wrap}
.resp .q svg{width:16px;height:16px}
.resp .q small{font-weight:600;color:var(--txt3)}
.resp p{font-size:13.5px;line-height:1.6;color:var(--txt2);white-space:pre-wrap;overflow-wrap:anywhere}
.resp p.corta{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.resp button{border:0;background:none;padding:0;margin-top:6px;color:var(--seg-t);font-weight:700;font-size:12px}
.sec{margin-top:24px;border-top:1px solid var(--pelo);padding-top:18px}
.sec .t-cab{align-items:center}
.estado-g{font-size:12px;font-weight:600;color:var(--txt3);display:flex;align-items:center;gap:7px}
.estado-g i{width:8px;height:8px;border-radius:50%;background:var(--ok);display:inline-block;flex:none}
.estado-g.env i{background:var(--seg);animation:parpadea 1s ease-in-out infinite}
.estado-g.err{color:var(--pend-t)} .estado-g.err i{background:var(--pend)}
.estado-g button{border:0;background:var(--pend-t);color:#fff;border-radius:999px;padding:4px 11px;font-weight:700;font-size:11.5px}
html[data-tema=noche] .estado-g button{color:#101C2E}
@keyframes parpadea{50%{opacity:.3}}
.campos{display:grid;grid-template-columns:1fr 1fr 170px;gap:12px;margin-top:14px}
.campos label{display:flex;flex-direction:column;gap:6px;font-size:11.5px;font-weight:700;color:var(--txt2);min-width:0}
.c-in{position:relative;display:block}
.campos input{width:100%;border:1px solid var(--pelo2);background:var(--campo);border-radius:14px;padding:11px 13px;font-size:14px;font-weight:600;transition:border-color .18s,box-shadow .18s}
.campos input::placeholder{color:var(--txt3);font-weight:500}
.campos input:focus{outline:none;border-color:var(--accion);box-shadow:0 0 0 4px var(--seg-f)}
.c-in input{padding-right:54px}
.c-in button{position:absolute;right:6px;top:50%;transform:translateY(-50%);border:0;border-radius:9px;background:var(--seg-f);color:var(--seg-t);font-weight:800;font-size:11.5px;padding:6px 10px}
.c-in button:hover{filter:brightness(.95)}
/* Bitácora */
.hilo{margin-top:14px;display:flex;flex-direction:column;gap:12px}
.hilo-vacio{font-size:13px;color:var(--txt3);padding:2px 0}
.nota{display:grid;grid-template-columns:30px minmax(0,1fr);gap:11px;animation:entra .3s var(--ease) both}
.nota .cab{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;font-size:12.5px;font-weight:700;color:var(--txt)}
.nota .cab small{font-weight:600;color:var(--txt3);font-size:11.5px}
.nota p{margin-top:3px;font-size:14px;line-height:1.55;color:var(--txt);white-space:pre-wrap;overflow-wrap:anywhere;background:var(--sol2);border:1px solid var(--pelo);border-radius:4px 16px 16px 16px;padding:10px 13px}
.evento{display:flex;align-items:center;gap:9px;font-size:12px;font-weight:600;color:var(--txt2);padding-left:5px}
.evento i{width:20px;height:20px;border-radius:50%;display:grid;place-items:center;flex:none;background:var(--ok-f);color:var(--ok-t)}
.evento.re i{background:var(--pend-f);color:var(--pend-t)}
.evento i svg{width:12px;height:12px;stroke-width:3}
.evento small{color:var(--txt3);font-weight:600}
.redacta{margin-top:14px;display:grid;grid-template-columns:30px minmax(0,1fr);gap:11px;align-items:start}
.redacta .caja{border:1px solid var(--pelo2);background:var(--campo);border-radius:4px 18px 18px 18px;transition:border-color .18s,box-shadow .18s;overflow:hidden}
.redacta .caja:focus-within{border-color:var(--accion);box-shadow:0 0 0 4px var(--seg-f)}
.redacta textarea{display:block;width:100%;border:0;background:transparent;resize:none;padding:12px 14px 4px;font-size:14px;line-height:1.5;min-height:56px;max-height:240px;font-weight:500}
.redacta textarea:focus{outline:none}
.redacta textarea::placeholder{color:var(--txt3)}
.redacta .pie{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 7px 7px 14px;font-size:11.5px;color:var(--txt3);font-weight:500}
.redacta .pie .err{color:var(--pend-t);font-weight:700}
.redacta .btn{padding:8px 15px;font-size:12.5px}
/* Barra de acción */
.det-accion{padding:12px 16px;border-top:1px solid var(--pelo);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;background:var(--sol2);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);padding-bottom:max(12px,env(safe-area-inset-bottom))}
.det-accion:empty{display:none}
.det-accion .ayuda{font-size:12.5px;color:var(--txt2);font-weight:600}
.det-accion .btn{padding:13px 22px;font-size:14.5px}
.hecho-b{display:flex;align-items:center;gap:11px;font-weight:800;font-size:14.5px;color:var(--txt)}
.hecho-b small{display:block;font-weight:600;font-size:12px;color:var(--txt2)}
.hecho-b .pal{width:36px;height:36px;border-radius:50%;background:var(--ok);color:#101C2E;display:grid;place-items:center;flex:none;animation:pop .45s cubic-bezier(.175,.885,.32,1.275) both}
.hecho-b .pal svg{stroke-width:3}
@keyframes pop{from{transform:scale(.4);opacity:0}to{transform:scale(1);opacity:1}}
.acc-d{display:flex;align-items:center;gap:8px;flex-wrap:wrap}

/* Avisos y diálogo */
.toast{position:fixed;left:50%;bottom:90px;transform:translate(-50%,26px);opacity:0;z-index:80;border-radius:999px;padding:9px 9px 9px 18px;font-weight:600;font-size:13px;color:#F4EDE3;background:rgba(16,28,46,.92);box-shadow:0 24px 44px -18px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.14);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);display:flex;align-items:center;gap:12px;transition:opacity .25s var(--ease),transform .32s var(--ease);pointer-events:none;max-width:92vw}
.toast.ver{opacity:1;transform:translate(-50%,0);pointer-events:auto}
.toast span{padding:4px 8px 4px 0}
.toast button{border:0;border-radius:999px;background:#F4EDE3;color:#101C2E;font-weight:800;font-size:12px;padding:7px 13px}
.chispa{position:fixed;z-index:90;width:9px;height:9px;border-radius:3px;pointer-events:none}
dialog{border:0;padding:0;background:transparent;color:var(--txt);max-width:92vw}
dialog::backdrop{background:rgba(9,19,33,.45);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}
.dlg{width:380px;max-width:100%;border-radius:28px;padding:26px 24px 20px;background:var(--vid2)}
dialog[open] .dlg{animation:entra .32s var(--ease) both}
.dlg h3{font-size:20px;font-weight:800;letter-spacing:-.02em;color:var(--marca)}
.dlg p{margin:6px 0 16px;font-size:13px;color:var(--txt2)}
.dlg .fin{display:flex;justify-content:flex-end;gap:8px;margin-top:6px}

/* ═════════ Cabina (escritorio) ═════════ */
@media (min-width:1180px){
  .app{height:100vh;height:100dvh}
  .mesa{flex:1;min-height:0;grid-template-columns:340px minmax(340px,400px) minmax(0,1fr)}
  .resumen{display:flex;flex-direction:column;gap:12px;min-height:0;overflow-y:auto;scrollbar-width:none;margin:-4px;padding:4px 4px 10px;border-radius:32px}
  .resumen::-webkit-scrollbar{display:none}
  .heroe,.espera,.meses{flex:none}
  .sedes{flex:1 1 0;min-height:200px}
  .sedes #sedes{overflow-y:auto}
  .bandeja,.detalle{min-height:0;overflow:hidden}
  .lista{flex:1;min-height:0;overflow-y:auto}
  .det-scroll{flex:1;min-height:0;overflow-y:auto}
}
@media (min-width:1520px){
  .mesa{grid-template-columns:360px 430px minmax(0,1fr)}
  .heroe{--hn:120px}
  .det-scroll{padding:26px 34px 26px}
}
/* ═════════ Mediano ═════════ */
@media (max-width:1179px){
  .mesa{grid-template-columns:minmax(300px,372px) minmax(0,1fr);align-items:start}
  .resumen{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:12px}
  .heroe{grid-row:span 2}
  .sedes,.b-pie{display:none}
  .sel-sede{display:block;flex:1 1 120px}
  .sel-sede select{width:100%;max-width:none}
  .b-in{flex:1 1 100%}
  .detalle{position:sticky;top:12px;max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px)}
  .det-scroll{flex:1;min-height:0;overflow-y:auto}
  .nav-area small,.pulso span{display:none}
}
/* ═════════ Celular ═════════ */
@media (max-width:899px){
  .entrada{grid-template-columns:1fr}
  .escena{margin:10px 10px 0;padding:24px 22px 26px;border-radius:28px;gap:18px}
  .escena h1{font-size:38px}.escena .bajada{font-size:14px;margin-top:12px}
  .muestras{display:none}
  .puerta{padding:14px 10px 30px;place-items:start center}
  .puerta-in{padding:26px 20px 22px;border-radius:28px}
  .puerta .logo{width:240px;margin-bottom:22px}
  .app{padding:8px 8px 40px;gap:10px}
  .nav{padding:6px 6px 6px 14px;border-radius:22px;min-height:52px}
  .nav .logo{height:28px}
  .nav-sep,.nav-area,.yo span:last-child,.chip-demo{display:none}
  .yo{padding:0 4px}
  .nav-d{gap:5px}
  .ico{width:38px;height:38px}
  .pulso{padding:0 2px}
  .mesa{display:flex;flex-direction:column;align-items:stretch;gap:10px}
  .resumen{display:contents}
  .heroe{order:1}.espera{order:2}.bandeja{order:3}.meses{order:4}
  .heroe{--hn:96px}
  .detalle{position:fixed;inset:0;z-index:40;max-height:none;border-radius:0;border:0;background:var(--fondo);transform:translateX(104%);transition:transform .36s var(--ease);-webkit-backdrop-filter:none;backdrop-filter:none;animation:none;box-shadow:none}
  .detalle::before{display:none}
  .detalle.abierto{transform:none}
  .det-scroll{padding:12px 16px 26px}
  .det-in{animation:none}
  .atras{display:inline-flex}
  .campos{grid-template-columns:1fr}
  .resp{margin-left:0}
  .pasos{grid-template-columns:repeat(2,1fr);row-gap:14px}
  .paso:nth-child(2)::after{display:none}
  .det-accion .btn{flex:1}
  .det-accion .ayuda{display:none}
  body.fijo{overflow:hidden}
}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}
#entrada h2{text-wrap:balance}
</style></head>
<body>
<div class="fondo" aria-hidden="true"><i class="a"></i><i class="b"></i><i class="c"></i><i class="d"></i><b></b></div>

<div id="carga" class="carga oculto" role="status"><div><img data-logo alt="Equilibrio Total"><span></span><p>Abriendo el libro de reseñas…</p></div></div>

<!-- ───────── Entrada ───────── -->
<section id="entrada" class="entrada oculto">
  <div class="escena">
    <div class="e-marca">
      <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" fill="none" stroke="#F4EDE3" stroke-width="2"/><circle cx="24" cy="24" r="15.5" fill="none" stroke="#A7BA8D" stroke-width="2.5"/><path d="M16.5 24.5l5 5 10.5-11" fill="none" stroke="#F4EDE3" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
      Área de Calidad
    </div>
    <div>
      <h1>Escuchamos para <em>cuidarte mejor.</em></h1>
      <p class="bajada">Cada reseña de 1 a 3 estrellas en Google llega aquí con su respuesta. El equipo le da seguimiento, deja sus notas y la cierra.</p>
    </div>
    <div class="muestras" aria-hidden="true">
      <div class="muestra uno">
        <div class="m-f"><span class="av">M</span><div><b>María G.</b><span class="est">★★<u>★★★</u></span></div><span class="ch">Por atender</span></div>
        <p>“Esperé más de lo que me dijeron y nadie me explicó por qué.”</p>
      </div>
      <div class="muestra dos"><i><svg class="ic" viewBox="0 0 24 24" style="stroke-width:3;width:15px;height:15px"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></i><span>Atendida por Calidad<small>con nota y fecha de cierre</small></span></div>
    </div>
  </div>
  <div class="puerta">
    <div class="puerta-in vidrio">
      <img class="logo" data-logo alt="Equilibrio Total">
      <h2>Portal de Reseñas de Google</h2>
      <p class="sub">Entra con tu nombre y la clave del área.</p>
      <form id="fEntrar" novalidate>
        <label class="cmp"><span>Tu nombre</span><input id="nombre" type="text" autocomplete="name" maxlength="40" placeholder="Así se firman tus notas"></label>
        <label class="cmp"><span>Clave del área</span><span class="cmp-in"><input id="clave" class="clave" type="password" autocomplete="current-password" placeholder="CAL-XXXXXX" spellcheck="false" autocapitalize="characters"><button type="button" id="bOjo" aria-label="Mostrar u ocultar la clave"><svg class="ic" viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg></button></span></label>
        <label class="rec"><input id="recordar" type="checkbox" checked> Recordar la clave en este dispositivo</label>
        <button class="btn" type="submit" id="bEntrar">Entrar</button>
        <div id="eEntrar" class="error" role="alert"></div>
      </form>
      <div class="o-demo"><span>¿Solo quieres conocerlo?</span><button type="button" id="bDemo">Ver una demostración</button></div>
      <div class="lema">Todos merecen vivir sin dolor.</div>
    </div>
  </div>
</section>

<!-- ───────── App ───────── -->
<div id="app" class="app oculto">
  <header class="nav vidrio">
    <div class="nav-i">
      <img class="logo" data-logo alt="Equilibrio Total">
      <span class="nav-sep"></span>
      <span class="nav-area"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="23" fill="#1F3A5F"/><circle cx="24" cy="24" r="17.5" fill="none" stroke="#A7BA8D" stroke-width="2.5"/><path d="M15.5 24.5l5.5 5.5 11.5-12" fill="none" stroke="#F4EDE3" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span><b>Reseñas de Google</b><small>Escuchamos para cuidarte mejor</small></span></span>
      <span class="chip-demo oculto" id="chipDemo">Demostración · nada se guarda</span>
    </div>
    <div class="nav-d">
      <span class="pulso" id="pulso"><i></i><span id="pulsoT">Al día</span></span>
      <button type="button" class="ico" id="bRecargar" title="Traer lo más reciente del libro" aria-label="Actualizar"><svg class="ic" viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 6.3"/><path d="M20 4v7h-7"/></svg></button>
      <button type="button" class="ico" id="bTema" title="Cambiar entre día y noche" aria-label="Cambiar entre modo día y modo noche"></button>
      <button type="button" class="yo" id="bYo" title="Cambiar tu nombre"><span class="av ch" id="yoAv"></span><span id="yoNom"></span></button>
      <button type="button" class="ico" id="bSalir" title="Salir y olvidar la clave en este dispositivo" aria-label="Salir"><svg class="ic" viewBox="0 0 24 24"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 16l-4-4 4-4"/><path d="M6 12h10"/></svg></button>
    </div>
  </header>

  <main class="mesa">
    <aside class="resumen" aria-label="Resumen del periodo">
      <section class="heroe" id="heroe">
        <i class="luz" aria-hidden="true"></i>
        <div class="h-top">
          <span class="eti">Periodo</span>
          <label class="sel-per"><select id="fMes" aria-label="Periodo"></select></label>
        </div>
        <div class="h-num"><b id="hNum" data-v="0">0</b><p><span id="hTit">quejas</span><em>por atender</em></p></div>
        <p class="h-sub" id="hSub"></p>
        <div class="riel" role="progressbar" aria-label="Avance del periodo" aria-valuemin="0" aria-valuemax="100" id="hRiel"><i id="hBar"></i></div>
        <div class="h-av-t"><span id="hAv1"></span><span id="hAv2"></span></div>
      </section>

      <button type="button" class="tes espera vidrio" id="tAnt">
        <span class="e-num"><b id="aNum" data-v="0">0</b><small id="aUni">días</small></span>
        <span class="e-txt"><span class="eti">La que más lleva esperando</span><span id="aPie"></span></span>
        <span class="e-ir"><svg class="ic" viewBox="0 0 24 24"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg></span>
      </button>

      <section class="tes meses vidrio" aria-label="Quejas por mes">
        <div class="t-cab"><h3>Por mes</h3><div class="ley"><span><i class="p"></i>Por atender</span><span><i class="o"></i>Atendidas</span></div></div>
        <div class="grafica" id="grafica"></div>
        <div class="tip" id="tip" role="tooltip"></div>
      </section>

      <section class="tes sedes vidrio" aria-label="Quejas por sede">
        <div class="t-cab"><h3>Por sede</h3><span class="eti" id="sTot"></span></div>
        <div id="sedes" class="rueda"></div>
      </section>

    </aside>

    <section class="bandeja vidrio" aria-label="Quejas">
      <div class="b-cab">
        <div class="b-tit"><h2>Quejas</h2><span id="bCuenta"></span></div>
        <div class="pest" role="group" aria-label="Estado">
          <button type="button" data-e="pend" aria-pressed="true">Por atender <b id="cPend">0</b></button>
          <button type="button" data-e="ok" aria-pressed="false">Atendidas <b id="cOk">0</b></button>
          <button type="button" data-e="todas" aria-pressed="false">Todas <b id="cTod">0</b></button>
        </div>
        <div class="busca">
          <label class="b-in"><svg class="ic" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="fTxt" type="search" placeholder="Buscar nombre o folio" aria-label="Buscar"></label>
          <label class="sel-sede"><select id="fSede" aria-label="Sede"></select></label>
          <div class="estre" id="califs" role="group" aria-label="Calificación"></div>
        </div>
        <div class="activos" id="activos"></div>
      </div>
      <div class="lista rueda" id="lista"></div>
      <div class="b-pie"><kbd>↑</kbd><kbd>↓</kbd> para moverte entre quejas</div>
    </section>

    <section class="detalle vidrio" id="detalle" aria-label="Detalle de la queja">
      <div class="det-scroll rueda" id="detScroll"></div>
      <div class="det-accion" id="detAccion"></div>
    </section>
  </main>
</div>

<dialog id="dNombre" aria-labelledby="dNomT">
  <form class="dlg vidrio" method="dialog" id="fNombre">
    <h3 id="dNomT">¿Cómo te llamas?</h3>
    <p>Con este nombre se firman tus notas y lo que marques. Lo ve todo el equipo.</p>
    <label class="cmp"><input id="nomNuevo" type="text" maxlength="40" autocomplete="name" placeholder="Tu nombre"></label>
    <div class="fin"><button type="button" class="lig" id="nomCancelar">Cancelar</button><button type="submit" class="btn" style="padding:10px 20px">Guardar</button></div>
  </form>
</dialog>
<div id="toast" class="toast" role="status" aria-live="polite"><span id="toastT"></span><button type="button" id="toastB" class="oculto">Deshacer</button></div>

<script>
"use strict";
var API="", LOGO="data:image/png;base64,__LOGO__";
var D={meses:[],quejas:[]}, CLAVE="", NOMBRE="", DEMO=false, VERSION=0, HAY_OTROS=false;
var F={mes:"",sede:"",est:0,estado:"pend",txt:""}, SEL=-1, PEGADA=-1, NUEVAS=true, BORR={}, TECLA=0, NOTA_ENV=false, YA=false, ULT_DET="";
var MESL=["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
var MESC=["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
var CAMPOS=["fila","folio","fecha","orden","sede","estrellas","usuario","resena","respuesta","fechaResp","conteo","atendida","responsable","paciente","notas","cierre"];
var ETQ={pend:"Por atender",seg:"En seguimiento",ok:"Atendida"};
var GRAD=["linear-gradient(140deg,#1F3A5F,#3F7A89)","linear-gradient(140deg,#3F7A89,#7FB5C2)","linear-gradient(140deg,#6F8C4F,#A7BA8D)","linear-gradient(140deg,#4E5D73,#8A98AB)","linear-gradient(140deg,#A88B62,#D4BE98)"];
var IC={
  check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>', x:'<path d="M6 6l12 12M18 6L6 18"/>',
  arr:'<path d="M6 15l6-6 6 6"/>', aba:'<path d="M6 9l6 6 6-6"/>', atras:'<path d="M15 6l-6 6 6 6"/>',
  sig:'<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>', re:'<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 5v5h5"/>',
  nota:'<path d="M4 5h16v11H9l-5 4z"/>',
  sol:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  luna:'<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>'
};
var SELLO='<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="23" fill="#1F3A5F"/><circle cx="24" cy="24" r="17.5" fill="none" stroke="#A7BA8D" stroke-width="2.5"/><path d="M15.5 24.5l5.5 5.5 11.5-12" fill="none" stroke="#F4EDE3" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/* ── Utilidades ── */
function $(id){return document.getElementById(id)}
function el(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e}
function btn(cls,txt){var b=el("button",cls,txt);b.type="button";return b}
function ic(n){var s=el("span");s.innerHTML='<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">'+IC[n]+'</svg>';return s.firstChild}
function sello(){var s=el("span");s.innerHTML=SELLO;return s.firstChild}
function mem(k,v){try{if(v===undefined)return localStorage.getItem(k)||"";if(v===null||v==="")localStorage.removeItem(k);else localStorage.setItem(k,v)}catch(e){}return ""}
function esMovil(){return window.matchMedia("(max-width: 899px)").matches}
function quieto(){return window.matchMedia("(prefers-reduced-motion: reduce)").matches}
function plural(n,uno,varios){return n+" "+(n===1?uno:varios)}
function dos(n){return (n<10?"0":"")+n}
function kq(q){return q.hoja+"|"+(q.id||q.folio)}
function inicial(s){s=(s||"").trim();return s?s.charAt(0).toUpperCase():"·"}
function tono(s){var h=0;s=s||"·";for(var i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))>>>0;return GRAD[h%GRAD.length]}
function avatar(nombre,cls){var a=el("span","av"+(cls?" "+cls:""),inicial(nombre));a.style.background=tono(nombre);a.setAttribute("aria-hidden","true");return a}
function estrellas(n){var s=el("span","estr");s.setAttribute("role","img");s.setAttribute("aria-label",n+" de 5 estrellas");for(var k=1;k<=5;k++)s.appendChild(el("span",k<=n?"l":"v","★"));return s}
function dias(ms){return ms?Math.max(0,Math.floor((Date.now()-ms)/864e5)):0}
function fechaLarga(ms,txt){if(!ms)return (txt||"").slice(0,10);var d=new Date(ms);return d.getDate()+" "+MESC[d.getMonth()]+" "+d.getFullYear()}
function fechaCorta(ms,txt){if(!ms)return (txt||"").slice(0,10);var d=new Date(ms),a=new Date().getFullYear();return d.getDate()+" "+MESC[d.getMonth()]+(d.getFullYear()===a?"":" "+String(d.getFullYear()).slice(2))}
function fechaIso(s){return s?s.split("-").reverse().join("/"):""}
function fechaSello(f,conHora){var m=(f||"").match(/^(\\d{2})\\/(\\d{2})\\/(\\d{4})(?: (\\d{2}:\\d{2}))?/);if(!m)return f||"";var a=new Date().getFullYear();return Number(m[1])+" "+MESC[Number(m[2])-1]+(Number(m[3])===a?"":" "+m[3])+(conHora&&m[4]?" · "+m[4]:"")}
function ahoraSello(){var d=new Date();return dos(d.getDate())+"/"+dos(d.getMonth()+1)+"/"+d.getFullYear()+" "+dos(d.getHours())+":"+dos(d.getMinutes())}
function parseNotas(t){
  var out=[],re=/^\\[(\\d{2}\\/\\d{2}\\/\\d{4} \\d{2}:\\d{2}) · ([^\\]]{1,60})\\] ?(.*)$/;
  String(t||"").split(/\\r?\\n/).forEach(function(ln){var m=ln.match(re);
    if(m)out.push({f:m[1],a:m[2],t:m[3]});
    else if(out.length)out[out.length-1].t+="\\n"+ln;
    else if(ln.trim())out.push({f:"",a:"",t:ln})});
  out.forEach(function(n){n.t=n.t.replace(/\\s+$/,"");n.sis=n.t.indexOf("✓ ")===0?"ok":(n.t.indexOf("↩ ")===0?"re":"")});
  return out.filter(function(n){return n.t})}
function nNotas(q){return parseNotas(q.notas).filter(function(n){return !n.sis}).length}
function conSeguimiento(q){return !!(q.responsable||q.paciente||nNotas(q))}
function estadoDe(q){return q.atendida?"ok":(conSeguimiento(q)?"seg":"pend")}

/* ── Tema ── */
function ponTema(t){document.documentElement.setAttribute("data-tema",t);var b=$("bTema");b.innerHTML="";b.appendChild(ic(t==="noche"?"sol":"luna"));
  var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",t==="noche"?"#091321":"#F4EDE3")}

/* ── Hablar con el libro ── */
function api(accion,datos){
  if(DEMO)return demoApi(accion,datos);
  return new Promise(function(si,no){
    function recibe(r){if(r&&r.ok){si(r);return}var m=(r&&r.error)||"El libro no respondió.";if(m.indexOf("CLAVE:")===0&&!$("app").classList.contains("oculto"))claveVencida();no(new Error(m))}
    if(!API&&window.google&&google.script&&google.script.run){
      google.script.run.withSuccessHandler(recibe).withFailureHandler(function(e){no(new Error(String((e&&e.message)||e)))}).api(accion,datos||null,CLAVE);return}
    fetch(API,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({accion:accion,datos:datos||null,clave:CLAVE}),redirect:"follow"})
      .then(function(r){if(!r.ok)throw new Error("x");return r.json()}).then(recibe)
      .catch(function(){no(new Error("Sin conexión con el libro. Revisa tu internet e intenta de nuevo."))});
  });
}
function tomaVersion(v){v=Number(v)||0;if(!v)return;if(v!==VERSION+1)HAY_OTROS=true;VERSION=Math.max(VERSION,v)}
function pulso(estado,txt){var p=$("pulso");p.className="pulso"+(estado?" "+estado:"");$("pulsoT").textContent=txt}
var VENCIDA=false;
function claveVencida(){if(DEMO)return;VENCIDA=true;mem("calidadClave",null);pulso("mal","La clave cambió");aviso("La clave del área cambió. Entra de nuevo con la nueva.",salir,"Entrar de nuevo",true)}
function pulsoNormal(){
  if(VENCIDA){pulso("mal","La clave cambió");return}
  if(D.quejas.some(function(q){return q._sucio||q._enviando})||NOTA_ENV)pulso("env","Guardando…");
  else if(D.quejas.some(function(q){return q._error}))pulso("mal","Hay cambios sin guardar");
  else pulso("",DEMO?"Demostración":"Al día")}

/* ── Entrar y salir ── */
function ver(id){["carga","entrada","app"].forEach(function(x){$(x).classList.toggle("oculto",x!==id)})}
function errorEntrada(m){var e=$("eEntrar");e.textContent=m;e.classList.remove("tiembla");if(m){void e.offsetWidth;e.classList.add("tiembla")}}
function entrar(c,nombre,rec,silencioso){
  var b=$("bEntrar");b.disabled=true;b.textContent="Entrando…";errorEntrada("");CLAVE=c;
  api("entrar").then(function(d){
    NOMBRE=nombre;mem("calidadNombre",nombre);mem("calidadClave",rec?c:null);
    b.disabled=false;b.textContent="Entrar";empezar(d);
  }).catch(function(e){
    CLAVE="";b.disabled=false;b.textContent="Entrar";var m=String(e.message||e);
    if(m.indexOf("CLAVE:")>=0){mem("calidadClave",null);m=silencioso?"La clave guardada ya no sirve. Escribe la nueva.":"La clave no es correcta. Revísala e intenta de nuevo."}
    else if(silencioso)$("clave").value=c;
    ver("entrada");errorEntrada(m);$("nombre").value=nombre||mem("calidadNombre");($("nombre").value?$("clave"):$("nombre")).focus();
  });
}
function empezar(d){
  $("chipDemo").classList.toggle("oculto",!DEMO);
  pintarYo();ver("app");cargar(d);pulsoNormal();
  if(!esMovil()){var l=lista();if(l.length)seleccionar(l[0]._i,true)}
}
function salir(){
  if(!DEMO)mem("calidadClave",null);
  CLAVE="";DEMO=false;DEMO_D=null;VENCIDA=false;$("toast").classList.remove("ver");$("nombre").value=mem("calidadNombre");D={meses:[],quejas:[]};SEL=-1;PEGADA=-1;YA=false;BORR={};ULT_DET="";F={mes:"",sede:"",est:0,estado:"pend",txt:""};
  $("fTxt").value="";marcaSeg();cerrarDetalle();$("clave").value="";$("clave").type="password";errorEntrada("");ver("entrada");$("clave").focus();
  try{if(/[?&]demo\\b/.test(location.search))history.replaceState(null,"",location.pathname)}catch(e){}
}
function pintarYo(){var a=$("yoAv");a.textContent=inicial(NOMBRE);a.style.background=tono(NOMBRE);$("yoNom").textContent=NOMBRE.split(" ")[0]||"Tú"}

/* ── Datos ── */
function periodos(){var m=$("fMes");m.innerHTML="";m.appendChild(new Option("Todos los periodos",""));D.meses.forEach(function(x){m.appendChild(new Option(x,x))});
  if(F.mes&&D.meses.indexOf(F.mes)<0)F.mes="";m.value=F.mes}
function cargar(d){
  d.quejas.forEach(function(q,i){q._i=i});D=d;VERSION=Number(d.version)||0;HAY_OTROS=false;
  if(!YA){F.mes=D.meses[0]||"";YA=true}
  periodos();$("pulso").title="Datos al "+d.actualizado+". Los cambios del equipo llegan solos.";NUEVAS=true;pintar();
}
function huella(q){return [q.atendida,q.responsable,q.paciente,q.notas,q.cierre,q.respuesta,q.resena,q.sede,q.estrellas].join("\\u0001")}
function fusionar(d){
  var mapa={},sel=D.quejas[SEL],cambioSel=false;
  D.quejas.forEach(function(q){mapa[kq(q)]=q;q._visto=false});
  d.quejas.forEach(function(n){var q=mapa[kq(n)];
    if(!q){n._i=D.quejas.length;n._visto=true;D.quejas.push(n);return}
    q._visto=true;
    if(pendiente(q)){q.fila=n.fila;return}
    var antes=huella(q);CAMPOS.forEach(function(c){q[c]=n[c]});if(q===sel&&huella(q)!==antes)cambioSel=true});
  D.quejas.forEach(function(q){q._baja=!q._visto});
  D.meses=d.meses;D.actualizado=d.actualizado;VERSION=Number(d.version)||VERSION;HAY_OTROS=false;
  periodos();$("pulso").title="Datos al "+d.actualizado+". Los cambios del equipo llegan solos.";
  return cambioSel;
}
function enPeriodo(){return D.quejas.filter(function(q){return !q._baja&&(!F.mes||q.hoja===F.mes)})}
function pasa(q){
  if(F.sede&&q.sede!==F.sede)return false;
  if(F.est&&q.estrellas!==F.est)return false;
  if(F.txt){var t=F.txt.toLowerCase();if((q.usuario+" "+q.folio+" "+q.resena+" "+q.notas+" "+q.responsable+" "+q.paciente+" "+q.sede).toLowerCase().indexOf(t)<0)return false}
  return true}
function lista(){
  return enPeriodo().filter(pasa).filter(function(q){return F.estado==="todas"||q._i===PEGADA||(F.estado==="ok"?q.atendida:!q.atendida)})
    .sort(function(a,b){return (b.orden-a.orden)||(a._i-b._i)})}

/* ── Números que cuentan ── */
function contar(e,a){
  a=Number(a)||0;var de=Number(e.getAttribute("data-v")||0);e.setAttribute("data-v",a);
  if(quieto()||de===a){e.textContent=a;return}
  var t0=performance.now(),dur=650;
  (function paso(t){var p=Math.min(1,(t-t0)/dur),k=1-Math.pow(1-p,3);e.textContent=Math.round(de+(a-de)*k);if(p<1)requestAnimationFrame(paso)})(t0)}

/* ── Pintar ── */
function resumen(){var base=enPeriodo();pintarHero(base);pintarMeses();pintarEspera(base);pintarCalifs(base);pintarSedes(base)}
function pintar(){resumen();pintarLista();pintarDetalle()}
function refrescar(){resumen();pintarLista()}
function pintarHero(base){
  var pend=base.filter(function(q){return !q.atendida}).length,ok=base.length-pend,pct=base.length?Math.round(ok*100/base.length):0;
  contar($("hNum"),pend);$("hNum").className="d"+Math.min(4,String(pend).length);$("heroe").classList.toggle("cero",pend===0&&base.length>0);
  $("hTit").textContent=pend===1?"queja":"quejas";
  var donde=F.mes?("en "+F.mes):"en todos los periodos";
  $("hSub").textContent=!base.length?"No hay quejas registradas "+donde+".":(pend===0?"Todo al día "+donde+".":"de "+plural(base.length,"reseña","reseñas")+" de Google con 1 a 3 estrellas, "+donde+".");
  $("hAv1").textContent=ok+" de "+base.length+(ok===1?" atendida":" atendidas");$("hAv2").textContent=pct+"%";$("hBar").style.width=pct+"%";$("hRiel").setAttribute("aria-valuenow",pct);
}
function pintarMeses(){
  var g=$("grafica");g.innerHTML="";
  var ms=D.meses.filter(function(x){return x.indexOf("Año ")!==0}).slice(0,12).reverse();
  var dat=ms.map(function(m){var qs=D.quejas.filter(function(q){return !q._baja&&q.hoja===m}),p=qs.filter(function(q){return !q.atendida}).length;return {m:m,p:p,o:qs.length-p,t:qs.length}});
  var max=Math.max.apply(null,dat.map(function(x){return x.t}).concat([1]));
  var alto=Math.max(50,g.clientHeight-46);
  dat.forEach(function(x,i){
    var c=btn("col"+(x.m===F.mes?" act":""));
    c.setAttribute("aria-label",x.m+": "+plural(x.t,"queja","quejas")+", "+x.p+" por atender, "+x.o+" atendidas");c.setAttribute("aria-pressed",String(x.m===F.mes));
    c.appendChild(el("span","n",x.t));
    var pila=el("span","pila");
    function seg(cls,n){if(!n)return;var s=el("i",cls);s.style.height=Math.max(4,Math.round(n/max*alto))+"px";if(NUEVAS)s.style.animationDelay=(i*28)+"ms";else s.style.animation="none";pila.appendChild(s)}
    seg("p",x.p);seg("o",x.o);c.appendChild(pila);
    c.appendChild(el("span","m",x.m.slice(0,3)));
    c.onclick=function(){ponMes(x.m===F.mes?"":x.m)};
    c.onmouseenter=c.onfocus=function(){tip(c,x)};c.onmouseleave=c.onblur=function(){$("tip").classList.remove("ver")};
    g.appendChild(c);
  });
}
function tip(c,x){var t=$("tip"),r=c.getBoundingClientRect(),p=t.parentNode.getBoundingClientRect();
  t.innerHTML="";t.appendChild(el("b",null,x.m));t.appendChild(document.createTextNode(x.p+" por atender · "+plural(x.o,"atendida","atendidas")));
  var arriba=c.querySelector(".n").getBoundingClientRect().top;
  t.style.left=Math.min(Math.max(r.left+r.width/2-p.left,92),p.width-92)+"px";t.style.top=(arriba-p.top-6)+"px";t.classList.add("ver")}
function pintarEspera(base){
  var p=base.filter(function(q){return !q.atendida&&q.orden}).sort(function(a,b){return a.orden-b.orden})[0],b=$("tAnt");
  b.classList.toggle("cero",!p);
  if(!p){contar($("aNum"),0);$("aUni").textContent="en espera";$("aPie").textContent="Nada pendiente en este periodo";b.disabled=true;b._i=-1;return}
  b.disabled=false;b._i=p._i;var n=dias(p.orden);contar($("aNum"),n);$("aUni").textContent=n===1?"día":"días";$("aPie").textContent=p.folio+" · "+p.sede}
function pintarCalifs(base){
  var c=$("califs");c.innerHTML="";var n=[0,0,0,0];base.forEach(function(q){if(q.estrellas>=1&&q.estrellas<=3)n[q.estrellas]++});
  [1,2,3].forEach(function(k){var b=btn(null),e=k===1?" estrella":" estrellas";b.setAttribute("aria-pressed",String(F.est===k));
    b.setAttribute("aria-label","Ver solo quejas de "+k+e+": "+n[k]);b.title=plural(n[k],"queja","quejas")+" de "+k+e;
    b.appendChild(document.createTextNode(k));b.appendChild(el("i",null,"★"));
    b.onclick=function(){F.est=F.est===k?0:k;filtrar()};c.appendChild(b)});
}
function pintarSedes(base){
  var mapa={};base.forEach(function(q){var s=mapa[q.sede]||(mapa[q.sede]={s:q.sede,p:0,o:0});if(q.atendida)s.o++;else s.p++});
  var arr=Object.keys(mapa).map(function(k){return mapa[k]}).sort(function(a,b){return (b.p-a.p)||((b.p+b.o)-(a.p+a.o))||a.s.localeCompare(b.s)});
  var max=Math.max.apply(null,arr.map(function(x){return x.p+x.o}).concat([1]));
  $("sTot").textContent=plural(arr.length,"sede","sedes");
  var c=$("sedes");c.innerHTML="";
  arr.forEach(function(x){var b=btn("sd");b.setAttribute("aria-pressed",String(F.sede===x.s));
    b.title=x.s+": "+x.p+" por atender de "+(x.p+x.o);
    var l=el("span","l");l.appendChild(el("span",null,x.s));var n=el("b",null,x.p);n.appendChild(el("small",null," / "+(x.p+x.o)));l.appendChild(n);b.appendChild(l);
    var ba=el("span","ba");function seg(cls,v){if(!v)return;var i=el("i",cls);i.style.width=(v/max*100)+"%";ba.appendChild(i)}seg("p",x.p);seg("o",x.o);b.appendChild(ba);
    b.onclick=function(){F.sede=F.sede===x.s?"":x.s;filtrar()};c.appendChild(b)});
  if(!arr.length)c.appendChild(el("p","hilo-vacio","Sin quejas en este periodo."));
  var s=$("fSede");s.innerHTML="";s.appendChild(new Option("Todas las sedes",""));
  arr.forEach(function(x){s.appendChild(new Option(x.s+" ("+x.p+")",x.s))});
  if(F.sede&&!mapa[F.sede])s.appendChild(new Option(F.sede,F.sede));s.value=F.sede;
}
function pintarLista(){
  var base=enPeriodo().filter(pasa),pend=base.filter(function(q){return !q.atendida}).length;
  $("cPend").textContent=pend;$("cOk").textContent=base.length-pend;$("cTod").textContent=base.length;
  $("bCuenta").textContent=F.mes||"Todos los periodos";
  var a=$("activos");a.innerHTML="";
  function chip(txt,quita){var b=btn("act-chip",txt);b.appendChild(ic("x"));b.setAttribute("aria-label","Quitar el filtro "+txt);b.onclick=quita;a.appendChild(b)}
  if(F.sede)chip(F.sede,function(){F.sede="";filtrar()});
  var l=lista(),c=$("lista"),arriba=c.scrollTop,conFoco=c.contains(document.activeElement);c.innerHTML="";
  if(!l.length){
    var v=el("div","vacio");v.appendChild(sello());
    var hayFiltros=F.sede||F.est||F.txt;
    v.appendChild(el("b",null,F.estado==="pend"&&!hayFiltros&&base.length?"Todo al día":"Nada por aquí"));
    v.appendChild(document.createTextNode(F.estado==="pend"?(hayFiltros?"No hay quejas por atender con estos filtros.":"No hay quejas por atender en este periodo."):"No hay quejas en esta vista."));
    if(hayFiltros){var q=btn("lig","Quitar filtros");q.onclick=function(){F.sede="";F.est=0;F.txt="";$("fTxt").value="";filtrar()};v.appendChild(el("br"));v.appendChild(q)}
    c.appendChild(v);NUEVAS=false;return}
  l.forEach(function(q,i){
    var e=estadoDe(q),b=btn("fila e-"+e+(q._i===SEL?" sel":"")+(NUEVAS?" nueva":""));b.setAttribute("data-i",q._i);
    if(q._i===SEL)b.setAttribute("aria-current","true");
    if(NUEVAS)b.style.animationDelay=Math.min(i,9)*28+"ms";
    var av=avatar(q.usuario);if(q.atendida){var h=el("span","hecho");h.appendChild(ic("check"));av.appendChild(h)}b.appendChild(av);
    var cu=el("span"),l1=el("span","l1");l1.appendChild(el("b",null,q.usuario||"Sin nombre"));l1.appendChild(el("time",null,fechaCorta(q.orden,q.fecha)));cu.appendChild(l1);
    var l2=el("span","l2"),ep=el("span","est-p "+e);ep.appendChild(el("i"));ep.appendChild(document.createTextNode(ETQ[e]));l2.appendChild(ep);
    l2.appendChild(estrellas(q.estrellas));l2.appendChild(el("span",null,q.sede));
    var nn=nNotas(q);if(nn){var n=el("span","nn");n.appendChild(ic("nota"));n.appendChild(document.createTextNode(nn));n.title=plural(nn,"nota","notas");l2.appendChild(n)}
    if(q.conteo>1)l2.appendChild(el("span","pild rep",q.conteo+" quejas"));
    if(q._error)l2.appendChild(el("span","pild rep","Sin guardar"));
    cu.appendChild(l2);
    cu.appendChild(el("span","l3",q.resena||"Solo dejó la calificación, sin texto."));
    b.appendChild(cu);b.onclick=function(){seleccionar(q._i,false)};c.appendChild(b)});
  if(!NUEVAS)c.scrollTop=arriba;
  NUEVAS=false;
  if(conFoco){var fs=c.querySelector(".fila.sel")||c.querySelector(".fila");if(fs)try{fs.focus({preventScroll:true})}catch(e){fs.focus()}}
}

/* ── Detalle ── */
function pintarDetalle(){
  var caja=$("detScroll"),q=D.quejas[SEL],foco=document.activeElement,fp=foco&&foco.getAttribute?foco.getAttribute("data-p"):null,dentro=foco&&caja.contains(foco),ini=0,fin=0,arriba=caja.scrollTop;
  if(dentro&&fp){try{ini=foco.selectionStart;fin=foco.selectionEnd}catch(e){}}
  caja.innerHTML="";
  if(!q||q._baja){ULT_DET="";$("detAccion").innerHTML="";var v=el("div","vacio");v.style.padding="90px 24px";v.appendChild(sello());v.appendChild(el("b",null,"Elige una queja"));v.appendChild(document.createTextNode("Selecciónala en la lista para leer la reseña, ver la respuesta y darle seguimiento."));caja.appendChild(v);return}
  var misma=ULT_DET===kq(q);ULT_DET=kq(q);
  var l=lista(),pos=l.map(function(x){return x._i}).indexOf(SEL),c=el("div","det-in"+(misma?" quieta":""));
  /* encabezado */
  var top=el("div","d-top"),id=el("div","d-id");
  var at=btn("lig atras");at.appendChild(ic("atras"));at.appendChild(document.createTextNode("Quejas"));at.onclick=cerrarDetalle;id.appendChild(at);
  id.appendChild(el("span","folio",q.folio||"Sin folio"));id.appendChild(el("span",null,q.hoja));top.appendChild(id);
  var nav=el("div","d-nav");if(pos>=0)nav.appendChild(el("span",null,(pos+1)+" de "+l.length));
  var bA=btn("ico");bA.title="Anterior (flecha arriba)";bA.setAttribute("aria-label","Queja anterior");bA.appendChild(ic("arr"));bA.disabled=pos<=0;bA.onclick=function(){mover(-1)};
  var bB=btn("ico");bB.title="Siguiente (flecha abajo)";bB.setAttribute("aria-label","Queja siguiente");bB.appendChild(ic("aba"));bB.disabled=pos<0||pos>=l.length-1;bB.onclick=function(){mover(1)};
  nav.appendChild(bA);nav.appendChild(bB);top.appendChild(nav);c.appendChild(top);
  var ps=el("div","pasos");ps.id="pasos";c.appendChild(ps);
  /* la reseña */
  var voz=el("div","voz");voz.appendChild(avatar(q.usuario,"gr"));
  var cu=el("div");cu.appendChild(el("h2",null,q.usuario||"Sin nombre"));
  var me=el("div","meta");me.appendChild(estrellas(q.estrellas));me.appendChild(el("span",null,q.sede));me.appendChild(el("span",null,fechaLarga(q.orden,q.fecha)));
  if(q.orden&&!q.atendida){var n=dias(q.orden);me.appendChild(el("span","hace",n===0?"hoy":"hace "+plural(n,"día","días")))}
  cu.appendChild(me);voz.appendChild(cu);c.appendChild(voz);
  var lr=(q.resena||"").length,cita=el("p","cita"+(q.resena?"":" sin")+(lr>700?" larga":(lr>280?" media":"")),q.resena||"No escribió texto: solo dejó la calificación.");c.appendChild(cita);
  if(lr>900){cita.classList.add("corta");var vm=btn("ver-mas","Leer la reseña completa");vm.onclick=function(){var corta=cita.classList.toggle("corta");vm.textContent=corta?"Leer la reseña completa":"Ver menos"};c.appendChild(vm)}
  if(q.conteo>1){var r=el("div","repite");r.appendChild(el("span",null,"Esta persona tiene "+q.conteo+" quejas registradas."));var vr=btn("lig","Ver sus quejas");
    vr.onclick=function(){F.mes="";$("fMes").value="";F.sede="";F.est=0;F.estado="todas";F.txt=q.usuario;$("fTxt").value=q.usuario;marcaSeg();PEGADA=-1;NUEVAS=true;cerrarDetalle();pintar()};r.appendChild(vr);c.appendChild(r)}
  if(q.respuesta){var re=el("div","resp"),qh=el("div","q");qh.appendChild(sello());qh.appendChild(document.createTextNode("Equilibrio Total respondió en Google"));if(q.fechaResp)qh.appendChild(el("small",null,fechaSello(q.fechaResp)));re.appendChild(qh);
    var largo=q.respuesta.length>240,p=el("p",largo?"corta":null,q.respuesta);re.appendChild(p);
    if(largo){var mas=btn(null,"Ver respuesta completa");mas.onclick=function(){var ab=p.classList.toggle("corta");mas.textContent=ab?"Ver respuesta completa":"Ver menos"};re.appendChild(mas)}
    c.appendChild(re)}
  /* seguimiento */
  var sg=el("div","sec"),cab=el("div","t-cab");cab.appendChild(el("h3",null,"Seguimiento"));var eg=el("span","estado-g");eg.id="estadoG";eg.setAttribute("aria-live","polite");cab.appendChild(eg);sg.appendChild(cab);
  var f=el("div","campos");
  function campo(lbl,tipo,prop,ph){var lb=el("label",null,lbl),i=el("input");i.type=tipo;i.value=q[prop]||"";if(ph)i.placeholder=ph;i.setAttribute("data-p",prop);if(tipo==="text")i.maxLength=prop==="paciente"?300:200;
    i.oninput=function(){q[prop]=i.value;programa(q,prop)};i.onchange=function(){q[prop]=i.value;if(q._sucio)guardarYa(q)};
    f.appendChild(lb);return {lb:lb,i:i}}
  var cr=campo("Responsable","text","responsable","Sin asignar"),en=el("span","c-in");en.appendChild(cr.i);
  var yo=btn(null,"Yo");yo.title="Ponerme como responsable";yo.onclick=function(){cr.i.value=NOMBRE;q.responsable=NOMBRE;toca(q,"responsable");guardarYa(q)};en.appendChild(yo);cr.lb.appendChild(en);
  var lr=el("datalist");lr.id="listaResp";var vistos={};D.quejas.forEach(function(x){if(x.responsable&&!vistos[x.responsable]){vistos[x.responsable]=1;lr.appendChild(new Option(x.responsable))}});cr.i.setAttribute("list","listaResp");cr.lb.appendChild(lr);
  var cp=campo("Paciente / teléfono","text","paciente","Si se identifica");cp.lb.appendChild(cp.i);
  var cc=campo("Fecha de cierre","date","cierre");cc.lb.appendChild(cc.i);
  sg.appendChild(f);c.appendChild(sg);
  /* bitácora */
  var bt=el("div","sec"),cb=el("div","t-cab");cb.appendChild(el("h3",null,"Bitácora"));var hn=el("span","estado-g");hn.id="hiloN";cb.appendChild(hn);bt.appendChild(cb);
  var hilo=el("div","hilo");hilo.id="hilo";bt.appendChild(hilo);
  var red=el("div","redacta");red.appendChild(avatar(NOMBRE,"ch"));
  var cj=el("div","caja"),ta=el("textarea");ta.id="notaTxt";ta.placeholder="Escribe una nota: qué se hizo, qué se acordó, qué falta…";ta.maxLength=2000;ta.rows=2;ta.value=BORR[kq(q)]||"";ta.setAttribute("data-p","nota");ta.setAttribute("aria-label","Nota nueva");
  var pie=el("div","pie"),ay=el("span",null,"La verá todo el equipo");ay.id="notaAy";var bn=btn("btn","Guardar nota");bn.id="notaBtn";
  ta.oninput=function(){TECLA=Date.now();BORR[kq(q)]=ta.value;crece(ta);ay.className="";ay.textContent="La verá todo el equipo"};
  ta.onkeydown=function(ev){if(ev.key==="Enter"&&(ev.ctrlKey||ev.metaKey)){ev.preventDefault();enviarNota(q)}};
  bn.onclick=function(){enviarNota(q)};
  pie.appendChild(ay);pie.appendChild(bn);cj.appendChild(ta);cj.appendChild(pie);red.appendChild(cj);bt.appendChild(red);c.appendChild(bt);
  caja.appendChild(c);crece(ta);
  pintarPasos(q);pintarBitacora(q);pintarAccion(q);estadoGuardado(q);
  if(misma)caja.scrollTop=arriba;
  if(dentro&&fp){var otra=caja.querySelector('[data-p="'+fp+'"]');if(otra){otra.focus();try{otra.setSelectionRange(ini,fin)}catch(e){}}}
}
function crece(ta){ta.style.height="auto";ta.style.height=Math.min(240,Math.max(56,ta.scrollHeight))+"px"}
function pintarPasos(q){
  var ps=$("pasos");if(!ps)return;ps.innerHTML="";var seg=conSeguimiento(q);
  var datos=[["Reseña",fechaCorta(q.orden,q.fecha),true],["Respuesta",q.respuesta?("En Google"+(q.fechaResp?" · "+fechaSello(q.fechaResp):"")):"Sin respuesta",!!q.respuesta],
    ["Seguimiento",q.responsable||(seg?"Con notas":"Sin asignar"),seg||q.atendida],["Cierre",q.atendida?(fechaIso(q.cierre)||"Atendida"):"Abierta",q.atendida]];
  var marcado=false;
  datos.forEach(function(x,i){var cl="paso"+(x[2]?" h":"")+(i===3?" fin":"");if(!x[2]&&!marcado&&i>1){cl+=" ahora";marcado=true}
    var p=el("div",cl);p.appendChild(el("b",null,x[0]));p.appendChild(el("span",null,x[1]));ps.appendChild(p)});
}
function pintarBitacora(q){
  var c=$("hilo");if(!c)return;c.innerHTML="";var ns=parseNotas(q.notas),n=ns.filter(function(x){return !x.sis}).length;
  $("hiloN").textContent=n?plural(n,"nota","notas"):"";
  if(!ns.length){c.appendChild(el("p","hilo-vacio","Aún no hay notas. Escribe la primera: queda guardada con tu nombre y la hora."));return}
  ns.forEach(function(x){
    if(x.sis){var e=el("div","evento"+(x.sis==="re"?" re":"")),i=el("i");i.appendChild(ic(x.sis==="re"?"re":"check"));e.appendChild(i);
      e.appendChild(el("span",null,x.a+" "+(x.sis==="re"?"reabrió la queja":"marcó la queja como atendida")));e.appendChild(el("small",null,fechaSello(x.f,true)));c.appendChild(e);return}
    var it=el("div","nota");it.appendChild(avatar(x.a||"·","ch"));var cu=el("div"),cab=el("div","cab");
    cab.appendChild(document.createTextNode(x.a||"Nota anterior"));if(x.f)cab.appendChild(el("small",null,fechaSello(x.f,true)));cu.appendChild(cab);cu.appendChild(el("p",null,x.t));it.appendChild(cu);c.appendChild(it)});
}
function pintarAccion(q){
  var a=$("detAccion");a.innerHTML="";
  if(q.atendida){
    var h=el("div","hecho-b"),pal=el("span","pal");pal.appendChild(ic("check"));h.appendChild(pal);
    var tx=el("span",null,"Atendida por Calidad");tx.appendChild(el("small",null,q.cierre?"Cierre: "+fechaIso(q.cierre):"Cierre: hoy"));h.appendChild(tx);a.appendChild(h);
    var d=el("div","acc-d"),re=btn("lig","Reabrir");re.onclick=function(){alternar(q,null)};d.appendChild(re);
    var sig=siguientePendiente(q);
    if(sig){var b=btn("btn");b.appendChild(document.createTextNode("Siguiente por atender"));b.appendChild(ic("sig"));b.onclick=function(){seleccionar(sig._i,false)};d.appendChild(b)}
    a.appendChild(d);
  }else{
    a.appendChild(el("span","ayuda","Cuando el caso quede resuelto:"));
    var m=btn("btn");m.appendChild(ic("check"));m.appendChild(document.createTextNode("Marcar como atendida"));m.onclick=function(){alternar(q,m)};a.appendChild(m);
  }
}
function siguientePendiente(q){var todos=lista(),pos=todos.map(function(x){return x._i}).indexOf(q._i),k;
  for(k=pos+1;k<todos.length;k++)if(!todos[k].atendida)return todos[k];
  for(k=0;k<pos;k++)if(!todos[k].atendida)return todos[k];
  return null}
function estadoGuardado(q){
  pulsoNormal();var e=$("estadoG");if(!e||D.quejas[SEL]!==q)return;e.innerHTML="";e.className="estado-g";
  if(q._error){e.className="estado-g err";e.appendChild(el("i"));e.appendChild(document.createTextNode("No se guardó. "+q._error));var r=btn(null,"Reintentar");r.onclick=function(){guardarYa(q)};e.appendChild(r);return}
  if(q._enviando||q._sucio){e.className="estado-g env";e.appendChild(el("i"));e.appendChild(document.createTextNode("Guardando…"));return}
  e.appendChild(el("i"));e.appendChild(document.createTextNode(q._hora?"Guardado a las "+q._hora:"Se guarda solo"));
}

/* ── Guardar ── */
var EDITABLES=["atendida","responsable","paciente","cierre"];
function toca(q,campo){(q._campos||(q._campos={}))[campo]=1}
function pendiente(q){return q._sucio||q._enviando||!!(q._campos&&Object.keys(q._campos).length)}
function ponCampo(c,v){var i=document.querySelector('#detScroll [data-p="'+c+'"]');if(i&&document.activeElement!==i)i.value=v||""}
function programa(q,campo){TECLA=Date.now();toca(q,campo);q._sucio=true;clearTimeout(q._t);q._t=setTimeout(function(){guardarYa(q)},1100);estadoGuardado(q)}
function guardarYa(q){
  clearTimeout(q._t);
  if(q._enviando){q._otra=true;return}
  var campos=q._campos||{};q._campos={};q._sucio=false;
  if(!Object.keys(campos).length){estadoGuardado(q);return}
  q._enviando=true;q._error="";estadoGuardado(q);
  var datos={hoja:q.hoja,fila:q.fila,id:q.id,folio:q.folio,autor:NOMBRE};
  EDITABLES.forEach(function(c){if(campos[c])datos[c]=q[c]});
  if(q._quita){datos.deshacer=true;q._quita=false}
  api("guardar",datos).then(function(res){
    q._enviando=false;q.fila=res.fila;q._hora=res.guardado;q._deshacer=null;tomaVersion(res.version);
    var sel=D.quejas[SEL]===q,sucios=q._campos||{};
    EDITABLES.forEach(function(c){if(!sucios[c]&&res[c]!==undefined&&res[c]!==q[c]){q[c]=res[c];if(sel)ponCampo(c,q[c])}});
    if(res.notas!==undefined&&res.notas!==q.notas){q.notas=res.notas;if(sel)pintarBitacora(q)}
    if(q._otra||q._sucio){q._otra=false;guardarYa(q);return}
    if(sel){pintarPasos(q);pintarAccion(q)}
    estadoGuardado(q);refrescar();
  }).catch(function(e){
    q._enviando=false;q._otra=false;var m=String(e.message||e);
    Object.keys(campos).forEach(function(c){toca(q,c)});
    if(datos.deshacer)q._quita=true;
    if(m.indexOf("CLAVE:")>=0)m="La clave cambió: sal y vuelve a entrar con la nueva.";
    q._error=m;
    if(q._deshacer){var f=q._deshacer;q._deshacer=null;f();delete q._campos.atendida;delete q._campos.cierre;aviso("No se pudo guardar "+q.folio+".")}
    estadoGuardado(q);pintarLista();
  });
}
function alternar(q,origen){
  var antes={atendida:q.atendida,cierre:q.cierre},nuevo=!q.atendida;
  function regresa(){q.atendida=antes.atendida;q.cierre=antes.cierre;refrescar();if(D.quejas[SEL]===q){pintarPasos(q);pintarAccion(q);var i=document.querySelector('#detScroll [data-p="cierre"]');if(i)i.value=q.cierre||""}}
  q.atendida=nuevo;if(!nuevo)q.cierre="";
  q._deshacer=regresa;PEGADA=q._i;toca(q,"atendida");toca(q,"cierre");
  if(nuevo&&origen)chispas(origen);
  guardarYa(q);refrescar();
  if(D.quejas[SEL]===q){pintarPasos(q);pintarAccion(q);var i=document.querySelector('#detScroll [data-p="cierre"]');if(i)i.value=q.cierre||""}
  aviso(q.folio+(nuevo?" marcada como atendida":" regresó a por atender"),function(){q._deshacer=null;regresa();toca(q,"atendida");toca(q,"cierre");q._quita=true;guardarYa(q)});
}
function enviarNota(q){
  var ta=$("notaTxt"),bn=$("notaBtn"),ay=$("notaAy");if(!ta||NOTA_ENV)return;var texto=ta.value.trim();
  if(!texto){ay.className="err";ay.textContent="Escribe algo antes de guardar.";ta.focus();return}
  NOTA_ENV=true;bn.disabled=true;bn.textContent="Guardando…";ta.readOnly=true;pulsoNormal();
  api("nota",{hoja:q.hoja,fila:q.fila,id:q.id,folio:q.folio,texto:texto,autor:NOMBRE}).then(function(res){
    NOTA_ENV=false;q.fila=res.fila;q.notas=res.notas;q._hora=res.guardado;tomaVersion(res.version);delete BORR[kq(q)];
    if(D.quejas[SEL]===q){var t=$("notaTxt"),b=$("notaBtn");if(t){t.readOnly=false;t.value="";crece(t)}if(b){b.disabled=false;b.textContent="Guardar nota"}
      pintarBitacora(q);pintarPasos(q);var u=$("hilo").lastChild;if(u&&u.scrollIntoView)u.scrollIntoView({block:"nearest",behavior:quieto()?"auto":"smooth"})}
    pulsoNormal();refrescar();aviso("Nota guardada en "+q.folio);
  }).catch(function(e){
    NOTA_ENV=false;var t=$("notaTxt"),b=$("notaBtn"),a=$("notaAy"),m=String(e.message||e);if(m.indexOf("CLAVE:")>=0)m="La clave cambió: sal y vuelve a entrar.";
    if(t)t.readOnly=false;if(b){b.disabled=false;b.textContent="Guardar nota"}if(a){a.className="err";a.textContent="No se guardó. "+m}pulsoNormal();
  });
}
function chispas(origen){
  if(quieto()||!origen.animate)return;var r=origen.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,col=["#A7BA8D","#3F7A89","#FF9B7D","#C6D9AE","#7FB5C2","#F4EDE3"];
  for(var k=0;k<24;k++){(function(k){var s=el("i","chispa");s.style.left=x+"px";s.style.top=y+"px";s.style.background=col[k%col.length];if(k%3===0)s.style.borderRadius="50%";document.body.appendChild(s);
    var ang=-Math.PI*(.08+.84*k/23)+(Math.random()-.5)*.25,dist=80+Math.random()*130;
    s.animate([{transform:"translate(-50%,-50%) scale(1) rotate(0deg)",opacity:1},{transform:"translate(calc(-50% + "+Math.cos(ang)*dist+"px),calc(-50% + "+Math.sin(ang)*dist+"px)) scale(.3) rotate("+(Math.random()*540)+"deg)",opacity:0}],{duration:750+Math.random()*450,easing:"cubic-bezier(.15,.8,.3,1)"}).onfinish=function(){s.remove()}})(k)}
}
var tT;function aviso(m,deshacer,etiqueta,fijo){var t=$("toast"),b=$("toastB");$("toastT").textContent=m;b.textContent=etiqueta||"Deshacer";b.classList.toggle("oculto",!deshacer);b.onclick=function(){t.classList.remove("ver");if(deshacer)deshacer()};
  t.classList.add("ver");clearTimeout(tT);if(!fijo)tT=setTimeout(function(){t.classList.remove("ver")},deshacer?6500:3000)}

/* ── Moverse y filtrar ── */
function seleccionar(i,sinAbrir){
  var prev=D.quejas[SEL];if(prev&&prev._sucio)guardarYa(prev);
  if(i!==PEGADA)PEGADA=-1;
  SEL=i;pintarLista();pintarDetalle();$("detScroll").scrollTop=0;
  if(esMovil()&&!sinAbrir){$("detalle").classList.add("abierto");document.body.classList.add("fijo")}
}
function cerrarDetalle(){$("detalle").classList.remove("abierto");document.body.classList.remove("fijo")}
function mover(d){var l=lista(),pos=l.map(function(x){return x._i}).indexOf(SEL),n=pos<0?l[0]:l[pos+d];if(!n)return;seleccionar(n._i,false);
  var f=document.querySelector('.fila[data-i="'+n._i+'"]');if(f&&f.scrollIntoView&&!esMovil())f.scrollIntoView({block:"nearest",behavior:quieto()?"auto":"smooth"})}
function filtrar(){
  PEGADA=-1;NUEVAS=true;var base=enPeriodo();pintarCalifs(base);pintarSedes(base);
  var l=lista();if(l.map(function(x){return x._i}).indexOf(SEL)<0){var prev=D.quejas[SEL];if(prev&&prev._sucio)guardarYa(prev);SEL=(!esMovil()&&l.length)?l[0]._i:-1}
  pintarLista();pintarDetalle()}
function ponMes(m){F.mes=m;$("fMes").value=m;NUEVAS=true;var base=enPeriodo();pintarHero(base);pintarMeses();pintarEspera(base);filtrar()}
function marcaSeg(){document.querySelectorAll(".pest button").forEach(function(y){y.setAttribute("aria-pressed",String(y.dataset.e===F.estado))})}

/* ── Mantenerse al día con el equipo ── */
var sincronizando=false,ultTraer=Date.now();
function ocupado(){return NOTA_ENV||Date.now()-TECLA<4000||D.quejas.some(function(q){return q._sucio||q._enviando})}
function traer(manual){
  var b=$("bRecargar");if(VENCIDA){if(manual)claveVencida();return}if(sincronizando)return;
  if(manual&&ocupado()){D.quejas.forEach(function(q){if(q._sucio)guardarYa(q)});aviso("Un momento: se están guardando tus cambios.");return}
  sincronizando=true;if(manual)b.classList.add("gira");
  api("datos").then(function(d){
    sincronizando=false;b.classList.remove("gira");ultTraer=Date.now();pulsoNormal();
    if(ocupado()&&!manual)return;
    var cambio=fusionar(d);NUEVAS=false;refrescar();
    if(cambio||manual)pintarDetalle();
    if(manual)aviso("Datos actualizados");
  }).catch(function(e){sincronizando=false;b.classList.remove("gira");pulso("mal","Sin conexión");if(manual)aviso(String(e.message||e).replace("CLAVE: ",""))});
}
function latido(){
  if(DEMO||VENCIDA||!CLAVE||document.hidden||sincronizando||$("app").classList.contains("oculto"))return;
  if(Date.now()-ultTraer>600000){if(!ocupado())traer(false);return}
  api("version").then(function(r){pulsoNormal();if((Number(r.version)!==VERSION||HAY_OTROS)&&!ocupado())traer(false)}).catch(function(){pulso("mal","Sin conexión")});
}
setInterval(latido,60000);
document.addEventListener("visibilitychange",function(){if(!document.hidden)latido()});

/* ── Demostración: datos de ejemplo, nada se guarda ── */
var DEMO_D=null,DEMO_V=1;
function armaDemo(){
  var sedes=["Balbuena","Neza","Tepeyac","Clavería","Satélite","Tláhuac","Coapa","Ajusco","Xochimilco","Coacalco"],nombres=["María G.","José L.","Ana P.","Luis R.","Carmen S.","Jorge M.","Laura T.","Miguel A.","Patricia V.","Roberto C.","Sofía H.","Daniel F.","Elena N.","Ricardo B.","Gabriela O."];
  var txt=["Esperé más de cuarenta minutos después de mi hora y nadie me explicó por qué. El terapeuta fue amable, pero la organización tiene que mejorar.","Me cambiaron la cita dos veces el mismo día.","","Pedí informes por teléfono y en la sucursal me dijeron algo distinto. Me fui sin tomar la sesión.","La recepción estaba sola cuando llegué y tardaron en atenderme. La terapia bien, por eso dejo tres estrellas.","No me avisaron que el especialista no iba a estar. Perdí la tarde y el traslado.","El lugar estaba limpio, pero sentí que la sesión fue muy rápida y no resolvieron mis dudas sobre los ejercicios en casa."];
  var resp="Lamentamos que tu experiencia no haya sido la que mereces. Tu comentario ya está con nuestra área de Calidad para revisarlo a detalle. Nos gustaría escucharte y darte una solución: escríbenos y con gusto te atendemos personalmente. Gracias por decírnoslo.";
  var s=11;function r(){s=(s*16807)%2147483647;return s/2147483647}
  var hoy=new Date(),q=[],meses=[],folio=268;
  for(var k=0;k<13;k++){var d=new Date(hoy.getFullYear(),hoy.getMonth()-k,1),nom=MESL[d.getMonth()]+" "+d.getFullYear();meses.push(nom);
    var n=k===0?9:4+Math.floor(r()*8),tope=k===0?Math.max(1,hoy.getDate()-1):27;
    for(var j=0;j<n;j++){var f=new Date(d.getFullYear(),d.getMonth(),1+Math.floor(r()*tope),9+Math.floor(r()*10),Math.floor(r()*59)),at=k===0?r()<.3:r()<.86,nm=nombres[Math.floor(r()*nombres.length)],seg=!at&&r()<.35,notas="";
      var sf=dos(f.getDate())+"/"+dos(f.getMonth()+1)+"/"+f.getFullYear();
      if(at)notas="["+sf+" 16:10 · Andrés] Llamé y le ofrecí una disculpa. Reagendamos su sesión sin costo.\\n["+sf+" 18:02 · Andrés] ✓ Marcó la queja como atendida";
      else if(seg)notas="["+sf+" 17:25 · Andrés] Le marqué dos veces, no contestó. Intento mañana temprano.";
      q.push({hoja:nom,fila:j+2,folio:"Q-0"+(folio--),fecha:sf+" "+dos(f.getHours())+":"+dos(f.getMinutes()),orden:f.getTime(),sede:sedes[Math.floor(r()*r()*sedes.length)],estrellas:1+Math.floor(r()*3),usuario:nm,resena:txt[Math.floor(r()*txt.length)],
        respuesta:r()<.92?resp:"",fechaResp:sf+" 19:00",conteo:r()<.08?2:1,atendida:at,responsable:(at||seg)?"Andrés":"",paciente:"",notas:notas,cierre:at?f.getFullYear()+"-"+dos(f.getMonth()+1)+"-"+dos(f.getDate()):"",id:"demo-"+q.length})}}
  return {meses:meses,quejas:q,actualizado:ahoraSello(),version:DEMO_V};
}
function demoApi(accion,d){
  return new Promise(function(si,no){setTimeout(function(){
    if(!DEMO_D)DEMO_D=armaDemo();
    if(accion==="entrar"||accion==="datos"){var c=JSON.parse(JSON.stringify(DEMO_D));c.ok=true;c.version=DEMO_V;c.actualizado=ahoraSello();si(c);return}
    if(accion==="version"){si({ok:true,version:DEMO_V});return}
    var q=DEMO_D.quejas.filter(function(x){return x.id===d.id})[0];if(!q){no(new Error("No encontré la queja."));return}
    var hora=ahoraSello().slice(11);
    if(accion==="nota"){q.notas=(q.notas?q.notas+"\\n":"")+"["+ahoraSello()+" · "+(d.autor||"Calidad")+"] "+d.texto;si({ok:true,fila:q.fila,notas:q.notas,guardado:hora,version:++DEMO_V});return}
    if(accion==="guardar"){var antes=q.atendida;["atendida","responsable","paciente","cierre"].forEach(function(c){if(d[c]!==undefined)q[c]=d[c]});q.atendida=!!q.atendida;
      if(q.atendida&&!q.cierre){var h=new Date();q.cierre=h.getFullYear()+"-"+dos(h.getMonth()+1)+"-"+dos(h.getDate())}
      if(antes!==q.atendida){var lin=q.notas?q.notas.split("\\n"):[],ult=lin[lin.length-1]||"",op=q.atendida?"↩ Reabrió la queja":"✓ Marcó la queja como atendida";
        if(d.deshacer&&ult.indexOf("· "+(d.autor||"Calidad")+"] "+op)>0){lin.pop();q.notas=lin.join("\\n")}
        else q.notas=(q.notas?q.notas+"\\n":"")+"["+ahoraSello()+" · "+(d.autor||"Calidad")+"] "+(q.atendida?"✓ Marcó la queja como atendida":"↩ Reabrió la queja")}
      si({ok:true,fila:q.fila,atendida:q.atendida,responsable:q.responsable,paciente:q.paciente,cierre:q.cierre,guardado:hora,notas:q.notas,version:++DEMO_V});return}
    no(new Error("No conozco esa acción."));
  },accion==="entrar"?520:340)});
}
function entrarDemo(){DEMO=true;NOMBRE=$("nombre").value.trim()||mem("calidadNombre")||"Invitado";ver("carga");api("entrar").then(empezar)}

/* ── Eventos ── */
document.querySelectorAll("img[data-logo]").forEach(function(i){i.src=LOGO});
ponTema(document.documentElement.getAttribute("data-tema")==="noche"?"noche":"claro");
$("bTema").onclick=function(){var t=document.documentElement.getAttribute("data-tema")==="noche"?"claro":"noche";mem("calidadTema",t);ponTema(t)};
$("heroe").addEventListener("pointermove",function(e){var r=this.getBoundingClientRect();this.style.setProperty("--mx",(e.clientX-r.left)+"px");this.style.setProperty("--my",(e.clientY-r.top)+"px")});
$("fMes").onchange=function(){ponMes(this.value)};
$("fSede").onchange=function(){F.sede=this.value;filtrar()};
var tB;$("fTxt").oninput=function(){var v=this.value.trim();clearTimeout(tB);tB=setTimeout(function(){F.txt=v;filtrar()},170)};
document.querySelectorAll(".pest button").forEach(function(x){x.onclick=function(){F.estado=x.dataset.e;marcaSeg();filtrar()}});
$("tAnt").onclick=function(){var i=this._i;if(i==null||i<0)return;F.sede="";F.est=0;F.txt="";$("fTxt").value="";F.estado="pend";marcaSeg();PEGADA=-1;NUEVAS=true;var base=enPeriodo();pintarCalifs(base);pintarSedes(base);seleccionar(i,false);
  var f=document.querySelector('.fila[data-i="'+i+'"]');if(f&&f.scrollIntoView)f.scrollIntoView({block:"center",behavior:quieto()?"auto":"smooth"})};
$("bRecargar").onclick=function(){traer(true)};
$("bSalir").onclick=function(){if(D.quejas.some(function(q){return q._sucio||q._enviando})||NOTA_ENV){aviso("Un momento: se están guardando tus cambios.");return}salir()};
$("bOjo").onclick=function(){var c=$("clave");c.type=c.type==="password"?"text":"password";c.focus()};
$("bDemo").onclick=entrarDemo;
$("fEntrar").onsubmit=function(ev){ev.preventDefault();var n=$("nombre").value.replace(/\\s+/g," ").trim(),c=$("clave").value.replace(/\\s+/g,"").toUpperCase();
  if(n.length<2){errorEntrada("Escribe tu nombre: con él se firman tus notas.");$("nombre").focus();return}
  if(!c){errorEntrada("Escribe la clave del área.");$("clave").focus();return}
  if(c.indexOf("CAL")===0&&c.indexOf("CAL-")!==0&&c.length===9)c="CAL-"+c.slice(3);else if(c.indexOf("CAL")!==0&&c.length===6)c="CAL-"+c;
  entrar(c,n,$("recordar").checked,false)};
$("bYo").onclick=function(){var d=$("dNombre");$("nomNuevo").value=NOMBRE;if(d.showModal)d.showModal();else d.setAttribute("open","");$("nomNuevo").select()};
$("nomCancelar").onclick=function(){$("dNombre").close()};
$("fNombre").onsubmit=function(ev){ev.preventDefault();var n=$("nomNuevo").value.replace(/\\s+/g," ").trim();if(n.length<2){$("nomNuevo").focus();return}
  NOMBRE=n;mem("calidadNombre",n);pintarYo();$("dNombre").close();if(SEL>=0)pintarDetalle();aviso("Listo, "+n.split(" ")[0]+": así se firmarán tus notas.")};
document.addEventListener("keydown",function(ev){
  if($("app").classList.contains("oculto")||$("dNombre").open)return;var t=ev.target.tagName;
  if(ev.key==="Escape"){cerrarDetalle();return}
  if(t==="INPUT"||t==="TEXTAREA"||t==="SELECT"||ev.altKey||ev.ctrlKey||ev.metaKey)return;
  if(ev.key==="ArrowDown"||ev.key==="j"){ev.preventDefault();mover(1)}else if(ev.key==="ArrowUp"||ev.key==="k"){ev.preventDefault();mover(-1)}});
var tR;window.addEventListener("resize",function(){clearTimeout(tR);tR=setTimeout(function(){if(!$("app").classList.contains("oculto")){NUEVAS=false;pintarMeses()}if(!esMovil())cerrarDetalle()},180)});
(function(){
  var c=mem("calidadClave"),n=mem("calidadNombre");$("nombre").value=n;
  if(/[?&]demo\\b/.test(location.search)){entrarDemo();return}
  if(c&&n){ver("carga");entrar(c,n,true,true)}else{ver("entrada");if(c)$("clave").value=c;(n?$("clave"):$("nombre")).focus()}
})();
</script>
</body></html>
`;

var LOGO_ETH = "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";
