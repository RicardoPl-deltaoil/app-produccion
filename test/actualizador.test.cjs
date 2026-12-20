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
  const base={listo:true,permiso:true,formulario:false,modal:false,pendientes:0,enviando:false,quietoMs:1e9};
  assert.equal(U.momentoSeguro(base),true);
  for(const [k,v] of [['listo',false],['permiso',false],['formulario',true],['modal',true],['pendientes',1],['enviando',true],['quietoMs',1000]])
    assert.equal(U.momentoSeguro({...base,[k]:v}),false,k);
});

test('version.json: compatible con 0.5.0/0.6.0 y sin anunciar lo no publicado',()=>{
  const v=JSON.parse(fs.readFileSync(R('version.json'),'utf8'));
  const pkg=require('../package.json').version;
  assert.equal(v.url,LATEST,'la url exacta la exigen 0.5.0 y 0.6.0');
  assert.equal(v.canal,'estable');
  assert.ok(U.vnum(v.apk)<=U.vnum(pkg),'version.json no puede anunciar una versión que este código no tiene');
  assert.ok(U.vnum(v.apk)<U.vnum(pkg)||v.sha256,'activar la versión de esta rama se hace con el flujo "Activar actualización"');
  // La condición tal cual de 0.5.0/0.6.0:
  const viejo=(x,ver)=>!!(x&&x.apk&&U.vnum(x.apk)>U.vnum(ver)&&x.url===LATEST);
  assert.equal(viejo(v,'0.6.0'),false,'hoy no se anuncia nada a 0.6.0');
  assert.equal(viejo({...v,apk:pkg},'0.6.0'),true,'al activar, 0.6.0 y 0.5.0 sí la ven');
  assert.equal(viejo({...v,apk:pkg},'0.5.0'),true);
  assert.equal(U.evaluar({...v,apk:pkg},{version:pkg,nativo:true,plugin:true}).accion,'nada');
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
function entorno(v,{puede=true}={}){
  const ev={},doc={hidden:false,addEventListener:(t,f)=>{(ev['d'+t]=ev['d'+t]||[]).push(f);}};
  const llamadas=[];let barra=null;
  const P={info:async()=>({puedeInstalar:puede}),descargar:async a=>{llamadas.push(['descargar',a]);return {};},
    instalar:async a=>{llamadas.push(['instalar',a]);return {};},limpiar:async()=>{llamadas.push(['limpiar']);},
    addListener:(t,f)=>{ev['p'+t]=f;}};
  const w={Capacitor:{isNativePlatform:()=>true,Plugins:{Actualizador:P}},addEventListener:(t,f)=>{ev['w'+t]=f;}};
  const ctx={window:w,document:doc,navigator:{onLine:true},fetch:async()=>({json:async()=>v}),
    setTimeout:()=>0,clearTimeout:()=>{},setInterval:()=>0,Date,Math,Promise,String,confirm:()=>true};
  w.window=w;vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(R('www/actualizador.js'),'utf8').replace(/\}\)\(typeof window[^\n]*$/m,'})(window);'),ctx);
  const est={formulario:false,modal:false,pendientes:0,enviando:false};
  const c=w.Actualizador.crear({version:'0.6.1',versionJson:'https://x/version.json',estado:()=>est,
    enviar:async()=>{},barra:h=>{barra=h;},toast:()=>{}});
  const espera=()=>new Promise(r=>setImmediate(r));
  return {c,ev,doc,est,llamadas,barra:()=>barra,espera};
}
test('control: baja solo, avisa, e instala sin toque solo con la app oculta y sin pendientes',async()=>{
  const e=entorno({apk:'0.6.2',url:LATEST,canal:'estable'});
  for(let i=0;i<6;i++)await e.espera();
  assert.equal(e.llamadas[0][0],'descargar');
  assert.equal(e.llamadas[0][1].url,U.apkUrl('0.6.2'));
  assert.match(e.barra(),/lista/);
  e.est.pendientes=2;e.doc.hidden=true;e.ev.dvisibilitychange.forEach(f=>f());await e.espera();
  assert.equal(e.llamadas.filter(x=>x[0]==='instalar').length,0,'con pendientes no instala');
  e.est.pendientes=0;e.est.formulario=true;e.ev.dvisibilitychange.forEach(f=>f());await e.espera();
  assert.equal(e.llamadas.filter(x=>x[0]==='instalar').length,0,'con formulario no instala');
  e.est.formulario=false;e.ev.dvisibilitychange.forEach(f=>f());await e.espera();
  const ins=e.llamadas.filter(x=>x[0]==='instalar');
  assert.equal(ins.length,1);assert.equal(ins[0][1].modo,'auto');
  e.ev.pinstalacion({estado:'confirmar'});
  assert.match(e.barra(),/confirmar/);
});
test('control: sin permiso de fuente no intenta sin toque; al día limpia',async()=>{
  const e=entorno({apk:'0.6.2',url:LATEST},{puede:false});
  for(let i=0;i<6;i++)await e.espera();
  e.doc.hidden=true;e.ev.dvisibilitychange.forEach(f=>f());await e.espera();
  assert.equal(e.llamadas.filter(x=>x[0]==='instalar').length,0);
  const f=entorno({apk:'0.6.1',url:LATEST});
  for(let i=0;i<6;i++)await f.espera();
  assert.deepEqual(f.llamadas,[['limpiar']]);assert.equal(f.barra(),null);
});
