// Actualización de la app (0.6.1+). Lógica pura arriba (se prueba en node), control abajo.
(function(raiz){
'use strict';
var REPO='https://github.com/RicardoPl-deltaoil/app-produccion/releases/';
// URL exacta que también exigen 0.5.0 y 0.6.0: no cambiarla.
var LATEST=REPO+'latest/download/produccion-delta-oil.apk';
function apkUrl(v){return REPO+'download/v'+v+'/produccion-delta-oil.apk';}
function vnum(v){return String(v||'0').split('.').map(Number).reduce(function(a,n){return a*1000+(n||0);},0);}
var SEMVER=/^\d{1,3}\.\d{1,3}\.\d{1,3}$/;

// Decide qué hacer con version.json. local = {version, nativo, plugin}
// accion: 'nada' | 'manual' (sin plugin: solo enlace) | 'auto' (bajar en segundo plano)
function evaluar(v,local){
  var no=function(m){return {accion:'nada',motivo:m};};
  if(!v||typeof v!=='object')return no('sin datos');
  if(!SEMVER.test(String(v.apk||'')))return no('versión inválida');
  if(v.url!==LATEST)return no('url no oficial');
  if(v.canal!=null&&v.canal!=='estable')return no('otro canal');
  if(!(vnum(v.apk)>vnum(local.version)))return no('al día');
  if(!local.nativo)return no('no es la app');
  var oficial=apkUrl(v.apk);
  if(v.apkUrl!=null&&v.apkUrl!==oficial)return no('apkUrl no oficial');
  var sha=(v.sha256==null?'':String(v.sha256).toLowerCase());
  if(sha&&!/^[0-9a-f]{64}$/.test(sha))return no('sha256 inválido');
  var r={version:v.apk,url:oficial,manual:LATEST,sha256:sha,
    obligatoria:!!(v.minima&&SEMVER.test(String(v.minima))&&vnum(local.version)<vnum(v.minima))};
  r.accion=local.plugin?'auto':'manual';
  return r;
}
// Espera entre reintentos de descarga: 30 s, 1, 2, 4… hasta 30 min.
function espera(intentos){return Math.min(1800000,30000*Math.pow(2,Math.max(0,intentos)));}
// Momento seguro para instalar sin toque: nada abierto, nada por enviar, app en segundo plano
// o sin tocar 5 min.
function momentoSeguro(e){
  return !!(e&&e.listo&&e.permiso&&!e.formulario&&!e.modal&&e.pendientes===0&&!e.enviando&&e.quietoMs>=300000);
}
var Logica={LATEST:LATEST,apkUrl:apkUrl,evaluar:evaluar,espera:espera,momentoSeguro:momentoSeguro,vnum:vnum};
if(typeof module==='object'&&module.exports){module.exports=Logica;return;}

// ---------- Control en el celular ----------
// opciones: version, versionJson (URL), estado() → {formulario,modal,pendientes,enviando},
//           enviar() → Promise (sincroniza pendientes), barra(html|null), toast(msg)
function crear(o){
  var C=raiz.Capacitor,P=C&&C.Plugins&&C.Plugins.Actualizador;
  var nativo=!!(C&&C.isNativePlatform&&C.isNativePlatform());
  var s={info:null,plan:null,listo:null,bajando:false,intentos:0,reintento:0,ultima:0,
    pct:null,error:'',confirmar:false,oculto:false,toque:Date.now()};
  function esc(t){return String(t).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function pintar(){
    var p=s.plan;
    if(!p||p.accion==='nada'||(s.oculto&&!p.obligatoria)){o.barra(null);return;}
    var v=esc(p.version),man='<a class="lnk" href="'+esc(p.manual)+'" target="_blank" rel="noopener">Descargar a mano</a>';
    var luego=p.obligatoria?'':'<button class="btn" data-upd="luego">Luego</button>';
    if(p.accion==='manual'){o.barra('<span>Hay versión '+v+'.</span> '+man+luego);return;}
    if(s.listo===p.version){
      var txt=s.confirmar?'Android pide confirmar la versión '+v+'.':'Versión '+v+' lista.';
      o.barra('<span>'+txt+'</span><button class="btn pri" data-upd="instalar">Instalar</button>'+luego);return;
    }
    if(s.bajando){o.barra('<span>Bajando versión '+v+(s.pct!=null?' · '+s.pct+'%':'')+'…</span>');return;}
    if(s.error){o.barra('<span>No se pudo bajar la '+v+'. Reintento solo.</span> '+man+luego);return;}
    o.barra(null);
  }
  function bajar(){
    var p=s.plan;
    if(!p||p.accion!=='auto'||s.bajando||s.listo===p.version||!navigator.onLine)return;
    clearTimeout(s.reintento);s.bajando=true;s.pct=null;pintar();
    P.descargar({url:p.url,version:p.version,sha256:p.sha256}).then(function(){
      s.bajando=false;s.listo=p.version;s.intentos=0;s.error='';pintar();
    },function(e){
      s.bajando=false;s.error=(e&&e.message)||'error';s.intentos++;pintar();
      s.reintento=setTimeout(bajar,espera(s.intentos-1));
    });
  }
  function revisar(forzar){
    if(!nativo||!o.versionJson||!navigator.onLine)return;
    if(!forzar&&Date.now()-s.ultima<60000)return;
    s.ultima=Date.now();
    fetch(o.versionJson+'?t='+Date.now(),{cache:'no-store'}).then(function(r){return r.json();}).then(function(v){
      var p=evaluar(v,{version:o.version,nativo:nativo,plugin:!!P});
      if(p.accion==='nada'){
        s.plan=null;s.listo=null;pintar();
        if(P&&p.motivo==='al día')P.limpiar().catch(function(){});
        return;
      }
      if(!s.plan||s.plan.version!==p.version){s.listo=null;s.intentos=0;s.error='';s.confirmar=false;}
      s.plan=p;pintar();bajar();
    }).catch(function(){});
  }
  function quieto(){return Date.now()-s.toque;}
  // Instalación sin toque (Android 12+): solo en momento seguro y con permiso ya dado.
  function auto(){
    var p=s.plan;if(!P||!p||s.listo!==p.version||s.confirmar)return;
    var e=o.estado();
    var ok=momentoSeguro({listo:true,permiso:!!(s.info&&s.info.puedeInstalar),formulario:e.formulario,
      modal:e.modal,pendientes:e.pendientes,enviando:e.enviando,quietoMs:document.hidden?1e9:quieto()});
    if(!ok)return;
    P.instalar({version:p.version,sha256:p.sha256,modo:'auto'}).catch(function(){});
  }
  function instalar(){
    var p=s.plan;if(!P||!p)return;
    var e=o.estado();
    if(e.formulario&&!confirm('Tienes un formulario sin guardar. Si instalas ahora se pierde. ¿Instalar?'))return;
    var seguir=function(){
      P.instalar({version:p.version,sha256:p.sha256,modo:'usuario'}).then(function(r){
        if(r&&r.permiso)o.toast('Permite "Instalar apps" para Producción y vuelve.');
      },function(err){s.listo=null;s.error=(err&&err.message)||'error';o.toast('No se pudo instalar: '+s.error);pintar();bajar();});
    };
    if(e.pendientes>0){
      o.toast('Enviando pendientes antes de instalar…');
      Promise.race([o.enviar(),new Promise(function(r){setTimeout(r,8000);})]).then(function(){
        var e2=o.estado();
        if(e2.pendientes>0&&!confirm('Quedan '+e2.pendientes+' cambios por enviar. Se guardan en el celular y se envían después. ¿Instalar?'))return;
        seguir();
      });
    }else seguir();
  }
  function leerInfo(){if(!P)return Promise.resolve();return P.info().then(function(i){s.info=i;},function(){});}
  if(P){
    P.addListener('progreso',function(d){if(d&&d.total>0){s.pct=Math.floor(100*d.bajado/d.total);pintar();}});
    P.addListener('instalacion',function(d){
      if(!d)return;
      if(d.estado==='confirmar'){s.confirmar=true;pintar();}
      else if(d.estado==='fallo'){s.confirmar=false;o.toast('La instalación no se completó. Puedes tocar Instalar.');pintar();}
    });
  }
  document.addEventListener('click',function(ev){
    s.toque=Date.now();
    var b=ev.target.closest&&ev.target.closest('[data-upd]');if(!b)return;
    if(b.dataset.upd==='luego'){s.oculto=true;pintar();}
    else if(b.dataset.upd==='instalar')instalar();
  },true);
  ['input','keydown','touchstart'].forEach(function(t){document.addEventListener(t,function(){s.toque=Date.now();},{capture:true,passive:true});});
  window.addEventListener('online',function(){revisar(true);});
  document.addEventListener('visibilitychange',function(){
    if(document.hidden){auto();return;}
    s.oculto=false;leerInfo().then(function(){revisar(false);pintar();});
  });
  setInterval(function(){revisar(true);},1800000);
  setInterval(auto,30000);
  leerInfo().then(function(){revisar(true);});
  return {revisar:revisar,estado:function(){return s;}};
}
raiz.Actualizador={crear:crear,Logica:Logica};
})(typeof window!=='undefined'?window:this);
