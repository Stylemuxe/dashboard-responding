// Graba el recorrido del portal (modo demostración) con Edge sin ventana y el protocolo de DevTools.
// Guarda dos juegos de cuadros: "cuadros" (transmisión de pantalla) y "fotos" (capturas seguidas, a prueba de encuadre).
const { spawn } = require('child_process'); const fs = require('fs'); const path = require('path');
const DIR = process.argv[2]; const PILOTO = fs.readFileSync(process.argv[3], 'utf8');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PUERTO = 9377, W = 1440, H = 810;
const cuadros = path.join(DIR, 'cuadros'), fotos = path.join(DIR, 'fotos');
for (const d of [cuadros, fotos]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); }
const perfil = path.join(DIR, 'perfil'); fs.rmSync(perfil, { recursive: true, force: true });
fs.mkdirSync(path.join(perfil, 'Default'), { recursive: true });
fs.writeFileSync(path.join(perfil, 'Default', 'Preferences'), JSON.stringify({ credentials_enable_service: false, credentials_enable_autosignin: false, profile: { password_manager_enabled: false }, translate: { enabled: false }, autofill: { profile_enabled: false, credit_card_enabled: false } }));
const nav = spawn(EDGE, ['--headless=new', '--remote-debugging-port=' + PUERTO, '--remote-allow-origins=*', '--user-data-dir=' + perfil,
  '--window-size=' + W + ',' + H, '--force-device-scale-factor=1', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', '--test-type', '--disable-infobars', '--disable-save-password-bubble', '--disable-features=Translate,msEdgeTranslate,PasswordLeakDetection,AutofillServerCommunication',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: 'ignore' });
const espera = ms => new Promise(r => setTimeout(r, ms));
function tamJpg(b) { let i = 2; while (i < b.length - 9) { if (b[i] !== 0xFF) { i++; continue; } const m = b[i + 1]; if (m === 0xC0 || m === 0xC1 || m === 0xC2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; } i += 2 + b.readUInt16BE(i + 2); } return [0, 0]; }
function lista(marcas, carpeta, archivo) {
  let txt = '';
  for (let i = 0; i < marcas.length; i++) { const d = i < marcas.length - 1 ? Math.max(0.001, marcas[i + 1][1] - marcas[i][1]) : 1.0; txt += "file '" + carpeta + "/" + marcas[i][0] + "'\nduration " + d.toFixed(4) + "\n"; }
  if (marcas.length) txt += "file '" + carpeta + "/" + marcas[marcas.length - 1][0] + "'\n";
  fs.writeFileSync(path.join(DIR, archivo), txt);
}
(async () => {
  let destino;
  for (let i = 0; i < 80; i++) { try { const l = await (await fetch('http://127.0.0.1:' + PUERTO + '/json/list')).json(); destino = l.find(x => x.type === 'page'); if (destino) break; } catch (e) { } await espera(250); }
  if (!destino) throw new Error('El navegador no abrió');
  const ws = new WebSocket(destino.webSocketDebuggerUrl); await new Promise((si, no) => { ws.onopen = si; ws.onerror = () => no(new Error('no conectó')); });
  let id = 0, n = 0, n2 = 0, grabando = false, alCargar = null; const pend = new Map(), marcas = [], marcas2 = [];
  let ventana = null, curando = false, curas = 0, malos = 0, malosGrab = 0, buenos = 0, ultimoBueno = false, t0 = Date.now();
  const cura = async (fw, fh) => {
    if (curando || !ventana || !fw || curas >= 6) return; curando = true;
    try {
      const b = (await manda('Browser.getWindowForTarget')).bounds;
      await manda('Browser.setWindowBounds', { windowId: ventana, bounds: { width: b.width + (W - fw), height: b.height + (H - fh) } }); curas++;
      console.log('encuadre corregido: llegó ' + fw + 'x' + fh + (grabando ? ' a los ' + ((Date.now() - t0) / 1000).toFixed(2) + ' s de grabación' : ' antes de grabar'));
      await espera(350);
    } catch (e) { console.log('no pude corregir el encuadre:', e.message); }
    curando = false;
  };
  const manda = (method, params = {}) => new Promise((si, no) => { const i = ++id; pend.set(i, { si, no }); ws.send(JSON.stringify({ id: i, method, params })); });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id) { const p = pend.get(m.id); pend.delete(m.id); if (!p) return; if (m.error) p.no(new Error(m.error.message)); else p.si(m.result); return; }
    if (m.method === 'Page.screencastFrame') {
      const f = m.params; manda('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => { });
      const buf = Buffer.from(f.data, 'base64'), tm = tamJpg(buf);
      if (tm[0] !== W || tm[1] !== H) { malos++; ultimoBueno = false; if (grabando) malosGrab++; cura(tm[0], tm[1]); return; }
      buenos++; ultimoBueno = true;
      if (!grabando) return; const nombre = 'c' + String(++n).padStart(5, '0') + '.jpg';
      fs.writeFileSync(path.join(cuadros, nombre), buf); marcas.push([nombre, f.metadata.timestamp]);
    } else if (m.method === 'Page.loadEventFired' && alCargar) { alCargar(); alCargar = null; }
    else if (m.method === 'Runtime.exceptionThrown') console.log('EXCEPCION', JSON.stringify(m.params.exceptionDetails).slice(0, 500));
  };
  await manda('Page.enable'); await manda('Runtime.enable');
  const medir = async () => { const r = await manda('Runtime.evaluate', { expression: 'JSON.stringify([innerWidth,innerHeight])', returnByValue: true }); return JSON.parse(r.result.value); };
  await espera(6500);
  try {
    const v = await manda('Browser.getWindowForTarget'); ventana = v.windowId;
    for (let i = 0; i < 6; i++) {
      const [iw, ih] = await medir(); if (iw === W && ih === H) break;
      const b = (await manda('Browser.getWindowForTarget')).bounds;
      await manda('Browser.setWindowBounds', { windowId: v.windowId, bounds: { width: b.width + (W - iw), height: b.height + (H - ih) } }); await espera(350);
    }
    console.log('ventana real:', (await medir()).join('x'));
  } catch (e) { console.log('no pude ajustar la ventana:', e.message); }
  await manda('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  const cargada = new Promise(r => alCargar = r);
  await manda('Page.navigate', { url: 'http://127.0.0.1:8766/index.html' }); await cargada;
  const ev = async expr => { const r = await manda('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 700)); return r.result.value; };
  await ev('document.fonts.ready.then(()=>1)'); await espera(700);
  await ev(PILOTO + ';window.__prepara()'); await espera(500);
  const med = JSON.parse(await ev('JSON.stringify([innerWidth,innerHeight,devicePixelRatio,Math.round(document.getElementById("__band").getBoundingClientRect().bottom)])'));
  console.log('medidas [ancho, alto, escala, fondo de la banda]:', med.join(', '));
  if (med[0] !== W || med[1] !== H) throw new Error('La ventana no mide ' + W + 'x' + H);
  await manda('Page.startScreencast', { format: 'jpeg', quality: 90, everyNthFrame: 2 });
  await ev('(function(){var d=document.createElement("i");d.id="__lat";d.style.cssText="position:fixed;left:0;top:0;width:2px;height:2px;z-index:2147483647;background:#0B1626";document.body.appendChild(d);var k=0;(function f(){if(!d.isConnected)return;d.style.background=(k++%2)?"#0B1626":"#0B1627";requestAnimationFrame(f)})()})()');
  for (let i = 0; i < 40; i++) { await espera(250); if (i >= 9 && ultimoBueno && !curando && buenos > 8) break; }
  console.log('calentamiento: cuadros buenos', buenos, '· malos', malos, '· correcciones', curas);
  if (!ultimoBueno) throw new Error('El encuadre no quedó en ' + W + 'x' + H);
  await ev('(function(){var d=document.getElementById("__lat");if(d)d.remove()})()'); await espera(120);
  grabando = true; t0 = Date.now();
  const fotosSeguidas = (async () => {
    while (grabando && process.argv[4] !== 'solo') {
      const t = Date.now();
      try { const r = await manda('Page.captureScreenshot', { format: 'jpeg', quality: 88 }); if (!grabando) break; const nombre = 'f' + String(++n2).padStart(5, '0') + '.jpg'; fs.writeFileSync(path.join(fotos, nombre), Buffer.from(r.data, 'base64')); marcas2.push([nombre, t / 1000]); } catch (e) { }
      await espera(12);
    }
  })();
  const res = await ev('window.__demo()');
  try { const T = JSON.parse(await ev('JSON.stringify(window.__T||[])')); const base = marcas.length ? marcas[0][1] * 1000 : t0; console.log('tiempos:', JSON.stringify(T.map(x => [x[0], +((x[1] - base) / 1000).toFixed(2)]))); } catch (e) { console.log('sin tiempos', e.message); }
  await espera(600); grabando = false; await fotosSeguidas; await manda('Page.stopScreencast');
  console.log('recorrido:', res, '· duró', ((Date.now() - t0) / 1000).toFixed(1), 's · cuadros', n, '· fotos', n2, '· cuadros descartados al grabar', malosGrab, '· correcciones', curas);
  lista(marcas, 'cuadros', 'lista.txt'); lista(marcas2, 'fotos', 'lista2.txt');
  ws.close(); nav.kill(); process.exit(String(res).indexOf('ok') === 0 ? 0 : 2);
})().catch(e => { console.error('ERROR', e.message); try { nav.kill(); } catch (x) { } process.exit(1); });
