const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('fs'),path=require('path'),os=require('os'),vm=require('vm');
const U=require('../www/actualizador.js');
const R=p=>path.join(__dirname,'..',p);
const LATEST='https://github.com/RicardoPl-deltaoil/app-produccion/releases/latest/download/produccion-delta-oil.apk';
const local={version:'0.6.1',nativo:true,plugin:true};

test('evaluar: solo estable, url oficial y versión mayor',()=>{
  const ok=U.evaluar({apk:'0.6.2',url:LATEST,canal:'estable'},local);
  assert.equal(ok.accion,'auto');
  assert.equal(ok.url,'https://github.com/RicardoPl-deltaoil/app-produccion/releases/download/v0.6.2/produccion-delta-oil.apk');
  assert.equal(ok.obligatoria,false);
  assert.equal(U.evaluar({apk:'0.6.1',url:LATEST},local).accion,'nada');
  assert.equal(U.evaluar({apk:'0.5.0',url:LATEST},local).accion,'nada');
  assert.equal(U.evaluar({apk:'0.6.2',url:'https://otro/x.apk'},local).accion,'nada');
  assert.equal(U.evaluar({apk:'0.6.2',url:LATEST,canal:'beta'},local).accion,'nada');
  assert.equal(U.evaluar({apk:'0.6.2',url:LATEST,apkUrl:'https://otro/x.apk'},local).accion,'nada');
  assert.equal(U.evaluar({apk:'0.6.2',url:LATEST,sha256:'zz'},local).accion,'nada');
  assert.equal(U.evaluar({apk:'0.6.2-beta',url:LATEST},local).accion,'nada');
  assert.equal(U.evaluar({apk:'0.6.2',url:LATEST},{...local,nativo:false}).accion,'nada');
  assert.equal(U.evaluar({apk:'0.6.2',url:LATEST},{...local,plugin:false}).accion,'manual');
  assert.equal(U.evaluar(null,local).accion,'nada');
  assert.equal(U.evaluar({apk:'0.7.0',url:LATEST,minima:'0.7.0'},local).obligatoria,true);
  assert.equal(U.evaluar({apk:'0.7.0',url:LATEST,minima:'0.6.0'},local).obligatoria,false);
  const sha='a'.repeat(64);
  assert.equal(U.evaluar({apk:'0.6.2',url:LATEST,sha256:sha.toUpperCase()},local).sha256,sha);
});

test('reintentos con espera creciente y tope',()=>{
  assert.equal(U.espera(0),30000);assert.equal(U.espera(1),60000);
  assert.equal(U.espera(20),1800000);
});

test('instalación sin toque solo en momento seguro',()=>{
  const base={listo:true,permiso:true,sdk:31,oculta:true,formulario:false,modal:false,pendientes:0,enviando:false,
    pospuesta:false,instalando:false,intentada:false};
  assert.equal(U.momentoSeguro(base),true);
  for(const [k,v] of [['listo',false],['permiso',false],['sdk',30],['oculta',false],['formulario',true],['modal',true],
    ['pendientes',1],['enviando',true],['pospuesta',true],['instalando',true],['intentada',true]])
    assert.equal(U.momentoSeguro({...base,[k]:v}),false,k);
});

test('acceso "actualización automática" junto a la versión',()=>{
  assert.equal(U.textoAuto(null),null);
  assert.deepEqual(U.textoAuto({puedeInstalar:false,sdk:34}),{on:false,txt:'Activar actualización automática'});
  assert.equal(U.textoAuto({puedeInstalar:false,sdk:34},true).on,false);
  assert.match(U.textoAuto({puedeInstalar:false,sdk:34},true).txt,/Falta confirmar/);
  for(const i of [{puedeInstalar:true,sdk:34},{puedeInstalar:true,sdk:30}])
    assert.equal(U.textoAuto(i).txt,'Actualización habilitada · Android puede pedir confirmación');
  const ahora=1e12;
  assert.equal(U.pospuesta({version:'0.6.2',hasta:ahora+1},'0.6.2',ahora),true);
  assert.equal(U.pospuesta({version:'0.6.2',hasta:ahora+1},'0.6.3',ahora),false);
  assert.equal(U.pospuesta({version:'0.6.2',hasta:ahora-1},'0.6.2',ahora),false);
});

// La condición tal cual de 0.5.0/0.6.0:
const viejo=(x,ver)=>!!(x&&x.apk&&U.vnum(x.apk)>U.vnum(ver)&&x.url===LATEST);
const leer=f=>JSON.parse(fs.readFileSync(R(f),'utf8'));
function invariantes(v,pkg,nombre){
  assert.equal(v.url,LATEST,nombre+': la url exacta la exigen 0.5.0 y 0.6.0');
  assert.equal(v.canal,'estable',nombre);
  assert.match(v.apk,/^\d+\.\d+\.\d+$/,nombre);
  assert.ok(U.vnum(v.apk)<=U.vnum(pkg),nombre+': no anuncia una versión que este código no tiene');
  if(U.vnum(v.apk)===U.vnum(pkg)){
    // Activada: la escribió "Activar actualización" con el APK publicado.
    assert.equal(v.apkUrl,U.apkUrl(v.apk),nombre);
    assert.match(v.sha256,/^[0-9a-f]{64}$/,nombre);
    assert.ok(Number.isInteger(v.versionCode)&&v.versionCode>10000,nombre);
  }
}
test('version.json actual cumple las reglas (antes o después de activar)',()=>{
  invariantes(leer('version.json'),require('../package.json').version,'version.json');
});
test('fixtures antes y después de activar 0.6.1',()=>{
  const antes=leer('test/fixtures/version-antes.json'),despues=leer('test/fixtures/version-despues.json');
  invariantes(antes,'0.6.1','antes');invariantes(despues,'0.6.1','después');
  // Antes: nadie ve aviso. Después: 0.5.0 y 0.6.0 ven su aviso de siempre; 0.6.1 no se ofrece a sí misma.
  assert.equal(viejo(antes,'0.6.0'),false);assert.equal(viejo(antes,'0.5.0'),false);
  assert.equal(viejo(despues,'0.6.0'),true);assert.equal(viejo(despues,'0.5.0'),true);
  const yo={version:'0.6.1',nativo:true,plugin:true};
  assert.equal(U.evaluar(antes,yo).accion,'nada');assert.equal(U.evaluar(despues,yo).accion,'nada');
  // Una 0.6.2 futura sobre el mismo formato sí se baja sola.
  const p=U.evaluar({...despues,apk:'0.6.2',apkUrl:U.apkUrl('0.6.2')},yo);
  assert.equal(p.accion,'auto');assert.equal(p.sha256,despues.sha256);
});

test('versiones iguales en package.json, lock y config.js',()=>{
  const pkg=require('../package.json').version;
  assert.equal(require('../package-lock.json').version,pkg);
  assert.match(fs.readFileSync(R('www/config.js'),'utf8'),new RegExp("VERSION:'"+pkg.replace(/\./g,'\\.')+"'"));
});

test('index carga el actualizador antes de app.js y app.js ya no bloquea',()=>{
  const h=fs.readFileSync(R('www/index.html'),'utf8');
  assert.ok(h.indexOf('actualizador.js')>0&&h.indexOf('actualizador.js')<h.indexOf('app.js'));
  assert.match(h,/id="upd"/);
  const a=fs.readFileSync(R('www/app.js'),'utf8');
  assert.doesNotMatch(a,/Actualiza la app para continuar/);
  assert.match(a,/Actualizador\.crear/);
  new vm.Script(a);
});

test('plugin nativo: origen fijo, firma, paquete, versión y PackageInstaller',()=>{
  const j=fs.readFileSync(R('android-nativo/ActualizadorPlugin.java'),'utf8');
  for(const t of ['@CapacitorPlugin(name = "Actualizador")','releases/download/','getPackageArchiveInfo','packageName.equals',
    'codigo(nueva) <= codigo(actual)','fa.equals(fn)','USER_ACTION_NOT_REQUIRED','STATUS_PENDING_USER_ACTION',
    'ACTION_MANAGE_UNKNOWN_APP_SOURCES','application/vnd.android.package-archive','RECEIVER_NOT_EXPORTED','FLAG_MUTABLE'])
    assert.ok(j.includes(t),t);
  // El permiso de fuente solo se abre cuando el usuario toca (modo "usuario").
  assert.match(j,/if \(!usuario\) \{ r\.put\("necesitaPermiso", true\)/);
});

test('integración en el proyecto Android generado',()=>{
  const {integrar}=require('../scripts/integrar-android.cjs');
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'cap-'));
  const m=path.join(d,'app/src/main'),j=path.join(m,'java/co/deltaoil/produccion');
  fs.mkdirSync(j,{recursive:true});fs.mkdirSync(path.join(m,'res/xml'),{recursive:true});
  fs.writeFileSync(path.join(j,'MainActivity.java'),'package co.deltaoil.produccion;\n\nimport android.os.Bundle;\nimport androidx.activity.EdgeToEdge;\nimport com.getcapacitor.BridgeActivity;\n\npublic class MainActivity extends BridgeActivity {\n\n    @Override\n    protected void onCreate(Bundle savedInstanceState) {\n        super.onCreate(savedInstanceState);\n        EdgeToEdge.enable(this);\n    }\n}\n');
  fs.writeFileSync(path.join(m,'AndroidManifest.xml'),'<manifest>\n<application>\n<provider android:name="androidx.core.content.FileProvider" android:authorities="${applicationId}.fileprovider"/>\n</application>\n<uses-permission android:name="android.permission.INTERNET" />\n</manifest>\n');
  fs.writeFileSync(path.join(m,'res/xml/file_paths.xml'),'<paths>\n    <external-path name="my_images" path="." />\n</paths>\n');
  integrar(d);integrar(d);
  const a=fs.readFileSync(path.join(j,'MainActivity.java'),'utf8');
  assert.equal(a.split('registerPlugin(ActualizadorPlugin.class)').length,2);
  assert.ok(a.indexOf('registerPlugin')<a.indexOf('super.onCreate'));
  assert.ok(fs.existsSync(path.join(j,'ActualizadorPlugin.java')));
  const man=fs.readFileSync(path.join(m,'AndroidManifest.xml'),'utf8');
  assert.equal(man.split('REQUEST_INSTALL_PACKAGES').length,2);
  assert.equal(man.split('UPDATE_PACKAGES_WITHOUT_USER_ACTION').length,2);
  assert.match(fs.readFileSync(path.join(m,'res/xml/file_paths.xml'),'utf8'),/<cache-path/);
  fs.rmSync(d,{recursive:true,force:true});
});

// Simulación del control con un Capacitor falso.
function entorno(v,{puede=true,sdk=34,sesion=true,descargar=null}={}){
  const ev={},doc={hidden:false,addEventListener:(t,f)=>{(ev['d'+t]=ev['d'+t]||[]).push(f);},querySelectorAll:()=>marcas};
  const marcas=[{h:'',innerHTML:'',getAttribute(){return this.h;},setAttribute(_,x){this.h=x;}}];
  const llamadas=[];let barra=null;const ls={};
  const info={puedeInstalar:puede,sdk};
  const P={info:async()=>({...info}),descargar:async a=>{llamadas.push(['descargar',a]);return descargar?descargar(a):{};},
    instalar:async a=>{llamadas.push(['instalar',a]);return sesion?{sesion:true}:{necesitaUsuario:true};},
    permiso:async()=>{llamadas.push(['permiso']);return {puedeInstalar:false,abierto:true};},
    limpiar:async()=>{llamadas.push(['limpiar']);},addListener:(t,f)=>{ev['p'+t]=f;}};
  const w={Capacitor:{isNativePlatform:()=>true,Plugins:{Actualizador:P}},addEventListener:(t,f)=>{ev['w'+t]=f;}};
  const ctx={window:w,document:doc,navigator:{onLine:true},fetch:async()=>({json:async()=>ctx.v}),v,
    localStorage:{getItem:k=>ls[k]??null,setItem:(k,x)=>{ls[k]=String(x);}},
    setTimeout:()=>0,clearTimeout:()=>{},setInterval:()=>0,Date,Math,Promise,String,JSON,confirm:()=>true};
  w.window=w;vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(R('www/actualizador.js'),'utf8').replace(/\}\)\(typeof window[^\n]*$/m,'})(window);'),ctx);
  const est={formulario:false,modal:false,pendientes:0,enviando:false};
  const c=w.Actualizador.crear({version:'0.6.1',versionJson:'https://x/version.json',estado:()=>est,
    enviar:async()=>{},barra:h=>{barra=h;},toast:()=>{}});
  const espera=async(n=6)=>{for(let i=0;i<n;i++)await new Promise(r=>setImmediate(r));};
  const ocultar=async(h=true)=>{doc.hidden=h;ev.dvisibilitychange.forEach(f=>f());await espera();};
  const tocar=async a=>{ev.dclick.forEach(f=>f({target:{closest:()=>({getAttribute:()=>a})},preventDefault(){}}));await espera();};
  const inst=()=>llamadas.filter(x=>x[0]==='instalar');
  return {c,ctx,ev,doc,est,llamadas,info,marcas,ls,barra:()=>barra,espera,ocultar,tocar,inst};
}
const NUEVA={apk:'0.6.2',url:LATEST,canal:'estable'};
test('control: baja solo e instala sin toque solo oculta, sin formulario ni pendientes, una vez',async()=>{
  const e=entorno(NUEVA);await e.espera();
  assert.equal(e.llamadas[0][0],'descargar');
  assert.equal(e.llamadas[0][1].url,U.apkUrl('0.6.2'));
  assert.match(e.barra(),/lista/);
  assert.equal(e.inst().length,0,'visible no instala');
  e.est.pendientes=2;await e.ocultar();
  assert.equal(e.inst().length,0,'con pendientes no instala');
  e.est.pendientes=0;e.est.formulario=true;await e.ocultar(false);await e.ocultar();
  assert.equal(e.inst().length,0,'con formulario no instala');
  e.est.formulario=false;await e.ocultar(false);await e.ocultar();
  assert.equal(e.inst().length,1);assert.equal(e.inst()[0][1].modo,'auto');
  await e.ocultar(false);await e.ocultar();
  assert.equal(e.inst().length,1,'no repite mientras está en curso');
  e.ev.pinstalacion({estado:'cancelada',version:'0.6.2'});
  await e.ocultar(false);await e.ocultar();
  assert.equal(e.inst().length,1,'tras cancelar no reintenta solo');
  await e.ocultar(false);await e.tocar('instalar');
  assert.equal(e.inst().length,2);assert.equal(e.inst()[1][1].modo,'usuario');
  await e.tocar('instalar');
  assert.equal(e.inst().length,2,'dos toques no abren dos instalaciones');
});
test('control: confirmación de otra versión se ignora; la de esta muestra Instalar',async()=>{
  const e=entorno(NUEVA);await e.espera();await e.ocultar();
  e.ev.pinstalacion({estado:'confirmar',version:'0.6.0'});
  assert.doesNotMatch(e.barra(),/confirmar/);
  e.ev.pinstalacion({estado:'confirmar',version:'0.6.2'});
  assert.match(e.barra(),/confirmar/);
  await e.ocultar(false);await e.ocultar();
  assert.equal(e.inst().length,1,'con confirmación pendiente no lanza otra sesión');
});
test('control: Luego pospone de verdad (no instala al ocultar)',async()=>{
  const e=entorno(NUEVA);await e.espera();
  await e.tocar('luego');
  assert.equal(e.barra(),null);
  assert.match(e.ls.prod_upd_pospuesta,/0\.6\.2/);
  await e.ocultar();await e.ocultar(false);await e.ocultar();
  assert.equal(e.inst().length,0);
});
test('control: Android <12 no intenta sin toque; sin permiso tampoco',async()=>{
  const a=entorno(NUEVA,{sdk:30});await a.espera();await a.ocultar();await a.ocultar(false);await a.ocultar();
  assert.equal(a.inst().length,0);assert.match(a.barra(),/Instalar/);
  const b=entorno(NUEVA,{puede:false});await b.espera();await b.ocultar();
  assert.equal(b.inst().length,0);assert.equal(b.llamadas.filter(x=>x[0]==='permiso').length,0,'no pide permiso solo');
});
test('control: activar desde junto a la versión solo al tocar, e indica el estado',async()=>{
  const e=entorno({apk:'0.6.1',url:LATEST},{puede:false});await e.espera();
  assert.match(e.marcas[0].innerHTML,/Activar actualización automática/);
  assert.equal(e.llamadas.filter(x=>x[0]==='permiso').length,0);
  await e.tocar('permiso');
  assert.equal(e.llamadas.filter(x=>x[0]==='permiso').length,1);
  await e.ocultar(true);await e.ocultar(false);
  assert.match(e.marcas[0].innerHTML,/Falta confirmar/);
  e.info.puedeInstalar=true;await e.ocultar(true);await e.ocultar(false);
  assert.match(e.marcas[0].innerHTML,/Actualización habilitada · Android puede pedir confirmación/);
});
test('control: al día limpia y no muestra barra',async()=>{
  const f=entorno({apk:'0.6.1',url:LATEST});await f.espera();
  assert.deepEqual(f.llamadas,[['limpiar']]);assert.equal(f.barra(),null);
});
test('control: si cambia el anuncio mientras baja, al terminar sigue con la nueva',async()=>{
  let soltar;const lenta=new Promise(r=>{soltar=r;});
  const e=entorno(NUEVA,{descargar:a=>a.version==='0.6.2'?lenta:{}});await e.espera();
  e.ctx.v={apk:'0.6.3',url:LATEST,canal:'estable'};e.c.revisar(true);await e.espera();
  assert.equal(e.llamadas.filter(x=>x[0]==='descargar').length,1,'no lanza dos descargas a la vez');
  soltar({});await e.espera();
  const d=e.llamadas.filter(x=>x[0]==='descargar');
  assert.equal(d.length,2);assert.equal(d[1][1].version,'0.6.3');
  assert.match(e.barra(),/0\.6\.3 lista/);
});
test('app: barra bajo el modal, se oculta al editar y no instala sola con edición',()=>{
  const css=fs.readFileSync(R('www/planta.css'),'utf8'),a=fs.readFileSync(R('www/app.js'),'utf8');
  const z=sel=>Number((css.match(new RegExp('\\'+sel+'\\{[^}]*z-index:(\\d+)'))||[])[1]);
  assert.ok(z('.upd')<z('.modal'),'la barra queda bajo el modal');
  assert.match(css,/body\.con-upd #app\{padding-bottom/);
  const f=a.slice(a.indexOf('function editando'),a.indexOf('let updHtml'));
  for(const t of ['st.sucia','st.clave',"st.tab==='nueva'",'ses()?.token','INPUT|TEXTAREA|SELECT'])assert.ok(f.includes(t),t);
  assert.match(a,/const ver=!!updHtml&&\$\('modal'\)\.hidden&&!editando\(\)/);
  assert.match(a,/estado:\(\)=>\(\{formulario:editando\(\)/);
});
