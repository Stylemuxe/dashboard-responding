/**
 * App de Calidad · Quejas de reseñas de Google (Equilibrio Total)
 * --------------------------------------------------------------
 * Vive DENTRO del libro "Quejas de reseñas de Google – Seguimiento Calidad"
 * (Extensiones > Apps Script). Es un proyecto aparte del agente de responding:
 * aquí no hay ninguna llave.
 *
 * El libro es la base de datos: una pestaña por mes ("Diciembre 2026", "Año 2024"...),
 * columnas A–O. La app solo lee y escribe las columnas de Calidad:
 *   J ¿Calidad ya la atendió? (No/Sí) · K Responsable · L Paciente / teléfono
 *   M Acciones y notas · N Fecha de cierre
 * Nunca toca A–I ni O (los llena la revisión diaria de reseñas).
 *
 * Publicar: Implementar > Nueva implementación > App web,
 *   Ejecutar como: yo · Quién tiene acceso: cualquier usuario con cuenta de Google.
 */

var LIBRO_ID = "10Y1HwrFzx--_bZLrHmmhpncgeliS_tIbOB0Uj4Werc8";
var ZONA = "America/Mexico_City";
var MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
var RE_HOJA = new RegExp("^((" + MESES.join("|") + ") (\\d{4})|Año (\\d{4}))$");

function doGet() {
  return HtmlService.createHtmlOutput(PAGINA)
    .setTitle("Calidad · Quejas de Google · Equilibrio Total")
    .addMetaTag("viewport", "width=device-width, initial-scale=1")
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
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

/** Todas las quejas de todas las pestañas de mes, más la lista de pestañas (de la más nueva a la más vieja). */
function getDatos() {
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
  return { meses: hojas.map(function (h) { return h.nombre; }), quejas: quejas, actualizado: fecha_(new Date(), "dd/MM/yyyy HH:mm") };
}

/** Guarda lo que escribe Calidad (columnas J a N) en la fila de esa queja. */
function guardar(q) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = libro_().getSheetByName(q.hoja);
    if (!sh) throw new Error("No encontré la pestaña " + q.hoja);
    var fila = Number(q.fila);
    if (String(sh.getRange(fila, 15).getValue()) !== String(q.id)) {
      var ids = sh.getRange(2, 15, Math.max(sh.getLastRow() - 1, 1), 1).getValues();
      fila = 0;
      for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(q.id)) { fila = i + 2; break; }
      if (!fila) throw new Error("No encontré la queja " + q.folio + " en " + q.hoja);
    }
    var cierre = q.cierre ? new Date(q.cierre + "T12:00:00") : "";
    if (q.atendida && !cierre) cierre = new Date();
    sh.getRange(fila, 10, 1, 5).setValues([[
      q.atendida ? "Sí" : "No",
      String(q.responsable || "").slice(0, 200),
      String(q.paciente || "").slice(0, 300),
      String(q.notas || "").slice(0, 5000),
      cierre
    ]]);
    return { ok: true, fila: fila, cierre: fecha_(cierre, "yyyy-MM-dd"), guardado: fecha_(new Date(), "HH:mm") };
  } finally {
    lock.releaseLock();
  }
}

/** Prueba desde el editor: lee todo, marca una queja como atendida y la regresa como estaba. */
function probarApp() {
  var d = getDatos();
  Logger.log("Pestañas: " + d.meses.length + " · quejas: " + d.quejas.length);
  var q = d.quejas.filter(function (x) { return !x.atendida; })[0];
  if (!q) { Logger.log("No hay quejas pendientes para probar."); return; }
  var original = { hoja: q.hoja, fila: q.fila, id: q.id, folio: q.folio, atendida: false, responsable: q.responsable, paciente: q.paciente, notas: q.notas, cierre: q.cierre };
  var marcar = JSON.parse(JSON.stringify(original)); marcar.atendida = true;
  var r1 = guardar(marcar);
  var leida = libro_().getSheetByName(q.hoja).getRange(r1.fila, 10).getValue();
  guardar(original);
  var regreso = libro_().getSheetByName(q.hoja).getRange(r1.fila, 10).getValue();
  Logger.log(q.folio + " en " + q.hoja + ": marcada → " + leida + " · regresada → " + regreso);
}

var PAGINA = `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8">
<base target="_top">
<link href="https://fonts.googleapis.com/css2?family=Montserrat:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap" rel="stylesheet">
<style>
:root{--petroleo:#3F7A89;--oliva:#A7BA8D;--marfil:#F4EDE3;--perla:#DADADA;--profundo:#1F3A5F;--carbon:#1E1E1E;--alerta:#9B2C2C;--alerta-bg:#F6DADA}
*{box-sizing:border-box}
body{margin:0;font-family:Montserrat,Arial,sans-serif;background:var(--marfil);color:var(--carbon);font-size:14px}
header{background:var(--profundo);color:#fff;padding:18px 24px;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
header h1{margin:0;font-size:20px;font-weight:700}
header p{margin:2px 0 0;font-size:12px;opacity:.85}
.marca{font-weight:700;letter-spacing:.5px;font-size:13px;opacity:.9}
main{max-width:1180px;margin:0 auto;padding:18px 20px 60px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-bottom:16px}
.kpi{background:#fff;border-radius:12px;padding:14px 16px;border:1px solid var(--perla)}
.kpi span{display:block;font-size:12px;color:#555}
.kpi b{font-size:26px;font-weight:700;color:var(--profundo)}
.kpi.pend b{color:var(--alerta)} .kpi.ok b{color:#4d6b2f}
.barra{height:8px;background:var(--perla);border-radius:4px;margin-top:8px;overflow:hidden}
.barra i{display:block;height:100%;background:var(--oliva)}
.filtros{background:#fff;border-radius:12px;border:1px solid var(--perla);padding:12px 14px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:16px;position:sticky;top:0;z-index:5}
.filtros label{font-size:12px;color:#555;display:flex;flex-direction:column;gap:4px}
select,input,textarea{font-family:inherit;font-size:13px;border:1px solid #c9c9c9;border-radius:8px;padding:7px 9px;background:#fff;color:var(--carbon)}
textarea{width:100%;min-height:70px;resize:vertical}
.seg{display:flex;border:1px solid var(--petroleo);border-radius:8px;overflow:hidden}
.seg button{border:0;background:#fff;color:var(--petroleo);padding:7px 12px;font-family:inherit;font-weight:600;font-size:12px;cursor:pointer}
.seg button[aria-pressed=true]{background:var(--petroleo);color:#fff}
.buscar{flex:1;min-width:180px}
.buscar input{width:100%}
.lista{display:grid;gap:12px}
.card{background:#fff;border-radius:12px;border:1px solid var(--perla);border-left:6px solid var(--alerta);padding:14px 16px}
.card.ok{border-left-color:var(--oliva)}
.top{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;justify-content:space-between}
.meta{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;font-size:12px;color:#555}
.folio{font-weight:700;color:var(--profundo);font-size:13px}
.sede{background:var(--marfil);color:var(--profundo);border-radius:20px;padding:3px 10px;font-weight:600}
.est{color:#B7791F;font-size:15px;letter-spacing:1px}
.repite{background:var(--profundo);color:#fff;border-radius:20px;padding:2px 9px;font-size:11px;font-weight:600}
.estado{border:0;border-radius:20px;padding:7px 14px;font-family:inherit;font-weight:700;font-size:12px;cursor:pointer}
.estado.no{background:var(--alerta-bg);color:var(--alerta)}
.estado.si{background:var(--oliva);color:var(--carbon)}
.resena{margin:10px 0 6px;font-size:14px;line-height:1.55;white-space:pre-wrap}
.usuario{font-weight:600}
details{margin:4px 0 8px;font-size:12.5px;color:#444}
details summary{cursor:pointer;color:var(--petroleo);font-weight:600}
details div{margin-top:6px;padding:8px 10px;background:#f7f7f7;border-radius:8px;white-space:pre-wrap;line-height:1.5}
.campos{display:grid;grid-template-columns:1fr 1fr 150px;gap:10px;margin-top:8px}
.campos label{font-size:11.5px;color:#555;display:flex;flex-direction:column;gap:4px}
.campos .notas{grid-column:1/-1}
.acciones{display:flex;justify-content:flex-end;align-items:center;gap:10px;margin-top:10px}
.guardar{background:var(--petroleo);color:#fff;border:0;border-radius:8px;padding:8px 16px;font-family:inherit;font-weight:700;cursor:pointer}
.guardar:disabled{opacity:.5;cursor:default}
.aviso{font-size:12px;color:#555}
.vacio,.cargando{text-align:center;padding:40px;color:#555;background:#fff;border-radius:12px;border:1px dashed var(--perla)}
.error{color:var(--alerta)}
footer{text-align:center;font-size:12px;color:#666;margin-top:24px;font-style:italic}
@media (max-width:700px){.campos{grid-template-columns:1fr}.kpi b{font-size:22px}}
</style></head>
<body>
<header>
  <div><h1>Quejas de reseñas de Google</h1><p>Seguimiento del área de Calidad · reseñas de 1 a 3 estrellas</p></div>
  <div class="marca">EQUILIBRIO TOTAL</div>
</header>
<main>
  <section class="kpis" aria-label="Resumen">
    <div class="kpi"><span>Quejas en la vista</span><b id="kTotal">–</b></div>
    <div class="kpi pend"><span>Pendientes de Calidad</span><b id="kPend">–</b></div>
    <div class="kpi ok"><span>Atendidas por Calidad</span><b id="kOk">–</b></div>
    <div class="kpi"><span>Avance</span><b id="kPct">–</b><div class="barra"><i id="kBar" style="width:0"></i></div></div>
  </section>
  <section class="filtros" aria-label="Filtros">
    <label>Mes<select id="fMes"></select></label>
    <label>Sede<select id="fSede"></select></label>
    <label>Estrellas<select id="fEst"><option value="">Todas</option><option value="1">1 ★</option><option value="2">2 ★</option><option value="3">3 ★</option></select></label>
    <div class="seg" role="group" aria-label="Estado">
      <button type="button" data-e="pend" aria-pressed="true">Pendientes</button>
      <button type="button" data-e="ok" aria-pressed="false">Atendidas</button>
      <button type="button" data-e="todas" aria-pressed="false">Todas</button>
    </div>
    <label class="buscar">Buscar<input id="fTxt" type="search" placeholder="Nombre, folio o palabra de la reseña"></label>
  </section>
  <div id="lista" class="lista"><div class="cargando">Cargando quejas…</div></div>
  <footer id="pie">Todos merecen vivir sin dolor.</footer>
</main>
<script>
var D={meses:[],quejas:[]}, estado="pend";
function $(id){return document.getElementById(id)}
function el(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e}
function cargar(){google.script.run.withSuccessHandler(function(d){D=d;armarFiltros();pintar();$("pie").textContent="Datos al "+d.actualizado+" · Todos merecen vivir sin dolor."}).withFailureHandler(function(e){$("lista").innerHTML="";$("lista").appendChild(el("div","vacio error","No se pudieron cargar las quejas: "+e.message))}).getDatos()}
function armarFiltros(){
  var m=$("fMes");m.innerHTML="";m.appendChild(new Option("Todos los meses",""));
  D.meses.forEach(function(x){m.appendChild(new Option(x,x))});
  var conPend=D.meses.find(function(x){return D.quejas.some(function(q){return q.hoja===x&&!q.atendida})});
  m.value=D.meses[0]||"";
  var s=$("fSede");s.innerHTML="";s.appendChild(new Option("Todas las sedes",""));
  Array.from(new Set(D.quejas.map(function(q){return q.sede}))).sort().forEach(function(x){s.appendChild(new Option(x,x))});
}
function vista(){
  var mes=$("fMes").value,sede=$("fSede").value,est=$("fEst").value,t=$("fTxt").value.trim().toLowerCase();
  return D.quejas.filter(function(q){
    if(mes&&q.hoja!==mes)return false; if(sede&&q.sede!==sede)return false; if(est&&String(q.estrellas)!==est)return false;
    if(t&&(q.usuario+" "+q.folio+" "+q.resena+" "+q.notas+" "+q.responsable).toLowerCase().indexOf(t)<0)return false;
    return true;
  });
}
function pintar(){
  var base=vista(), pend=base.filter(function(q){return !q.atendida}).length, ok=base.length-pend;
  $("kTotal").textContent=base.length;$("kPend").textContent=pend;$("kOk").textContent=ok;
  var pct=base.length?Math.round(ok*100/base.length):0;$("kPct").textContent=pct+"%";$("kBar").style.width=pct+"%";
  var lista=base.filter(function(q){return estado==="todas"||(estado==="ok"?q.atendida:!q.atendida)}).sort(function(a,b){return b.orden-a.orden});
  var cont=$("lista");cont.innerHTML="";
  if(!lista.length){cont.appendChild(el("div","vacio",estado==="pend"?"No hay quejas pendientes en esta vista. 💙":"No hay quejas en esta vista."));return}
  lista.forEach(function(q){cont.appendChild(tarjeta(q))});
}
function tarjeta(q){
  var c=el("article","card"+(q.atendida?" ok":""));
  var top=el("div","top"),meta=el("div","meta");
  meta.appendChild(el("span","folio",q.folio));meta.appendChild(el("span","sede",q.sede));
  meta.appendChild(el("span","est","★★★★★".slice(0,q.estrellas)+"☆☆☆☆☆".slice(0,5-q.estrellas)));
  meta.appendChild(el("span",null,q.fecha));
  if(q.conteo>1)meta.appendChild(el("span","repite",q.conteo+" quejas de esta persona"));
  var b=el("button","estado "+(q.atendida?"si":"no"),q.atendida?"✓ Atendida por Calidad":"Pendiente · marcar atendida");b.type="button";
  top.appendChild(meta);top.appendChild(b);c.appendChild(top);
  var r=el("p","resena");var u=el("span","usuario",q.usuario+": ");r.appendChild(u);r.appendChild(document.createTextNode(q.resena));c.appendChild(r);
  if(q.respuesta){var d=el("details");d.appendChild(el("summary",null,"Respuesta publicada"+(q.fechaResp?" · "+q.fechaResp:"")));d.appendChild(el("div",null,q.respuesta));c.appendChild(d)}
  var f=el("div","campos");
  function campo(lbl,tipo,val,cls){var l=el("label",cls,lbl);var i=tipo==="area"?el("textarea"):el("input");if(tipo!=="area")i.type=tipo;i.value=val||"";l.appendChild(i);f.appendChild(l);return i}
  var iResp=campo("Responsable","text",q.responsable),iPac=campo("Paciente / teléfono (si se identifica)","text",q.paciente),iCie=campo("Fecha de cierre","date",q.cierre),iNot=campo("Acciones y notas","area",q.notas,"notas");
  c.appendChild(f);
  var a=el("div","acciones"),av=el("span","aviso"),g=el("button","guardar","Guardar");g.type="button";a.appendChild(av);a.appendChild(g);c.appendChild(a);
  function enviar(nuevoEstado){
    g.disabled=true;b.disabled=true;av.className="aviso";av.textContent="Guardando…";
    var datos={hoja:q.hoja,fila:q.fila,id:q.id,folio:q.folio,atendida:nuevoEstado,responsable:iResp.value,paciente:iPac.value,notas:iNot.value,cierre:iCie.value};
    google.script.run.withSuccessHandler(function(res){
      q.atendida=nuevoEstado;q.responsable=datos.responsable;q.paciente=datos.paciente;q.notas=datos.notas;q.cierre=res.cierre;q.fila=res.fila;
      iCie.value=res.cierre||"";av.textContent="Guardado a las "+res.guardado;g.disabled=false;b.disabled=false;
      b.className="estado "+(q.atendida?"si":"no");b.textContent=q.atendida?"✓ Atendida por Calidad":"Pendiente · marcar atendida";c.className="card"+(q.atendida?" ok":"");
      actualizarKpis();
    }).withFailureHandler(function(e){av.className="aviso error";av.textContent="No se guardó: "+e.message;g.disabled=false;b.disabled=false}).guardar(datos);
  }
  g.onclick=function(){enviar(q.atendida)};
  b.onclick=function(){enviar(!q.atendida)};
  return c;
}
function actualizarKpis(){var base=vista(),pend=base.filter(function(q){return !q.atendida}).length,ok=base.length-pend,pct=base.length?Math.round(ok*100/base.length):0;
  $("kTotal").textContent=base.length;$("kPend").textContent=pend;$("kOk").textContent=ok;$("kPct").textContent=pct+"%";$("kBar").style.width=pct+"%"}
["fMes","fSede","fEst"].forEach(function(id){$(id).onchange=pintar});
$("fTxt").oninput=pintar;
document.querySelectorAll(".seg button").forEach(function(x){x.onclick=function(){estado=x.dataset.e;document.querySelectorAll(".seg button").forEach(function(y){y.setAttribute("aria-pressed",String(y===x))});pintar()}});
cargar();
</script>
</body></html>`;
