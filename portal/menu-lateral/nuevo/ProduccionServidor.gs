// ===== Módulo Producción (agregado 2026-12-16) =====
// Lee ERP_PLANTA SOLO EN MODO LECTURA. Nunca escribe, crea, renombra ni borra hojas de ese archivo.
// Lo que el portal guarda (cambios de hora de montaje, reemplazos de material, configuración)
// va en un archivo propio: Portal_Produccion_Ajustes.json dentro de la carpeta PRODUCCION_DELTA_OIL.
var PROD_ERP_ID_='1WcvWOKyugZJMGyGAAVY98G55fGt_9s0-8r34rTaGkGk';
var PROD_FOLDER_ID_='1H1apUcX1-GHmz9cmndDYgfFNW4bwntx-';
var PROD_AJUSTES_FILE_='Portal_Produccion_Ajustes.json';
var PROD_HOJAS_=['REFERENCIAS','OPERARIOS','PROGRAMACION','PARADAS','REGISTRO_OPERARIOS','RAW_SIIGO'];
var PROD_ROLES_=['admin','control','analyst','gerencia','despachos','jefe_produccion','supervisor'];   // pueden ver
var PROD_ROLES_EDIT_=['admin','control'];                                // pueden cambiar el plan (A5)
var PROD_REGISTRO_FILE_='PRODUCCION_PORTAL_REGISTRO';                    // hoja propia: PLAN_DIARIO y LOG_PORTAL (no se toca ERP_PLANTA)
var PROD_DIAS_RES_=120;                                                  // A7: días de órdenes finalizadas que se mandan

(function(){
  if(typeof RPC_FUNCS_==='undefined')return;
  ['prodUi','prodDatos','prodGuardarMontaje','prodQuitarMontaje','prodGuardarReemplazo','prodQuitarReemplazo','prodGuardarCambiosOrden','prodGuardarPlanDia','prodPlanDia'].forEach(function(f){
    RPC_FUNCS_[f]=1;RPC_MODULE_[f]='produccion';
  });
})();

function prodRole_(){if(PROD_ROLES_.indexOf(CURRENT_ROLE_)<0)throw new Error('No tienes permiso para el módulo Producción.');}
function prodPuedeEditar_(){return PROD_ROLES_EDIT_.indexOf(CURRENT_ROLE_)>=0;}
function prodEdita_(){prodRole_();if(!prodPuedeEditar_())throw new Error('No tienes permiso para cambiar el plan de producción.');}

// HTML de la pestaña (archivo Produccion.html del proyecto).
function prodUi(){prodRole_();return HtmlService.createHtmlOutputFromFile('ProduccionMenu').getContent()+HtmlService.createHtmlOutputFromFile('Produccion').getContent();}

// Datos crudos de ERP_PLANTA (valores tal como se ven en la hoja) + ajustes del portal.
// Caché de 60 s para que varios usuarios en vivo no lean la hoja cada vez.
function prodDatos(forzar,desde){
  prodRole_();
  var tz='America/Bogota',now=new Date();
  var fuente='';if(forzar&&typeof forzar==='object'){desde=forzar.desde;fuente=forzar.fuente;forzar=forzar.forzar;}
  var K=fuente==='app'?'prodDatosApp_'+plantaVer_():'prodDatos',base=forzar?null:prodCacheGet_(K);
  if(!base){
    // Modo prueba: lo pesado (ERP_PLANTA y archivos de Drive) se guarda 3 min aparte; si solo cambió la app, se rehacen sus órdenes (~1 s).
    var erp=(fuente==='app'&&!forzar)?prodCacheGet_('prodErpParaApp'):null;
    if(!erp){
      var ss=SpreadsheetApp.openById(PROD_ERP_ID_),hojas0={},gid={};
    PROD_HOJAS_.forEach(function(n){
      var sh=ss.getSheetByName(n);if(!sh){hojas0[n]=[];return;}
      gid[n]=sh.getSheetId();
      // Cada fila lleva al final su número de fila real en la hoja (para "Abrir en la hoja").
      var v=sh.getDataRange().getDisplayValues().map(function(r,i){var o=r.slice();o.push(i+1);return o;});
      if(n==='RAW_SIIGO'){
        // Solo líneas 002 (PP) y 003 (producto terminado) para aligerar la respuesta.
        v=v.filter(function(r,i){if(i===0)return true;var l=String(r[2]||'').slice(0,3);return String(r[0]||'').indexOf('0021')===0&&(l==='002'||l==='003');});
      }
      hojas0[n]=v.filter(function(r,i){return i===0||r.slice(0,-1).some(function(x){return String(x).trim()!=='';});});
    });
      var raw='';try{var fRaw=prodArchivo_('RAW_SIIGO.json');if(fRaw)raw=fRaw.getLastUpdated().toISOString();}catch(e){}
      erp={hojas:hojas0,gid:gid,raw:raw};
      try{erp.empaque=prodEmpaque_();}catch(e){erp.empaque={error:String(e.message||e),filas:[]};}
      try{erp.maestro=prodJson_('PORTAL_PRODUCCION_MAESTROS.json');}catch(e){erp.maestro=null;}
      if(fuente==='app')prodCachePut_('prodErpParaApp',erp,180);
    }
    var hojas=fuente==='app'?JSON.parse(JSON.stringify(erp.hojas)):erp.hojas;
    if(fuente==='app')plantaComoErp_(hojas); // ?fuente=app: órdenes de la app en vez de ERP_PLANTA (no escribe en ERP_PLANTA)
    prodRecortar_(hojas,now);
    base={hojas:hojas,gid:erp.gid,erpId:PROD_ERP_ID_,siigoActualizado:erp.raw,leido:now.toISOString()};
    base.empaque=erp.empaque;base.maestro=erp.maestro;
    try{base.formulas=prodFormulas_(hojas);}catch(e){base.formulas={error:String(e.message||e)};}
    try{base.huella=Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,JSON.stringify([hojas,base.empaque,base.maestro,base.formulas]),Utilities.Charset.UTF_8));}catch(e){base.huella=base.leido;}
    if(fuente==='app')base.fuente='app';
    prodCachePut_(K,base,60);
  }
  var ahora={iso:now.toISOString(),fecha:Utilities.formatDate(now,tz,'yyyy-MM-dd'),min:Number(Utilities.formatDate(now,tz,'H'))*60+Number(Utilities.formatDate(now,tz,'m'))+Number(Utilities.formatDate(now,tz,'s'))/60};
  var aj=prodAjustesCache_(),ajVer=(aj.historial[0]||{}).en||'';
  // A7: si el cliente ya tiene esta misma lectura, no se manda todo otra vez.
  if(desde&&(desde===base.huella||desde===base.leido))return {sinCambios:true,leido:base.leido,huella:base.huella,siigoActualizado:base.siigoActualizado,ahora:ahora,ajustes:aj,ajVer:ajVer,puedeEditar:prodPuedeEditar_()};
  base.ajVer=ajVer;base.puedeEditar=prodPuedeEditar_();
  base.ahora=ahora;
  base.ajustes=aj;
  base.usuario=CURRENT_USER_;
  return base;
}

function prodCacheGet_(k){try{var c=CacheService.getScriptCache(),n=Number(c.get(k+'_n')||0);if(!n)return null;var keys=[];for(var i=0;i<n;i++)keys.push(k+'_'+i);var m=c.getAll(keys),s='';for(var j=0;j<n;j++){if(m[k+'_'+j]==null)return null;s+=m[k+'_'+j];}return JSON.parse(s);}catch(e){return null;}}
// A6: CacheService acepta hasta 100 KB por valor. 30.000 caracteres caben aunque todos sean de 3 bytes.
function prodCachePut_(k,o,seg){try{var s=JSON.stringify(o),c=CacheService.getScriptCache(),T=30000,parts={},n=Math.ceil(s.length/T);for(var i=0;i<n;i++)parts[k+'_'+i]=s.slice(i*T,(i+1)*T);parts[k+'_n']=String(n);c.putAll(parts,seg);}catch(e){console.warn('Caché de producción no guardada ('+k+'): '+(e&&e.message||e));}}
// A7: órdenes abiertas siempre; finalizadas solo de los últimos PROD_DIAS_RES_ días; paradas y registros solo de esas órdenes.
function prodFechaIso_(v){v=String(v||'').trim();var m=v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);if(m)return m[1]+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[3]).slice(-2);m=v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);if(m)return m[3]+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[1]).slice(-2);return '';}
function prodRecortar_(hojas,now){
  var P=hojas.PROGRAMACION||[];if(P.length<2)return;
  var h=P[0].map(function(x){return String(x).trim().toUpperCase();}),iE=h.indexOf('ESTATUS'),iF=h.indexOf('FECHA'),iFF=h.indexOf('FECHA_FIN'),iId=h.indexOf('ID_ORDEN');
  if(iE<0||iId<0)return;
  var lim=Utilities.formatDate(new Date(now.getTime()-PROD_DIAS_RES_*864e5),'America/Bogota','yyyy-MM-dd'),ids={};
  hojas.PROGRAMACION=[P[0]].concat(P.slice(1).filter(function(r){
    var fin=/FINAL/i.test(String(r[iE]||''));if(!fin){ids[r[iId]]=1;return true;}
    var f=prodFechaIso_(iFF>=0?r[iFF]:'')||prodFechaIso_(iF>=0?r[iF]:'');
    var ok=!f||f>=lim;if(ok)ids[r[iId]]=1;return ok;}));
  ['PARADAS','REGISTRO_OPERARIOS'].forEach(function(n){var X=hojas[n]||[];if(X.length<2)return;var hx=X[0].map(function(x){return String(x).trim().toUpperCase();}),io=hx.indexOf('ID_ORDEN');if(io<0)return;hojas[n]=[X[0]].concat(X.slice(1).filter(function(r){return ids[r[io]];}));});
}

// ----- Archivo propio del portal -----
function prodLeerAjustes_(){
  var folder=DriveApp.getFolderById(PROD_FOLDER_ID_),it=folder.getFilesByName(PROD_AJUSTES_FILE_),f=it.hasNext()?it.next():null,o=null;
  if(f){try{o=JSON.parse(f.getBlob().getDataAsString('UTF-8'));}catch(e){o=null;}}
  o=o||{};o.montajes=o.montajes||{};o.reemplazos=o.reemplazos||{};o.historial=o.historial||[];
  o.config=o.config||{};
  return {f:f,folder:folder,o:o};
}
function prodAjustesCache_(){var o=prodCacheGet_('prodAjustes');if(!o){o=prodLeerAjustes_().o;prodCachePut_('prodAjustes',o,300);}return o;}
function prodLock_(){var lock=LockService.getScriptLock();if(!lock.tryLock(20000))throw new Error('Otra persona está guardando, intenta de nuevo en unos segundos.');return lock;}
// Estados de PROGRAMACION (de la caché de prodDatos) para limpiar ajustes de órdenes que ya no están Programadas (C2).
function prodEstados_(){var b=prodCacheGet_('prodDatos');if(!b||!b.hojas||!b.hojas.PROGRAMACION)return null;var P=b.hojas.PROGRAMACION,h=P[0].map(function(x){return String(x).trim().toUpperCase();}),iE=h.indexOf('ESTATUS'),iId=h.indexOf('ID_ORDEN'),iH=h.indexOf('HERRAMIENTA'),o={},herr={};P.slice(1).forEach(function(r){o[r[iId]]=String(r[iE]||'');if(iH>=0&&r[iH])herr[String(r[iH]).trim().toUpperCase()]=1;});return {est:o,herr:herr};}
// mut(o,stamp) devuelve [{accion,orden,antes,despues}] o un texto.
function prodGuardarAjustes_(mut,accion){
  var lock=prodLock_();
  try{
    var a=prodLeerAjustes_(),o=a.o,stamp=Utilities.formatDate(new Date(),'America/Bogota','yyyy-MM-dd HH:mm:ss');
    var det=mut(o,stamp),evs=Array.isArray(det)?det:[{accion:accion,orden:'',antes:'',despues:det||''}];
    var E=prodEstados_();
    if(E){Object.keys(o.montajes).forEach(function(k){if(E.est[k]!=null&&!/^PROGRAMAD/i.test(E.est[k]))delete o.montajes[k];});Object.keys(o.reemplazos).forEach(function(k){if(E.est[k]!=null&&!/^PROGRAMAD/i.test(E.est[k]))delete o.reemplazos[k];});}
    evs.forEach(function(e){o.historial.unshift({en:stamp,por:CURRENT_USER_,accion:e.accion,orden:e.orden||'',detalle:e.despues||'',antes:e.antes||''});});
    o.historial=o.historial.slice(0,300);
    var s=JSON.stringify(o,null,1);
    if(a.f)a.f.setContent(s);else a.folder.createFile(PROD_AJUSTES_FILE_,s,'application/json');
    prodCachePut_('prodAjustes',o,300);
    try{prodLog_(stamp,evs);}catch(e){console.warn('LOG_PORTAL: '+(e&&e.message||e));}
    return o;
  }finally{lock.releaseLock();}
}
// ----- Hoja propia del portal: PLAN_DIARIO y LOG_PORTAL (archivo PRODUCCION_PORTAL_REGISTRO en la carpeta del módulo) -----
function prodRegistro_(){
  var id=PropertiesService.getScriptProperties().getProperty('PROD_REGISTRO_ID'),ss=null;
  if(id){try{ss=SpreadsheetApp.openById(id);}catch(e){ss=null;}}
  if(!ss){var f=prodArchivo_(PROD_REGISTRO_FILE_);
    if(f)ss=SpreadsheetApp.openById(f.getId());
    else{ss=SpreadsheetApp.create(PROD_REGISTRO_FILE_);var file=DriveApp.getFileById(ss.getId());DriveApp.getFolderById(PROD_FOLDER_ID_).addFile(file);try{DriveApp.getRootFolder().removeFile(file);}catch(e){}}
    PropertiesService.getScriptProperties().setProperty('PROD_REGISTRO_ID',ss.getId());}
  [['PLAN_DIARIO',['Fecha','Orden','Maquina','Inicio','Fin','Producto','Cantidad','Guardado_En','Guardado_Por']],['PLAN_DIARIO_APP',['Fecha','Orden','Maquina','Inicio','Fin','Producto','Cantidad','Guardado_En','Guardado_Por']],['LOG_PORTAL',['Fecha','Usuario','Accion','Orden','Antes','Despues']]].forEach(function(d){
    var sh=ss.getSheetByName(d[0]);if(!sh){sh=ss.insertSheet(d[0]);sh.getRange(1,1,1,d[1].length).setValues([d[1]]);sh.setFrozenRows(1);}});
  var s1=ss.getSheetByName('Hoja 1')||ss.getSheetByName('Sheet1');if(s1&&ss.getSheets().length>2)ss.deleteSheet(s1);
  return ss;
}
function prodLog_(stamp,evs){var sh=prodRegistro_().getSheetByName('LOG_PORTAL');var rows=evs.map(function(e){return [stamp,CURRENT_USER_,e.accion,e.orden||'',e.antes||'',e.despues||''];});if(rows.length)sh.getRange(sh.getLastRow()+1,1,rows.length,6).setValues(rows);}
// Guarda el plan del día una sola vez (lo manda el primer navegador que abre el módulo ese día).
function prodGuardarPlanDia(fecha,filas,fuente){
  prodRole_();fecha=prodTxt_(fecha,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(fecha))throw new Error('Fecha inválida.');
  var hoy=Utilities.formatDate(new Date(),'America/Bogota','yyyy-MM-dd');if(fecha!==hoy)return {guardado:false};
  if(!Array.isArray(filas))return {guardado:false};filas=filas.slice(0,400);
  var lock=prodLock_();
  try{
    var sh=prodRegistro_().getSheetByName(fuente==='app'?'PLAN_DIARIO_APP':'PLAN_DIARIO'),n=sh.getLastRow();
    if(n>1){var f=sh.getRange(Math.max(2,n-400),1,Math.min(n-1,401),1).getDisplayValues();for(var i=0;i<f.length;i++)if(prodFechaIso_(f[i][0])===fecha||f[i][0]===fecha)return {guardado:false,ya:true};}
    var stamp=Utilities.formatDate(new Date(),'America/Bogota','yyyy-MM-dd HH:mm:ss');
    var rows=filas.map(function(r){return ["'"+fecha,prodTxt_(r[0],40),prodTxt_(r[1],30),Math.round(Number(r[2])||0),Math.round(Number(r[3])||0),prodTxt_(r[4],120),Number(r[5])||0,stamp,CURRENT_USER_];});
    if(rows.length)sh.getRange(n+1,1,rows.length,9).setValues(rows);
    return {guardado:true,filas:rows.length};
  }finally{lock.releaseLock();}
}
// Plan guardado de un día: [[orden, máquina, inicio, fin]] en minutos del día.
function prodPlanDia(fecha,fuente){
  prodRole_();fecha=prodTxt_(fecha,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(fecha))throw new Error('Fecha inválida.');
  var ck='prodPlan_'+(fuente==='app'?'app_':'')+fecha,c=prodCacheGet_(ck);if(c)return c;
  var sh=prodRegistro_().getSheetByName(fuente==='app'?'PLAN_DIARIO_APP':'PLAN_DIARIO'),n=sh.getLastRow(),out=[];
  if(n>1)sh.getRange(2,1,n-1,5).getDisplayValues().forEach(function(r){if(prodFechaIso_(r[0])===fecha||String(r[0]).replace(/^'/,'')===fecha)out.push([r[1],r[2],Number(String(r[3]).replace(/\D/g,''))||0,Number(String(r[4]).replace(/\D/g,''))||0]);});
  prodCachePut_(ck,out,fecha<Utilities.formatDate(new Date(),'America/Bogota','yyyy-MM-dd')?21600:120);
  return out;
}
function prodTxt_(v,max){return String(v==null?'':v).replace(/[\u0000-\u001f]/g,' ').trim().slice(0,max||120);}
function prodIdOrden_(v){v=prodTxt_(v,40);if(!/^[A-Za-z0-9_-]{3,40}$/.test(v))throw new Error('Orden inválida.');return v;}

// M4: validaciones de lo que llega del navegador.
function prodValidarMontaje_(fecha,hora,herramienta){
  fecha=prodTxt_(fecha,10);hora=prodTxt_(hora,5);herramienta=prodTxt_(herramienta,30).toUpperCase();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(fecha))throw new Error('Fecha inválida.');
  var tz='America/Bogota',hoy=new Date(),ayer=Utilities.formatDate(new Date(hoy.getTime()-864e5),tz,'yyyy-MM-dd'),tope=Utilities.formatDate(new Date(hoy.getTime()+30*864e5),tz,'yyyy-MM-dd');
  if(fecha<ayer||fecha>tope)throw new Error('La fecha debe estar entre ayer y los próximos 30 días.');
  if(!/^\d{2}:\d{2}$/.test(hora)||+hora.slice(0,2)>23||+hora.slice(3)>59)throw new Error('Hora inválida.');
  var E=prodEstados_();if(herramienta&&E&&Object.keys(E.herr).length&&!E.herr[herramienta])throw new Error('La máquina '+herramienta+' no existe en PROGRAMACION.');
  return {fecha:fecha,hora:hora,herramienta:herramienta};
}
function prodValidarReemplazo_(material,alternativa,nota){
  material=prodTxt_(material,20);alternativa=prodTxt_(alternativa,120);nota=prodTxt_(nota,200);
  if(!/^(PP|\d{13})$/.test(material))throw new Error('Material inválido.');
  if(!alternativa)throw new Error('Falta la alternativa.');
  if(material!=='PP'&&!/^\d{13}$/.test(alternativa))throw new Error('La alternativa debe ser un código de 13 dígitos.');
  // La alternativa tiene que existir en el inventario que ve el portal.
  var b=prodCacheGet_('prodDatos');
  if(b){var ok=false,A=alternativa.toUpperCase();
    if(material==='PP'){(b.hojas.RAW_SIIGO||[]).forEach(function(r){if(String(r[3]||'').toUpperCase().indexOf(A)>=0||String(r[2]||'').toUpperCase().indexOf(A)>=0)ok=true;});((b.empaque||{}).filas||[]).forEach(function(r){if(String(r[2]).toUpperCase()===A)ok=true;});}
    else{((b.empaque||{}).filas||[]).forEach(function(r){if(r[1]===alternativa)ok=true;});(b.hojas.RAW_SIIGO||[]).forEach(function(r){if(prodCod13_(r[2])===alternativa)ok=true;});}
    if(!ok)throw new Error('La alternativa no está en el inventario.');}
  return {material:material,alternativa:alternativa,nota:nota};
}
// Cambia la hora de montaje (y opcionalmente la máquina) de una orden. Solo en el portal.
function prodGuardarMontaje(orden,fecha,hora,herramienta){return prodGuardarCambiosOrden(orden,{montaje:{fecha:fecha,hora:hora,herramienta:herramienta}});}
function prodQuitarMontaje(orden){return prodGuardarCambiosOrden(orden,{montaje:'quitar'});}
function prodGuardarReemplazo(orden,material,alternativa,nota){return prodGuardarCambiosOrden(orden,{reemplazos:[{material:material,alternativa:alternativa,nota:nota}]});}
function prodQuitarReemplazo(orden,material){return prodGuardarCambiosOrden(orden,{reemplazos:[{material:material,quitar:true}]});}
// A8: montaje y reemplazos de una orden en una sola escritura (todo o nada).
function prodGuardarCambiosOrden(orden,cambios){
  prodEdita_();orden=prodIdOrden_(orden);cambios=cambios||{};
  var mon=null,quitarMon=cambios.montaje==='quitar',rs=[];
  if(cambios.montaje&&!quitarMon)mon=prodValidarMontaje_(cambios.montaje.fecha,cambios.montaje.hora,cambios.montaje.herramienta);
  (cambios.reemplazos||[]).slice(0,20).forEach(function(r){if(r&&r.quitar)rs.push({material:prodTxt_(r.material,20),quitar:true});else rs.push(prodValidarReemplazo_(r&&r.material,r&&r.alternativa,r&&r.nota));});
  if(!mon&&!quitarMon&&!rs.length)throw new Error('No hay cambios para guardar.');
  return prodGuardarAjustes_(function(o,stamp){
    var ev=[];
    if(mon||quitarMon){var prev=o.montajes[orden],antes=prev?prev.fecha+' '+prev.hora+(prev.herramienta?' en '+prev.herramienta:''):'';
      if(quitarMon){delete o.montajes[orden];ev.push({accion:'Quitar cambio de hora',orden:orden,antes:antes,despues:''});}
      else{o.montajes[orden]={fecha:mon.fecha,hora:mon.hora,herramienta:mon.herramienta,por:CURRENT_USER_,en:stamp};ev.push({accion:'Cambio de hora de montaje',orden:orden,antes:antes,despues:mon.fecha+' '+mon.hora+(mon.herramienta?' en '+mon.herramienta:'')});}}
    rs.forEach(function(r){var cur=(o.reemplazos[orden]||{})[r.material],antes=cur?cur.alternativa:'';
      if(r.quitar){if(o.reemplazos[orden]){delete o.reemplazos[orden][r.material];if(!Object.keys(o.reemplazos[orden]).length)delete o.reemplazos[orden];}ev.push({accion:'Quitar reemplazo',orden:orden,antes:r.material+' → '+antes,despues:''});}
      else{o.reemplazos[orden]=o.reemplazos[orden]||{};o.reemplazos[orden][r.material]={alternativa:r.alternativa,nota:r.nota,por:CURRENT_USER_,en:stamp};ev.push({accion:'Reemplazo de material',orden:orden,antes:antes?r.material+' → '+antes:'',despues:r.material+' → '+r.alternativa});}});
    return ev;
  },'Cambios de la orden');
}

// ----- Empaque, PP de bodegas 11/62, fórmulas y maestro (archivos de la carpeta PRODUCCION_DELTA_OIL) -----
// Se comparte la carpeta solo durante la ejecución en curso.
var PROD_CARPETA_MEM_=null;
function prodArchivo_(nombre){
  if(!PROD_CARPETA_MEM_)PROD_CARPETA_MEM_=DriveApp.getFolderById(PROD_FOLDER_ID_);
  var it=PROD_CARPETA_MEM_.getFilesByName(nombre);return it.hasNext()?it.next():null;
}
function prodVersionArchivo_(f){return f.getId()+'_'+f.getLastUpdated().getTime();}
function prodJson_(nombre){
  var f=prodArchivo_(nombre);if(!f)return null;
  var k='prodJson_'+prodVersionArchivo_(f),dato=prodCacheGet_(k);
  if(dato)return dato;
  dato=JSON.parse(f.getBlob().getDataAsString('UTF-8').replace(/^\ufeff/,''));
  prodCachePut_(k,dato,1800);return dato;
}
function prodCod13_(v){var d=String(v==null?'':v).replace(/\.0+$/,'').replace(/\D/g,'');return d?('0000000000000'+d).slice(-13):'';}
// INV_EMPAQUE_PP.json: bodegas 1 (empaque), 11 (PP) y 62 (PP de grasas). Se reduce a [bodega, código, descripción, saldo, unidad].
function prodEmpaque_(){
  var f=prodArchivo_('INV_EMPAQUE_PP.json');if(!f)return {filas:[],actualizado:''};
  var k='prodEmpaque_'+prodVersionArchivo_(f),previo=prodCacheGet_(k);if(previo)return previo;
  var o=JSON.parse(f.getBlob().getDataAsString('UTF-8').replace(/^\ufeff/,'')),h=(o.encabezado||[]).map(function(x){return String(x).toUpperCase();});
  var iB=h.indexOf('BODEGA'),iR=h.indexOf('REFERENCIA'),iD=h.indexOf('DESCRIPCION'),iS=h.indexOf('SALDO PRODUCTO'),iU=h.indexOf('UNIDAD');
  var filas=(o.filas||[]).map(function(r){return [String(r[iB]||'').slice(0,4),prodCod13_(r[iR]),String(r[iD]||'').trim(),Number(String(r[iS]==null?'':r[iS]).replace(/,/g,''))||0,String(r[iU]||'').trim()];}).filter(function(r){return r[1];});
  var resultado={filas:filas,generado:o.generado||'',actualizado:f.getLastUpdated().toISOString()};
  prodCachePut_(k,resultado,1800);return resultado;
}
// FORMULAS_PRODUCTOS.csv (GETKIT): un solo nivel, producto terminado → PP + empaque. Solo de los productos con órdenes abiertas.
function prodFormulas_(hojas){
  var f=prodArchivo_('FORMULAS_PRODUCTOS.csv');if(!f)return {};
  var ck='prodFormulas_'+prodVersionArchivo_(f),all=prodCacheGet_(ck);
  if(!all){
    var rows=Utilities.parseCsv(f.getBlob().getDataAsString('UTF-8').replace(/^\ufeff/,'')),h=rows[0].map(function(x){return String(x).trim();}),ix=function(n){return h.indexOf(n);};
    var cP=ix('codigo_producto'),cM=ix('codigo_material'),dM=ix('descripcion_material'),gM=ix('grupo_material'),uM=ix('unidad_material'),qM=ix('cantidad');
    all={};rows.slice(1).forEach(function(r){var p=prodCod13_(r[cP]);if(p.slice(0,3)!=='003')return;(all[p]=all[p]||[]).push([prodCod13_(r[cM]),String(r[dM]||'').trim(),String(r[gM]||'').trim(),String(r[uM]||'').trim(),Number(r[qM])||0]);});
    all._actualizado=f.getLastUpdated().toISOString();
    prodCachePut_(ck,all,21600);
  }
  // Sugerido: también las fórmulas de los productos por debajo del mínimo (mitad de Stock_Mensual).
  var bajos=prodBajoMinimo_(hojas);
  // Códigos de los productos con órdenes abiertas (PROGRAMACION.ID_Ref guarda el nombre; se cruza con REFERENCIAS).
  var ref={},R=hojas.REFERENCIAS||[],P=hojas.PROGRAMACION||[],norm=function(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim();};
  var rh=(R[0]||[]).map(norm),ri=rh.indexOf('ID_REF'),rn=rh.indexOf('NOMBRE_PRODUCTO');
  R.slice(1).forEach(function(r){ref[norm(r[rn])]=prodCod13_(r[ri]);});
  var ph=(P[0]||[]).map(norm),pp=ph.indexOf('ID_REF'),pe=ph.indexOf('ESTATUS'),out={_actualizado:all._actualizado};
  P.slice(1).forEach(function(r){if(/FINAL/.test(norm(r[pe])))return;var c=ref[norm(r[pp])];if(c&&all[c])out[c]=all[c];});
  bajos.forEach(function(c){if(all[c])out[c]=all[c];});
  return out;
}
// Códigos con saldo de bodega 21 menor que la mitad de Stock_Mensual. Los que no llegan de SIIGO cuentan como cero.
function prodBajoMinimo_(hojas){
  var R=hojas.REFERENCIAS||[],I=hojas.RAW_SIIGO||[],hR=(R[0]||[]).map(function(x){return String(x).trim().toUpperCase();}),hI=(I[0]||[]).map(function(x){return String(x).trim().toUpperCase();});
  var iC=hR.indexOf('ID_REF'),iM=hR.indexOf('STOCK_MENSUAL'),iR=hI.indexOf('REFERENCIA'),iS=hI.indexOf('SALDO PRODUCTO'),s={};if(iC<0||iM<0||iR<0||iS<0)return [];
  I.slice(1).forEach(function(r){var c=prodCod13_(r[iR]);if(c)s[c]=(s[c]||0)+(Number(String(r[iS]||'').replace(/,/g,''))||0);});
  return R.slice(1).filter(function(r){var m=Number(String(r[iM]||'').replace(/\./g,'').replace(',','.'))||0;return m>0&&(s[prodCod13_(r[iC])]||0)<Math.round(m/2);}).map(function(r){return prodCod13_(r[iC]);});
}
