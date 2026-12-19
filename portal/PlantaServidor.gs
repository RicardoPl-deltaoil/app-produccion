// ===== App de producción (APK) · órdenes de envasado =====
// Agregado 2026-12-18. Usa el mismo ingreso del portal (usuario y contraseña).
// Guarda en la hoja propia PRODUCCION_PORTAL_REGISTRO (pestañas APP_ORDENES y APP_EVENTOS).
// ERP_PLANTA no se toca.
//
// Roles de planta (PortalConfig): jefe_produccion, supervisor, almacenista, envasado, calidad.
// admin y control actúan como jefe de producción.
//
// Flujo de una orden:
//   Programada → En proceso ⇄ Pausada → En calidad → Cerrada      (Anulada: solo si estaba Programada)
//   Material de empaque: Pendiente → Por aprobar → Listo           (el jefe puede devolver a Pendiente)
//   Envasado puede iniciar aunque el material no esté Listo.

var PLANTA_ROLES_={jefe_produccion:1,supervisor:1,almacenista:1,envasado:1,calidad:1};
var PLANTA_JEFES_={jefe_produccion:1,supervisor:1,admin:1,control:1};
var PLANTA_ESTADOS_ACTIVOS_={'Programada':1,'En proceso':1,'Pausada':1};
// Grupos de la línea 001 que son material de empaque: envases, cajas, etiquetas, tapas, otros.
var PLANTA_GRUPOS_EMPAQUE_={'0004':1,'0005':1,'0006':1,'0007':1,'0009':1};
var PLANTA_COLS_=['id','numero','estado','material','codigo','producto','plan','asignados','fechaProgramada','creadoPor','creadoEn','actualizadoEn','hechas','aprobadas','rechazadas','json'];
var PLANTA_EV_COLS_=['fecha','usuario','rol','orden','accion','k','detalle'];
var PLANTA_DIAS_CERRADAS_=3;

// Funciones que la APK puede llamar (doPost con app:'produccion').
// Funciones del portal web que los roles de planta también pueden usar.
var PLANTA_PORTAL_FUNCS_={getUserRole:1,getPlataformaInfo:1,getBrand:1,plantaLiberadas:1};
var PLANTA_API_FUNCS_={plantaInicio:1,plantaInventario:1,plantaCatalogo:1,plantaEmpaqueProducto:1,plantaCrearOrden:1,plantaAccion:1};
(function(){
  Object.keys(PLANTA_API_FUNCS_).forEach(function(f){RPC_FUNCS_[f]=1;RPC_MODULE_[f]='produccion';});
  RPC_FUNCS_.plantaLiberadas=1; // jefe de despachos (portal)
})();

// ---------- lógica pura (sin Google): se prueba en node ----------
function plantaEsJefe_(rol){return !!PLANTA_JEFES_[rol];}
function plantaAplicar_(rol,usuario,orden,accion,d,ahora){
  d=d||{};ahora=ahora||Date.now();
  function exigir(ok,msg){if(!ok)throw new Error(msg||'No tienes permiso para esta acción o la orden no está en ese paso.');}
  function texto(v,max,opcional){v=String(v==null?'':v).replace(/[\u0000-\u001f]/g,' ').trim();if(opcional&&!v)return '';exigir(v&&v.length<=(max||200),'Revisa los campos de texto.');return v;}
  function cantidad(n,min){n=Number(n);exigir(isFinite(n)&&Math.floor(n)===n&&n>=(min||0)&&n<=999999,'Cantidad inválida.');return n;}
  var jefe=plantaEsJefe_(rol),a=orden?JSON.parse(JSON.stringify(orden)):{},activa=!!PLANTA_ESTADOS_ACTIVOS_[a.estado];
  var mia=rol==='envasado'&&(a.asignados||[]).indexOf(usuario)>=0;
  var detalle={};
  switch(accion){
    case 'crear':
      exigir(jefe&&!orden);
      var asig=(Array.isArray(d.asignados)?d.asignados:[d.asignados]).map(function(x){return String(x||'').trim().toLowerCase();}).filter(String);
      exigir(asig.length>0&&asig.length<=10,'Asigna al menos un envasador.');
      a={id:texto(d.id,40),numero:texto(d.numero,30),codigo:texto(d.codigo,20),producto:texto(d.producto,160),plan:cantidad(d.plan,1),
        asignados:asig,fechaProgramada:texto(d.fechaProgramada,10,true),nota:texto(d.nota,300,true),
        estado:'Programada',material:'Pendiente',empaque:Array.isArray(d.empaque)?d.empaque.slice(0,40):[],
        agenda:[],pausas:[],creadoPor:usuario,creadoEn:new Date(ahora).toISOString()};
      break;
    case 'enviar_aprobacion': // almacén: material de empaque alistado
      exigir(rol==='almacenista'&&activa&&a.material==='Pendiente');
      a.material='Por aprobar';a.alistado={por:usuario,en:new Date(ahora).toISOString(),nota:texto(d.nota,300,true),
        items:(Array.isArray(d.items)?d.items:[]).slice(0,40).map(function(x){return {codigo:texto(x.codigo,20),entregado:cantidad(x.entregado,0)};})};
      break;
    case 'aceptar_material':
      exigir(jefe&&activa&&a.material==='Por aprobar');a.material='Listo';a.materialAceptado={por:usuario,en:new Date(ahora).toISOString()};break;
    case 'devolver_material':
      exigir(jefe&&activa&&a.material==='Por aprobar');a.material='Pendiente';a.devolucion={por:usuario,en:new Date(ahora).toISOString(),motivo:texto(d.motivo,200)};detalle.motivo=a.devolucion.motivo;break;
    case 'programar_pausa':
      var ini=Number(d.inicio);exigir(jefe&&activa&&isFinite(ini)&&ini>ahora-60000,'Revisa la fecha de la pausa.');
      a.agenda=(a.agenda||[]).concat({inicio:new Date(ini).toISOString(),minutos:cantidad(d.minutos,1),motivo:texto(d.motivo,200),por:usuario});detalle=a.agenda[a.agenda.length-1];break;
    case 'reasignar':
      exigir(jefe&&activa);var nuevos=(Array.isArray(d.asignados)?d.asignados:[]).map(function(x){return String(x||'').trim().toLowerCase();}).filter(String);
      exigir(nuevos.length>0&&nuevos.length<=10,'Asigna al menos un envasador.');detalle={antes:a.asignados,despues:nuevos};a.asignados=nuevos;break;
    case 'anular':
      exigir(jefe&&a.estado==='Programada');a.estado='Anulada';a.anulada={por:usuario,en:new Date(ahora).toISOString(),motivo:texto(d.motivo,200)};break;
    case 'iniciar':
      exigir(mia&&a.estado==='Programada');a.estado='En proceso';a.inicio=new Date(ahora).toISOString();a.iniciadaPor=usuario;a.inicioSinMaterial=a.material!=='Listo';break;
    case 'pausar': // pausa no programada
      exigir(mia&&a.estado==='En proceso');a.estado='Pausada';a.pausa={inicio:new Date(ahora).toISOString(),motivo:texto(d.motivo,200),por:usuario};detalle.motivo=a.pausa.motivo;break;
    case 'reanudar':
      exigir(mia&&a.estado==='Pausada');a.pausas=(a.pausas||[]).concat({inicio:a.pausa.inicio,fin:new Date(ahora).toISOString(),motivo:a.pausa.motivo,por:a.pausa.por,programada:false});delete a.pausa;a.estado='En proceso';break;
    case 'cerrar': // enviar a calidad, aunque no esté completa
      exigir(mia&&(a.estado==='En proceso'||a.estado==='Pausada'));
      if(a.pausa){a.pausas=(a.pausas||[]).concat({inicio:a.pausa.inicio,fin:new Date(ahora).toISOString(),motivo:a.pausa.motivo,por:a.pausa.por,programada:false});delete a.pausa;}
      a.hechas=cantidad(d.hechas,0);a.fin=new Date(ahora).toISOString();a.cerradaPor=usuario;a.notaCierre=texto(d.nota,300,true);a.incompleta=a.hechas<a.plan;a.estado='En calidad';
      exigir(!a.incompleta||a.notaCierre,'Escribe por qué la orden queda incompleta.');
      detalle={hechas:a.hechas,plan:a.plan};break;
    case 'dictamen': // calidad: aprobación total o parcial
      exigir(rol==='calidad'&&a.estado==='En calidad');
      a.aprobadas=cantidad(d.aprobadas,0);exigir(a.aprobadas<=a.hechas,'Las aprobadas no pueden superar lo envasado ('+a.hechas+').');
      a.rechazadas=a.hechas-a.aprobadas;a.motivoRechazo=texto(d.motivo,300,true);
      exigir(!a.rechazadas||a.motivoRechazo,'Escribe el motivo de las unidades rechazadas.');
      a.dictamen={por:usuario,en:new Date(ahora).toISOString()};a.estado='Cerrada';a.liberadaDespachos=a.aprobadas>0;
      detalle={aprobadas:a.aprobadas,rechazadas:a.rechazadas};break;
    default:throw new Error('Acción desconocida.');
  }
  a.actualizadoEn=new Date(ahora).toISOString();
  return {orden:a,detalle:detalle};
}
// Qué ve cada rol. Almacén solo ve el material de empaque.
function plantaVisible_(rol,usuario,o,ahora){
  var reciente=Date.parse(o.actualizadoEn||o.creadoEn)>(ahora||Date.now())-PLANTA_DIAS_CERRADAS_*86400000;
  var activa=!!PLANTA_ESTADOS_ACTIVOS_[o.estado];
  if(plantaEsJefe_(rol))return activa||o.estado==='En calidad'||reciente;
  if(rol==='envasado')return (o.asignados||[]).indexOf(usuario)>=0&&(activa||(o.estado==='En calidad'&&reciente));
  if(rol==='almacenista')return activa&&(o.material!=='Listo'||reciente);
  if(rol==='calidad')return o.estado==='En calidad'||(o.estado==='Cerrada'&&reciente);
  return false;
}
function plantaRecortar_(rol,o){
  if(rol!=='almacenista')return o;
  return {id:o.id,numero:o.numero,estado:o.estado,material:o.material,producto:o.producto,codigo:o.codigo,plan:o.plan,fechaProgramada:o.fechaProgramada,empaque:o.empaque,alistado:o.alistado,devolucion:o.devolucion,actualizadoEn:o.actualizadoEn};
}
// Empaque requerido = fórmula (un nivel) × unidades. saldos: {codigo13: saldo en bodega 0001}.
function plantaCalcEmpaque_(componentes,plan,saldos){
  return (componentes||[]).filter(function(c){return String(c[0]).slice(0,3)==='001'&&PLANTA_GRUPOS_EMPAQUE_[String(c[0]).slice(3,7)];})
    .map(function(c){var req=Math.round(c[4]*plan*1000)/1000;return {codigo:c[0],descripcion:c[1],unidad:c[3],porUnidad:c[4],requerido:req,saldo:saldos&&saldos[c[0]]!=null?saldos[c[0]]:null};});
}

// ---------- servidor ----------
function plantaRol_(){if(!PLANTA_ROLES_[CURRENT_ROLE_]&&!PLANTA_JEFES_[CURRENT_ROLE_])throw new Error('No tienes permiso para la app de producción.');return CURRENT_ROLE_;}
function plantaJefe_(){plantaRol_();if(!plantaEsJefe_(CURRENT_ROLE_))throw new Error('Solo jefe de producción o supervisor.');}
function plantaHoja_(nombre){
  var ss=prodRegistro_(),cols=nombre==='APP_ORDENES'?PLANTA_COLS_:PLANTA_EV_COLS_,sh=ss.getSheetByName(nombre);
  if(!sh){sh=ss.insertSheet(nombre);sh.getRange(1,1,1,cols.length).setValues([cols]);sh.setFrozenRows(1);}
  return sh;
}
function plantaLeer_(){
  var sh=plantaHoja_('APP_ORDENES'),n=sh.getLastRow();if(n<2)return [];
  return sh.getRange(2,PLANTA_COLS_.length,n-1,1).getValues().map(function(r,i){var o=JSON.parse(r[0]);o._fila=i+2;return o;});
}
function plantaFila_(o){
  return PLANTA_COLS_.map(function(c){
    if(c==='json'){var x=JSON.parse(JSON.stringify(o));delete x._fila;return JSON.stringify(x);}
    if(c==='asignados')return (o.asignados||[]).join(', ');
    var v=o[c];return v==null?'':(typeof v==='string'&&/^[=+\-@]/.test(v)?"'"+v:v);
  });
}
function plantaGuardar_(o){
  var sh=plantaHoja_('APP_ORDENES'),fila=plantaFila_(o);
  if(o._fila)sh.getRange(o._fila,1,1,fila.length).setValues([fila]);else sh.appendRow(fila);
}
function plantaEvento_(o,accion,k,detalle){
  plantaHoja_('APP_EVENTOS').appendRow([new Date().toISOString(),CURRENT_USER_,CURRENT_ROLE_,o.id,accion,k||'',JSON.stringify(detalle||{}).slice(0,2000)]);
}
function plantaYaHecho_(k){
  if(!k)return false;var sh=plantaHoja_('APP_EVENTOS'),n=sh.getLastRow();if(n<2)return false;
  return !!sh.getRange(2,6,n-1,1).createTextFinder(String(k)).matchEntireCell(true).findNext();
}
function plantaNumero_(){
  var p=authProps_(),dia=Utilities.formatDate(new Date(),'America/Bogota','yyMMdd'),c=JSON.parse(p.getProperty('PLANTA_CONSEC')||'{}');
  c={d:dia,n:c.d===dia?(c.n||0)+1:1};p.setProperty('PLANTA_CONSEC',JSON.stringify(c));
  return 'OE-'+dia+'-'+('0'+c.n).slice(-2);
}
function plantaUsuariosRol_(rol){
  var all=authProps_().getProperties();
  return Object.keys(all).filter(function(k){return k.indexOf('USER_')===0;}).map(function(k){var r=JSON.parse(all[k]);return r.active&&r.role===rol?k.slice(5):null;}).filter(String).sort();
}
function plantaInicio(){
  var rol=plantaRol_(),ahora=Date.now();
  var ordenes=plantaLeer_().filter(function(o){return plantaVisible_(rol,CURRENT_USER_,o,ahora);}).map(function(o){delete o._fila;return plantaRecortar_(rol,o);})
    .sort(function(a,b){return String(b.creadoEn||'').localeCompare(String(a.creadoEn||''));});
  var out={usuario:CURRENT_USER_,rol:rol,jefe:plantaEsJefe_(rol),ordenes:ordenes,hora:new Date(ahora).toISOString()};
  if(out.jefe)out.envasadores=plantaUsuariosRol_('envasado');
  return out;
}
// Inventario real de bodega 21 (RAW_SIIGO.json): [código, descripción, saldo, unidad].
function plantaInventario(){
  plantaJefe_();
  var inv=prodJson_('RAW_SIIGO.json');if(!inv)throw new Error('Sin inventario de bodega 21.');
  var filas=(inv.filas||[]).filter(function(r){return /^0*21(?:\s|$)/.test(String(r[0]).trim());}).map(function(r){return [prodCod13_(r[5]),String(r[6]||'').trim(),r[9],r[10]];});
  return {fecha:inv.generado||'',filas:filas};
}
// Productos terminados con fórmula (para montar órdenes): [código, nombre, saldo bodega 21].
function plantaCatalogo(){
  plantaJefe_();
  var f=prodArchivo_('FORMULAS_PRODUCTOS.csv');if(!f)throw new Error('No está FORMULAS_PRODUCTOS.csv en Drive.');
  var k='plantaCat_'+prodVersionArchivo_(f),hit=prodCacheGet_(k);if(hit)return hit;
  var rows=Utilities.parseCsv(f.getBlob().getDataAsString('UTF-8').replace(/^\ufeff/,'')),h=rows[0].map(function(x){return String(x).trim().toLowerCase();});
  var cP=h.indexOf('codigo_producto'),dP=h.indexOf('descripcion_producto'),vistos={},nombres={};
  try{plantaInventario().filas.forEach(function(r){nombres[r[0]]=[r[1],r[2]];});}catch(e){}
  var out=[];rows.slice(1).forEach(function(r){var c=prodCod13_(r[cP]);if(c.slice(0,3)!=='003'||vistos[c])return;vistos[c]=1;var n=nombres[c]||[];out.push([c,String((dP>=0&&r[dP])||n[0]||c).trim(),n[1]==null?'':n[1]]);});
  out.sort(function(a,b){return a[1].localeCompare(b[1]);});
  var res={productos:out,actualizado:f.getLastUpdated().toISOString()};prodCachePut_(k,res,1800);return res;
}
function plantaEmpaqueProducto(p){
  plantaJefe_();p=p||{};var cod=prodCod13_(p.codigo),plan=Math.max(1,Math.floor(Number(p.plan)||1));
  var f=prodArchivo_('FORMULAS_PRODUCTOS.csv');if(!f)return [];
  var rows=Utilities.parseCsv(f.getBlob().getDataAsString('UTF-8').replace(/^\ufeff/,'')),h=rows[0].map(function(x){return String(x).trim().toLowerCase();}),ix=function(n){return h.indexOf(n);};
  var comp=rows.slice(1).filter(function(r){return prodCod13_(r[ix('codigo_producto')])===cod;}).map(function(r){return [prodCod13_(r[ix('codigo_material')]),String(r[ix('descripcion_material')]||'').trim(),'',String(r[ix('unidad_material')]||'').trim(),Number(r[ix('cantidad')])||0];});
  var saldos={};prodEmpaque_().filas.forEach(function(r){if(r[0]==='0001')saldos[r[1]]=(saldos[r[1]]||0)+r[3];});
  return plantaCalcEmpaque_(comp,plan,saldos);
}
function plantaCrearOrden(p){
  plantaJefe_();p=p||{};
  var env=plantaUsuariosRol_('envasado');(Array.isArray(p.asignados)?p.asignados:[]).forEach(function(u){if(env.indexOf(String(u).toLowerCase())<0)throw new Error('El usuario '+u+' no es envasador activo.');});
  var lock=prodLock_();
  try{
    if(plantaYaHecho_(p.k)){var ya=plantaLeer_().filter(function(o){return o.id===p.id;})[0];if(ya){delete ya._fila;return ya;}}
    var empaque=[];try{empaque=plantaEmpaqueProducto({codigo:p.codigo,plan:p.plan});}catch(e){}
    var d=JSON.parse(JSON.stringify(p));d.id=String(p.id||Utilities.getUuid()).slice(0,40);d.numero=plantaNumero_();d.empaque=empaque;
    var r=plantaAplicar_(CURRENT_ROLE_,CURRENT_USER_,null,'crear',d,Date.now());
    plantaGuardar_(r.orden);plantaEvento_(r.orden,'crear',p.k,{plan:r.orden.plan,asignados:r.orden.asignados});
    return r.orden;
  }finally{lock.releaseLock();}
}
function plantaAccion(p){
  var rol=plantaRol_();p=p||{};var acc=String(p.accion||'');if(acc==='crear')throw new Error('Usa crear orden.');
  var lock=prodLock_();
  try{
    var o=plantaLeer_().filter(function(x){return x.id===String(p.id||'');})[0];if(!o)throw new Error('No existe la orden.');
    if(plantaYaHecho_(p.k)){delete o._fila;return plantaRecortar_(rol,o);}
    if(acc==='reasignar'){var env=plantaUsuariosRol_('envasado');(p.asignados||[]).forEach(function(u){if(env.indexOf(String(u).toLowerCase())<0)throw new Error('El usuario '+u+' no es envasador activo.');});}
    var fila=o._fila,r=plantaAplicar_(rol,CURRENT_USER_,o,acc,p,Date.now());r.orden._fila=fila;
    plantaGuardar_(r.orden);plantaEvento_(r.orden,acc,p.k,r.detalle);
    delete r.orden._fila;return plantaRecortar_(rol,r.orden);
  }finally{lock.releaseLock();}
}
// Para el jefe de despachos: lo que calidad aprobó en los últimos días.
function plantaLiberadas(dias){
  if(['admin','control','despachos','gerencia','jefe_produccion','supervisor'].indexOf(CURRENT_ROLE_)<0)throw new Error('No tienes permiso.');
  var lim=Date.now()-Math.min(60,Math.max(1,Number(dias)||7))*86400000;
  return plantaLeer_().filter(function(o){return o.liberadaDespachos&&Date.parse(o.dictamen&&o.dictamen.en)>lim;})
    .map(function(o){return {numero:o.numero,codigo:o.codigo,producto:o.producto,aprobadas:o.aprobadas,rechazadas:o.rechazadas,en:o.dictamen.en,por:o.dictamen.por};});
}
// Entrada de la APK (la llama doPost cuando req.app==='produccion').
function plantaDoPost_(req){
  var a=String(req.a||'');
  if(a==='login'){
    var r=login(req.usuario,req.contrasena);
    if(r.modules.indexOf('produccion')<0||(!PLANTA_ROLES_[r.role]&&!PLANTA_JEFES_[r.role])){logout(r.token);throw new Error('Tu usuario no tiene acceso a la app de producción. Pídeselo al administrador.');}
    return {token:r.token,user:r.user,role:r.role,mustChange:r.mustChange};
  }
  if(a==='cambiarClave')return changePassword(req.token,req.actual,req.nueva);
  if(a==='logout')return logout(req.token);
  if(a==='rpc'){var fn=String(req.fn||'');if(!PLANTA_API_FUNCS_[fn])throw new Error('Función no permitida.');return rpc(req.token,fn,req.args);}
  if(a==='lote'){
    var ops=Array.isArray(req.ops)?req.ops.slice(0,20):[],res=[];
    for(var i=0;i<ops.length;i++){var op=ops[i]||{},x={k:String(op.k||'')};
      try{var f=String(op.fn||'');if(f!=='plantaAccion'&&f!=='plantaCrearOrden')throw new Error('Función no permitida.');x.data=rpc(req.token,f,op.args);x.ok=true;}
      catch(e){x.ok=false;x.error=String(e&&e.message||e);x.reintentar=/bloqueo|lock|Otra persona|Servicio|Service|timed out|Exceeded|try again/i.test(x.error);res.push(x);if(/SESION_EXPIRADA|CAMBIO_CONTRASENA/.test(x.error))return {resultados:res,corte:x.error};continue;}
      res.push(x);}
    var out={resultados:res};try{out.inicio=rpc(req.token,'plantaInicio',[]);}catch(e){out.errorRefrescar=String(e&&e.message||e);}
    return out;
  }
  throw new Error('Acción no válida.');
}

// ----- Desde el editor: crea los usuarios de prueba (uno por rol + un segundo envasador) y prueba
// el recorrido completo por la misma entrada que usa la APK (plantaDoPost_), sin publicar nada.
// Al final deja a cada usuario con contraseña temporal nueva (sale en el Registro) y borra la orden de prueba.
var PLANTA_PRUEBA_USUARIOS_=[['prueba.jefe','jefe_produccion'],['prueba.supervisor','supervisor'],['prueba.almacen','almacenista'],['prueba.envasado','envasado'],['prueba.envasado2','envasado'],['prueba.calidad','calidad']];
function adminCrearUsuariosPlantaPrueba(){
  requireOwnerEditor_();
  PLANTA_PRUEBA_USUARIOS_.forEach(function(x){try{adminCrearUsuario(x[0],x[1],'produccion');}catch(e){Logger.log(x[0]+' -> '+e.message);}});
}
function adminProbarAppPlanta(){
  requireOwnerEditor_();ensurePortalConfig_();
  var log=[],ok=function(c,m){log.push((c?'OK   ':'FALLA ')+m);if(!c)throw new Error(m);},tok={},claves={};
  var post=function(req){req.app='produccion';return plantaDoPost_(req);};
  var llamar=function(u,fn,arg){return post({a:'rpc',token:tok[u],fn:fn,args:[arg||{}]});};
  var idPrueba='PRUEBA-'+Date.now();
  try{
    PLANTA_PRUEBA_USUARIOS_.forEach(function(x){
      var u=x[0],rec=getUserRec_(u);
      if(!rec){rec={role:x[1],active:true,failed:0,lockedUntil:0,createdAt:new Date().toISOString(),modules:['produccion']};}
      if(rec.role!==x[1])throw new Error(u+' ya existe con otro rol ('+rec.role+'). No se toca.');
      var tmp=tempPassword_();setPassword_(rec,tmp);rec.mustChange=true;rec.active=true;rec.failed=0;rec.lockedUntil=0;saveUserRec_(u,rec);
      var r=post({a:'login',usuario:u,contrasena:tmp});ok(r.mustChange===true,u+': ingreso con clave temporal pide cambio');
      var nueva='Pr'+newToken_().slice(0,10)+'7';post({a:'cambiarClave',token:r.token,actual:tmp,nueva:nueva});
      r=post({a:'login',usuario:u,contrasena:nueva});ok(r.role===x[1]&&!r.mustChange,u+': ingreso con clave nueva como '+x[1]);tok[u]=r.token;
    });
    var malo=false;try{post({a:'login',usuario:'prueba.jefe',contrasena:'mala-1234'});}catch(e){malo=/incorrectos/.test(e.message);}ok(malo,'clave mala rechazada');
    var noPlanta=false;try{llamar('prueba.envasado','getData');}catch(e){noPlanta=/no permitida|MODULO/.test(e.message);}ok(noPlanta,'envasado no puede pedir cartera');
    var inv=llamar('prueba.supervisor','plantaInventario');ok(inv.filas.length>0,'bodega 21: '+inv.filas.length+' referencias');
    var cat=llamar('prueba.jefe','plantaCatalogo');ok(cat.productos.length>0,'catálogo: '+cat.productos.length+' productos con fórmula');
    var noInv=false;try{llamar('prueba.almacen','plantaInventario');}catch(e){noInv=true;}ok(noInv,'almacén no ve bodega 21');
    var p=cat.productos[0],o=llamar('prueba.supervisor','plantaCrearOrden',{id:idPrueba,k:idPrueba+'c',codigo:p[0],producto:'PRUEBA APP · '+p[1],plan:10,asignados:['prueba.envasado'],nota:'Orden de prueba automática'});
    ok(o.estado==='Programada','orden creada '+o.numero+' con '+o.empaque.length+' materiales de empaque');
    var o2=llamar('prueba.supervisor','plantaCrearOrden',{id:idPrueba,k:idPrueba+'c'});ok(o2.id===o.id,'reintento no duplica');
    var vis=function(u){return post({a:'rpc',token:tok[u],fn:'plantaInicio',args:[]}).ordenes.some(function(x){return x.id===idPrueba;});};
    ok(vis('prueba.envasado')&&!vis('prueba.envasado2'),'solo el envasador asignado la ve');
    var a=function(u,acc,d){d=d||{};d.id=idPrueba;d.accion=acc;d.k=idPrueba+acc+u;return llamar(u,'plantaAccion',d);};
    o=a('prueba.envasado','iniciar');ok(o.estado==='En proceso'&&o.inicioSinMaterial,'envasado inicia sin material');
    o=a('prueba.almacen','enviar_aprobacion');ok(o.material==='Por aprobar'&&o.asignados===undefined,'almacén envía a aprobación (ve solo empaque)');
    o=a('prueba.jefe','aceptar_material');ok(o.material==='Listo','jefe acepta empaque');
    o=a('prueba.supervisor','programar_pausa',{inicio:Date.now()+3600000,minutos:10,motivo:'Prueba'});ok(o.agenda.length===1,'supervisor programa pausa');
    o=a('prueba.envasado','pausar',{motivo:'Prueba pausa'});ok(o.estado==='Pausada','envasado reporta pausa');
    o=a('prueba.envasado','reanudar');ok(o.estado==='En proceso','envasado reanuda');
    o=a('prueba.envasado','cerrar',{hechas:10});ok(o.estado==='En calidad','envasado cierra y manda a calidad');
    o=a('prueba.calidad','dictamen',{aprobadas:8,motivo:'Prueba parcial'});ok(o.estado==='Cerrada'&&o.aprobadas===8&&o.rechazadas===2,'calidad aprueba 8 de 10');
    ok(post({a:'lote',token:tok['prueba.calidad'],ops:[]}).inicio.rol==='calidad','lote responde');
  }catch(e){log.push('ERROR '+e.message);}
  finally{
    // Borra la orden y eventos de prueba.
    try{['APP_ORDENES','APP_EVENTOS'].forEach(function(n){var sh=plantaHoja_(n),v=sh.getDataRange().getValues(),col=n==='APP_ORDENES'?0:3;for(var i=v.length-1;i>=1;i--)if(String(v[i][col])===idPrueba)sh.deleteRow(i+1);});}catch(e){log.push('No se pudo borrar la prueba: '+e.message);}
    Object.keys(tok).forEach(function(u){logout(tok[u]);});
    PLANTA_PRUEBA_USUARIOS_.forEach(function(x){var rec=getUserRec_(x[0]);if(!rec||rec.role!==x[1])return;var t=tempPassword_();setPassword_(rec,t);rec.mustChange=true;saveUserRec_(x[0],rec);claves[x[0]]=t;});
  }
  Logger.log(log.join('\n'));
  Logger.log('Usuarios de prueba (clave temporal, se cambia al primer ingreso):\n'+Object.keys(claves).map(function(u){return u+'  '+claves[u];}).join('\n'));
  return log;
}
