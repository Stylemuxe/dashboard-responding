(function(){
var $=function(id){return document.getElementById(id)};
var w=function(ms){return new Promise(function(r){setTimeout(r,ms)})};
var cur,band,tapa;
var CSS=`
#__band{position:fixed;left:0;right:0;bottom:0;height:58px;z-index:2147483000;background:#0B1626;display:flex;align-items:center;justify-content:center;padding:0 28px;font:600 21px/1.2 Montserrat,system-ui,sans-serif;color:#F4EDE3;box-shadow:0 -1px 0 rgba(255,255,255,.08)}
#__band .t{display:flex;align-items:center;gap:14px;transition:opacity .22s,transform .22s}
#__band .t.fuera{opacity:0;transform:translateY(8px)}
#__band .n{flex:none;min-width:30px;height:30px;border-radius:999px;background:#E8674A;color:#fff;font-weight:800;font-size:15px;display:grid;place-items:center;padding:0 9px}
.app{height:calc(100vh - 58px)!important;min-height:0!important}
.entrada{min-height:calc(100vh - 58px)!important;height:calc(100vh - 58px)!important}
.toast{bottom:150px!important}
.fondo i{animation:none!important}
#__cur{position:fixed;left:0;top:0;z-index:2147483600;pointer-events:none;opacity:0;transform:translate(760px,400px);transition:transform .85s cubic-bezier(.45,.05,.2,1),opacity .3s}
#__cur svg{display:block;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))}
#__cur i{position:absolute;left:-12px;top:-14px;width:34px;height:34px;border-radius:50%;border:3px solid #E8674A;opacity:0}
#__cur.clic i{animation:__onda .45s ease-out}
@keyframes __onda{from{opacity:.95;transform:scale(.3)}to{opacity:0;transform:scale(1.5)}}
#__tapa{position:fixed;inset:0;z-index:2147483500;background:radial-gradient(1100px 700px at 28% 18%,#27507a,#0B1626 72%);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;color:#F4EDE3;transition:opacity .6s;font-family:Montserrat,system-ui,sans-serif;text-align:center}
#__tapa.fuera{opacity:0;pointer-events:none}
#__tapa img{width:400px;filter:brightness(0) invert(1);margin-bottom:26px}
#__tapa h1{font:700 60px/1.05 Montserrat,system-ui,sans-serif;margin:0;letter-spacing:-.02em}
#__tapa p{font:500 24px/1.3 Montserrat,system-ui,sans-serif;margin:0;opacity:.85}
#__tapa em{font:italic 400 40px/1.2 Fraunces,Georgia,serif;color:#C6D9AE}
#__tapa small{font:600 14px/1 Montserrat,system-ui,sans-serif;letter-spacing:.14em;text-transform:uppercase;opacity:.6;margin-top:18px}
`;
window.__prepara=function(){
  window.fetch=function(u,o){var b=JSON.parse(o.body);return demoApi(b.accion,b.datos).then(function(r){return {ok:true,json:function(){return Promise.resolve(r)}}})};
  var st=document.createElement('style');st.textContent=CSS;document.head.appendChild(st);
  try{var cl=$('clave');cl.type='text';cl.autocomplete='off';cl.style.webkitTextSecurity='disc';cl.name='';}catch(e){}
  band=document.createElement('div');band.id='__band';band.innerHTML='<div class="t fuera"></div>';document.body.appendChild(band);
  cur=document.createElement('div');cur.id='__cur';cur.innerHTML='<i></i><svg width="28" height="28" viewBox="0 0 24 24"><path d="M5 3l14 8-6.2 1.6L9.6 19z" fill="#101C2E" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';document.body.appendChild(cur);
  tapa=document.createElement('div');tapa.id='__tapa';tapa.innerHTML='<img src="'+LOGO+'"><h1>Portal de Reseñas de Google</h1><p>Cómo funciona, en un minuto</p><small>Demostración con datos de ejemplo</small>';document.body.appendChild(tapa);
  return 1;
};
function punto(el,dx,dy){var r=el.getBoundingClientRect();return [r.left+(dx==null?r.width/2:dx),r.top+(dy==null?r.height/2:dy)]}
async function aLaVista(el){var c=$('detScroll');if(!c||!c.contains(el))return;var r=el.getBoundingClientRect(),cr=c.getBoundingClientRect();
  if(r.bottom>cr.bottom-24||r.top<cr.top+8){c.scrollTo({top:Math.max(0,c.scrollTop+(r.top-cr.top)-cr.height*0.3),behavior:'smooth'});await w(750)}}
async function ir(el,dx,dy,ms){await aLaVista(el);var p=punto(el,dx,dy);cur.style.transform='translate('+(p[0]-6)+'px,'+(p[1]-4)+'px)';await w(ms||880)}
async function clic(el,dx,dy){await ir(el,dx,dy);cur.classList.add('clic');await w(170);el.click();setTimeout(function(){cur.classList.remove('clic')},460);await w(330)}
async function teclea(el,txt,ms){el.focus();for(var i=0;i<txt.length;i++){el.value+=txt[i];el.dispatchEvent(new Event('input',{bubbles:true}));await w((ms||55)+Math.random()*35)}}
function rot(n,t){(window.__T=window.__T||[]).push([n,Date.now()]);var c=band.firstChild;c.classList.add('fuera');setTimeout(function(){c.innerHTML='<span class="n">'+n+'</span><span class="x"></span>';c.lastChild.textContent=t;c.classList.remove('fuera')},240)}
async function hasta(f,max){var t=Date.now();while(!f()){if(Date.now()-t>(max||9000))throw new Error('no llegó a tiempo');await w(80)}}
function ajusta(){var r=document.querySelector('.resumen'),g=$('grafica'),s=document.querySelector('.sedes');if(!r||!g)return;
  var h=150;while(r.scrollHeight>r.clientHeight+1&&h>102){h-=8;g.style.height=h+'px'}
  if(r.scrollHeight>r.clientHeight+1&&s)s.style.minHeight='132px';
  try{NUEVAS=false;pintarMeses()}catch(e){}}
window.__demo=async function(){try{
  await w(4200);tapa.classList.add('fuera');cur.style.opacity=1;await w(650);
  rot(1,'Se entra con un link: tu nombre y la clave del área.');
  await ir($('nombre'));await teclea($('nombre'),'Andrés',85);await w(250);
  await ir($('clave'));await teclea($('clave'),'CAL-DEMO01',60);await w(350);
  await clic($('bEntrar'));
  await hasta(function(){return !$('app').classList.contains('oculto')});await w(350);ajusta();await w(1300);
  rot(2,'Todo en una pantalla: resumen del periodo, lista de quejas y detalle.');
  await ir($('heroe'),170,120,950);await w(700);await ir($('lista'),190,150,950);await w(600);await ir($('detScroll'),360,230,950);await w(1000);
  rot(3,'A la izquierda: cuántas faltan por atender y cómo va cada mes y cada sede.');
  await clic(document.querySelectorAll('#grafica .col')[9]);await w(1700);
  var cs=document.querySelectorAll('#grafica .col');await clic(cs[cs.length-1]);await w(1000);
  rot(4,'Filtra por estado, estrellas o sede, o busca por nombre o folio.');
  await clic(document.querySelectorAll('.pest button')[2]);await w(900);
  await clic(document.querySelectorAll('#califs button')[2]);await w(1200);
  await clic(document.querySelectorAll('#califs button')[2]);await w(350);
  await ir($('fTxt'),90);await teclea($('fTxt'),'luis',110);await w(1400);
  $('fTxt').value='';$('fTxt').dispatchEvent(new Event('input',{bubbles:true}));await w(450);
  await clic(document.querySelectorAll('.pest button')[0]);await w(700);
  rot(5,'Cada queja trae la reseña, la respuesta que se dio en Google y su avance.');
  var filas=[].slice.call(document.querySelectorAll('.fila'));
  var f=filas.filter(function(x){return /Elena/.test(x.textContent)&&/Por atender/.test(x.textContent)})[0]||filas.filter(function(x){return /Por atender/.test(x.textContent)})[0]||filas[1];
  await clic(f,150,30);await w(900);
  var ci=document.querySelector('#detScroll .cita');if(ci){await ir(ci,220,24,900);await w(900)}
  var rs=document.querySelector('#detScroll .resp');if(rs){await ir(rs,260,40,900);await w(1100)}
  rot(6,'Asigna responsable y datos de contacto: se guarda solo.');
  await clic(document.querySelector('#detScroll .c-in button'));await w(1700);
  rot(7,'La bitácora es la memoria del caso: cada nota queda con nombre y hora, y la ve todo el equipo.');
  var ta=$('notaTxt');await ir(ta,120,22);await teclea(ta,'Llamé a la paciente y le ofrecí una disculpa. Reagendamos su sesión para el jueves.',30);await w(450);
  await clic($('notaBtn'));await w(2400);
  rot(8,'Cuando el caso queda resuelto, se marca como atendida.');
  await clic(document.querySelector('#detAccion .btn'));await w(2800);
  rot(9,'Con un clic pasas a la siguiente por atender.');
  var sg=[].slice.call(document.querySelectorAll('#detAccion button')).filter(function(x){return /Siguiente/.test(x.textContent)})[0];
  if(sg){await clic(sg);await w(1500)}
  rot(10,'Si alguien más del equipo guarda algo, aparece solo en tu pantalla.');
  var hl=$('hilo');if(hl){await ir(hl,200,20,900)}
  var ab=D.quejas[SEL],sv=DEMO_D.quejas.filter(function(x){return x.id===ab.id})[0];
  sv.notas=(sv.notas?sv.notas+'\n':'')+'['+ahoraSello()+' · Karla] Ya hablé con la sucursal: revisan su caso hoy mismo.';if(!sv.responsable)sv.responsable='Karla';DEMO_V+=2;
  await w(900);TECLA=0;latido();await w(3000);
  rot(11,'Modo día o noche. Funciona igual en compu y en celular.');
  await clic($('bTema'));await w(2600);
  cur.style.opacity=0;
  (window.__T=window.__T||[]).push(['fin',Date.now()]);tapa.innerHTML='<img src="'+LOGO+'"><em>Todos merecen vivir sin dolor.</em><p>Portal de Reseñas de Google · Equilibrio Total</p>';tapa.classList.remove('fuera');
  await w(3400);return 'ok';
}catch(e){return 'ERROR '+(e&&e.message)}};
})()
