/**
 * Responding · ETH — backend en Google Sheets
 *
 * CÓMO USAR:
 * 1. Crea un Google Sheet nuevo (sheets.new)
 * 2. Extensiones → Apps Script → borra lo que haya y pega TODO este código
 * 3. Guardar (💾) → Implementar → Nueva implementación
 * 4. Tipo: "Aplicación web" · Ejecutar como: "Yo" · Acceso: "Cualquier persona"
 * 5. Implementar → autorizar permisos → copiar la URL que termina en /exec
 * 6. Pegar esa URL en el dashboard (botón de sincronización, arriba a la derecha)
 *
 * ACTUALIZAR (si ya estaba implementado): pega el código nuevo, guarda y ve a
 * Implementar → Gestionar implementaciones → ✏️ → Versión: "Nueva versión" → Implementar.
 * Así la URL /exec no cambia.
 */

/* cada interfaz del dashboard escribe en su propia pestaña del mismo Sheet */
var SHEET_BY_INTERFAZ = {
  equilibrio:   "registros",
  gerontologia: "registros_gerontologia"
};

/* usuarios del dashboard: redes = Valeria (solo lo que registra en Registro),
   contact = Contact Center (solo lo de Contact), admin = Fabian (todo).
   Aquí solo va la huella SHA-256 de cada contraseña (la misma que en index.html). */
var USUARIOS = {
  valeria:  { hash: "2a1508a30cb76771f81cacaf95aa0057d8408b87721319e79527850d9f95aee1", rol: "redes", solo: "gerontologia" },
  fernanda: { hash: "eede819f9f5ca767055577402855256d7b0da1c51b0c850eeeaa051f766962c1", rol: "contact", redesEn: "equilibrio" },
  fabian:  { hash: "1901878a89cb346172aa6db75b8b4abd3efac26626a5a13bb21d72899bd14649", rol: "admin" },
  irvin:   { hash: "9d0c7b1d8c0a50e832f5b33c3f3200c73cd53dab9fabc4e779d604ed5932474b", rol: "admin" }
};

function sha256(t) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, t, Utilities.Charset.UTF_8)
    .map(function (b) { return ("0" + (b & 255).toString(16)).slice(-2); }).join("");
}

function puede(rol, who, u, interfaz) {
  if (rol === "admin") return true;
  if (rol === "redes") return who === "andrea";
  if (who === "andrea") return !!(u && u.redesEn && u.redesEn === (interfaz || "equilibrio"));  /* p. ej. Fernanda: redes solo en Equilibrio */
  return true;
}

function sheetNameFor(interfaz) {
  return SHEET_BY_INTERFAZ[interfaz] || SHEET_BY_INTERFAZ.equilibrio;
}

function doGet(e) {
  /* alta del webhook de Meta: Meta llama con hub.mode=subscribe y espera de vuelta hub.challenge (agente_responding.gs) */
  if (e && e.parameter && e.parameter["hub.mode"]) return webhookVerificacion_(e);
  /* alta de TikTok: TikTok regresa aquí con ?auth_code=…&state=… después de autorizar la cuenta publicitaria */
  if (e && e.parameter && e.parameter.auth_code) return autorizarTikTok_(e);
  return json({ ok: false, error: "login" });
}

function doPost(e) {
  var d = {};
  try { d = JSON.parse(e.postData.contents || "{}"); } catch (err) {}
  /* aviso de Meta (webhook de comentarios): solo se apunta en agente_avisos; la siguiente vuelta del agente lo atiende */
  if (d.object && d.entry) {
    try { recibirWebhook_(d); } catch (err) { Logger.log("webhook: " + err.message); }
    return ContentService.createTextOutput("ok");
  }
  return handle(d);
}

function handle(d) {
  var u = USUARIOS[String(d.user || "").toLowerCase()];
  if (!u || u.hash !== sha256(String(d.pass || ""))) return json({ ok: false, error: "login" });
  var rol = u.rol;
  if (u.solo && d.interfaz !== u.solo) return json({ ok: false, error: "sin acceso a esta interfaz" });
  /* solo los guardados y borrados hacen fila; las consultas (lo más común) no esperan turno */
  var escribe = (d.adds && d.adds.length) || (d.deletes && d.deletes.length);
  var lock = LockService.getScriptLock();
  var gotLock = escribe ? lock.tryLock(28000) : true;
  if (!gotLock) return json({ ok: false, error: "ocupado, intenta de nuevo" });
  try {
    var hoja = sheetNameFor(d.interfaz);
    var sh = getSheet(hoja);

    // 1) borrar registros
    var dels = (d.deletes || []).map(String);
    if (dels.length) {
      var vals = sh.getDataRange().getValues();
      var rows = [];
      for (var i = 1; i < vals.length; i++) {
        if (dels.indexOf(String(vals[i][0])) !== -1 && puede(rol, String(vals[i][2]), u, d.interfaz)) rows.push(i + 1);
      }
      rows.reverse().forEach(function (r) { sh.deleteRow(r); });
    }

    // 2) agregar registros (sin duplicar por id)
    var adds = d.adds || [];
    if (adds.length) {
      var vals2 = sh.getDataRange().getValues();
      var ids = {};
      for (var j = 1; j < vals2.length; j++) ids[String(vals2[j][0])] = true;
      adds.forEach(function (ev) {
        if (!ev || !ev.id || ids[String(ev.id)] || !puede(rol, String(ev.who || ""), u, d.interfaz)) return;
        sh.appendRow([
          String(ev.id), Number(ev.ts), String(ev.who || ""), String(ev.tipo || ""),
          ev.cuenta ? String(ev.cuenta) : "", ev.red ? String(ev.red) : "",
          Number(ev.cantidad) || 0, new Date(Number(ev.ts)), ev.texto ? String(ev.texto) : ""
        ]);
        ids[String(ev.id)] = true;
      });
    }

    // 3) devolver todos los registros
    var out = [];
    var vals3 = sh.getDataRange().getValues();
    for (var k = 1; k < vals3.length; k++) {
      var r = vals3[k];
      if (!r[0] || !puede(rol, String(r[2]), u, d.interfaz)) continue;
      out.push({
        id: String(r[0]), ts: Number(r[1]), who: String(r[2]), tipo: String(r[3]),
        cuenta: r[4] ? String(r[4]) : "", red: r[5] ? String(r[5]) : "",
        cantidad: Number(r[6]), texto: r[8] ? String(r[8]) : ""
      });
    }
    return json({ ok: true, hoja: hoja, events: out });
  } finally {
    if (escribe) lock.releaseLock();
  }
}

function getSheet(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(["id", "ts", "quien", "tipo", "cuenta", "red", "cantidad", "fecha", "texto"]);
    sh.setFrozenRows(1);
  } else if (sh.getLastColumn() < 9) {
    /* sheet creado antes de agregar la columna "texto": la completamos sin mover nada más */
    sh.getRange(1, 9).setValue("texto");
  }
  return sh;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
