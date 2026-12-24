// ===== App de producción (APK) · órdenes de envasado =====
// Agregado 2026-12-18. Usa el mismo ingreso del portal (usuario y contraseña).
// Guarda en la hoja propia PRODUCCION_PORTAL_REGISTRO (pestañas APP_ORDENES y APP_EVENTOS).
// ERP_PLANTA solo se toca si está PlantaErp y se prende desde el editor (ver ese archivo).
//
// Roles de planta (PortalConfig): jefe_produccion, supervisor, almacenista, envasado, calidad.
// admin y control actúan como jefe de producción.
//
// Flujo de una orden:
//   Programada → En proceso ⇄ Pausada → En calidad → Por O2 → Cerrada      (Anulada: solo si estaba Programada)
//   Por O2: calidad ya dictaminó; jefe o supervisor revisan y escriben la O2 (orden subida a SIIGO) para cerrar.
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
// Listas tomadas de la app anterior (ERP_PLANTA). Se pueden cambiar aquí.
var PLANTA_HERRAMIENTAS_=['FILTRO','CODO','BOMBA','PRENSA','1B','4B'];
var PLANTA_MOTIVOS_=['Cambio de tarea programación','Descanso Programado','Capacitacion/bienestar','Ajuste de parametros envasadora','Falta de material','Falla de máquina','Otro'];

// Funciones que la APK puede llamar (doPost con app:'produccion').
// Funciones del portal web que los roles de planta también pueden usar.
var PLANTA_PORTAL_FUNCS_={getUserRole:1,getPlataformaInfo:1,getBrand:1,plantaLiberadas:1};
var PLANTA_API_FUNCS_={plantaInicio:1,plantaInventario:1,plantaCatalogo:1,plantaEmpaqueProducto:1,plantaCrearOrden:1,plantaAccion:1,plantaVer:1};
(function(){
  Object.keys(PLANTA_API_FUNCS_).forEach(function(f){RPC_FUNCS_[f]=1;RPC_MODULE_[f]='produccion';});
  RPC_FUNCS_.plantaLiberadas=1; // jefe de despachos (portal)
  RPC_FUNCS_.prodVerApp=1;RPC_MODULE_.prodVerApp='produccion';
})();

// ---------- lógica pura (sin Google): se prueba en node ----------
function plantaEsJefe_(rol){return !!PLANTA_JEFES_[rol];}
function plantaAplicar_(rol,usuario,orden,accion,d,ahora){
  d=d||{};ahora=ahora||Date.now();
  function exigir(ok,msg){if(!ok)throw new Error(msg||'No tienes permiso para esta acción o la orden no está en ese paso.');}
  function texto(v,max,opcional){v=String(v==null?'':v).replace(/[\u0000-\u001f]/g,' ').trim();if(opcional&&!v)return '';exigir(v&&v.length<=(max||200),'Revisa los campos de texto.');return v;}
  function cantidad(n,min){n=Number(n);exigir(isFinite(n)&&Math.floor(n)===n&&n>=(min||0)&&n<=999999,'Cantidad inválida.');return n;}
  function lista(v,max){return (Array.isArray(v)?v:(v==null||v===''?[]:[v])).map(function(x){return String(x==null?'':x).trim().toLowerCase();}).filter(String).filter(function(x,i,arr){return arr.indexOf(x)===i;}).slice(0,max||15);}
  function num(v){if(v===''||v==null)return null;v=Number(v);exigir(isFinite(v)&&v>=0,'Revisa los números.');return v;}
  var iso=new Date(ahora).toISOString();
  // Registro por operario (para REGISTRO_OPERARIOS): entra al iniciar o al sumarse, sale al cerrar o al quitarlo.
  function abrirOps(codigos){a.registroOperarios=a.registroOperarios||[];codigos.forEach(function(c){a.registroOperarios.push({codigo:c,inicio:iso});});}
  function cerrarOps(codigos){(a.registroOperarios||[]).forEach(function(r){if(!r.fin&&(!codigos||codigos.indexOf(r.codigo)>=0))r.fin=iso;});}
  var jefe=plantaEsJefe_(rol),a=orden?JSON.parse(JSON.stringify(orden)):{},activa=!!PLANTA_ESTADOS_ACTIVOS_[a.estado];
  // Envasado: la orden es suya si se la asignaron, o si no tiene usuario asignado (cualquier envasador la toma).
  var mia=rol==='envasado'&&(!(a.asignados||[]).length||(a.asignados||[]).indexOf(usuario)>=0);
  var detalle={};
  switch(accion){
    case 'crear':
      exigir(jefe&&!orden);
      var asig=lista(d.asignados,10),ops=lista(d.operarios,15);
      exigir(asig.length>0||ops.length>0,'Asigna operarios o un envasador.');
      var pesos=d.pesos||{};
      a={id:texto(d.id,40),numero:texto(d.numero,30),codigo:texto(d.codigo,20),producto:texto(d.producto,160),plan:cantidad(d.plan,1),
        asignados:asig,fechaProgramada:texto(d.fechaProgramada,10,true),nota:texto(d.nota,300,true),
        estado:'Programada',material:'Pendiente',empaque:Array.isArray(d.empaque)?d.empaque.slice(0,40):[],
        operarios:ops,herramienta:texto(d.herramienta,30,true),prioridad:d.prioridad==null||d.prioridad===''?null:cantidad(d.prioridad,1),
        lote:texto(d.lote,80,true),pesos:{min:num(pesos.min),optimo:num(pesos.optimo),max:num(pesos.max)},
        refNombre:texto(d.refNombre,160,true),refPP:texto(d.refPP,160,true),factorGalones:num(d.factorGalones),
        agenda:[],pausas:[],registroOperarios:[],creadoPor:usuario,creadoEn:iso};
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
      // Jefe o supervisor cambian envasadores y operarios, también con la orden en marcha.
      exigir(jefe&&activa);var nuevos=lista(d.asignados,10),nops=lista(d.operarios,15),antes=a.operarios||[];
      exigir(nuevos.length>0||nops.length>0,'Asigna operarios o un envasador.');
      if(a.estado!=='Programada'){cerrarOps(antes.filter(function(c){return nops.indexOf(c)<0;}));abrirOps(nops.filter(function(c){return antes.indexOf(c)<0;}));}
      detalle={antes:{asignados:a.asignados,operarios:antes},despues:{asignados:nuevos,operarios:nops}};a.asignados=nuevos;a.operarios=nops;break;
    case 'anular':
      exigir(jefe&&a.estado==='Programada');a.estado='Anulada';a.anulada={por:usuario,en:new Date(ahora).toISOString(),motivo:texto(d.motivo,200)};break;
    case 'iniciar':
      exigir(mia&&a.estado==='Programada');
      var opsIni=lista(d.operarios,15);if(opsIni.length)a.operarios=opsIni;exigir((a.operarios||[]).length>0,'Marca los operarios que trabajan en la orden.');
      a.estado='En proceso';a.inicio=iso;a.iniciadaPor=usuario;a.inicioSinMaterial=a.material!=='Listo';a.registroOperarios=[];abrirOps(a.operarios);break;
    case 'pausar': // pausa no programada
      exigir(mia&&a.estado==='En proceso');a.estado='Pausada';a.pausa={inicio:new Date(ahora).toISOString(),motivo:texto(d.motivo,200),por:usuario};detalle.motivo=a.pausa.motivo;break;
    case 'reanudar':
      exigir(mia&&a.estado==='Pausada');a.pausas=(a.pausas||[]).concat({inicio:a.pausa.inicio,fin:new Date(ahora).toISOString(),motivo:a.pausa.motivo,por:a.pausa.por,programada:false});delete a.pausa;a.estado='En proceso';break;
    case 'cerrar': // enviar a calidad, aunque no esté completa
      exigir(mia&&(a.estado==='En proceso'||a.estado==='Pausada'));
      if(a.pausa){a.pausas=(a.pausas||[]).concat({inicio:a.pausa.inicio,fin:new Date(ahora).toISOString(),motivo:a.pausa.motivo,por:a.pausa.por,programada:false});delete a.pausa;}
      a.hechas=cantidad(d.hechas,0);a.fin=iso;a.cerradaPor=usuario;a.notaCierre=texto(d.nota,300,true);a.incompleta=a.hechas<a.plan;a.estado='En calidad';
      if(d.lote!=null&&String(d.lote).trim())a.lote=texto(d.lote,80);cerrarOps(null);
      exigir(!a.incompleta||a.notaCierre,'Escribe por qué la orden queda incompleta.');
      detalle={hechas:a.hechas,plan:a.plan};break;
    case 'dictamen': // calidad: aprobación total o parcial
      exigir(rol==='calidad'&&a.estado==='En calidad');
      a.aprobadas=cantidad(d.aprobadas,0);exigir(a.aprobadas<=a.hechas,'Las aprobadas no pueden superar lo envasado ('+a.hechas+').');
      a.rechazadas=a.hechas-a.aprobadas;a.motivoRechazo=texto(d.motivo,300,true);
      exigir(!a.rechazadas||a.motivoRechazo,'Escribe el motivo de las unidades rechazadas.');
      a.dictamen={por:usuario,en:new Date(ahora).toISOString()};a.estado='Por O2';a.liberadaDespachos=a.aprobadas>0;
      detalle={aprobadas:a.aprobadas,rechazadas:a.rechazadas};break;
    case 'cerrar_o2': // jefe o supervisor: revisan lo de calidad y cierran con la O2 de SIIGO
      exigir(jefe&&a.estado==='Por O2');
      var o2=String(d.o2==null?'':d.o2).trim();exigir(o2&&o2.length<=40,'Escribe la O2 (número de la orden en SIIGO).');
      a.o2=texto(o2,40);a.o2Registro={por:usuario,en:iso};a.estado='Cerrada';
      detalle={o2:a.o2};break;
    default:throw new Error('Acción desconocida.');
  }
  a.actualizadoEn=new Date(ahora).toISOString();
  return {orden:a,detalle:detalle};
}
// Qué ve cada rol. Almacén solo ve el material de empaque.
function plantaVisible_(rol,usuario,o,ahora){
  var reciente=Date.parse(o.actualizadoEn||o.creadoEn)>(ahora||Date.now())-PLANTA_DIAS_CERRADAS_*86400000;
  var activa=!!PLANTA_ESTADOS_ACTIVOS_[o.estado];
  if(plantaEsJefe_(rol))return activa||o.estado==='En calidad'||o.estado==='Por O2'||reciente;
  if(rol==='envasado')return (!(o.asignados||[]).length||(o.asignados||[]).indexOf(usuario)>=0)&&(activa||((o.estado==='En calidad'||o.estado==='Por O2')&&reciente));
  if(rol==='almacenista')return activa&&(o.material!=='Listo'||reciente);
  if(rol==='calidad')return o.estado==='En calidad'||((o.estado==='Por O2'||o.estado==='Cerrada')&&reciente);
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

// Órdenes de la app con la forma de ERP_PLANTA (PROGRAMACION, PARADAS, REGISTRO_OPERARIOS), en texto como getDisplayValues.
// fF(iso)→'dd/MM/yyyy', fH(iso)→'H:mm:ss'. Cada fila lleva al final un número de fila (como prodDatos).
var PLANTA_ERP_COLS_={
  PROGRAMACION:['ID_Orden','Fecha','ID_Ref','Cantidad_Programada','Herramienta','Estatus','Hora_Inicio','Hora_Fin','Cantidad_Real','Observaciones','Prioridad','Lote/Fecha FP','Equipo_Envasado','Fecha_Fin','Fecha FF','Pesos_referencia','Material_Alistado','Ref_PP','Galones_Programados'],
  PARADAS:['ID_Parada','ID_Orden','Hora_Inicio_Parada','Hora_Fin_Parada','Motivo','Detalle'],
  REGISTRO_OPERARIOS:['ID_Registro','ID_Orden','Codigo_Operario','Hora_Inicio_Operario','Hora_Fin_Operario']};
function plantaFilasErp_(ordenes,fF,fH,ahora){
  var P=[PLANTA_ERP_COLS_.PROGRAMACION.slice()],R=[PLANTA_ERP_COLS_.PARADAS.slice()],O=[PLANTA_ERP_COLS_.REGISTRO_OPERARIOS.slice()];
  ahora=ahora||Date.now();
  var fecha=function(v){if(!v)return '';if(/^\d{4}-\d{2}-\d{2}$/.test(v)){var m=v.split('-');return m[2]+'/'+m[1]+'/'+m[0];}return fF(v);};
  (ordenes||[]).forEach(function(o){
    if(o.estado==='Anulada')return;
    var id=o.numero||o.id,fin=o.estado==='En calidad'||o.estado==='Por O2'||o.estado==='Cerrada',pz=o.pesos||{};
    var pesos=pz.min!=null||pz.optimo!=null||pz.max!=null?'PESO MÌNIMO '+(pz.min==null?'':pz.min)+' PESO ÒPTIMO '+(pz.optimo==null?'':pz.optimo)+' PESO MÀXIMO '+(pz.max==null?'':pz.max)+' ':'';
    var obs=[o.nota,o.notaCierre,o.aprobadas!=null?'Calidad: '+o.aprobadas+' aprobadas, '+o.rechazadas+' rechazadas'+(o.motivoRechazo?' ('+o.motivoRechazo+')':''):'',o.o2?'O2: '+o.o2:''].filter(String).join(' · ');
    P.push([id,fecha(o.fechaProgramada||o.creadoEn),o.refNombre||o.producto,String(o.plan),o.herramienta||'',fin?'Finalizada':(o.estado==='En proceso'||o.estado==='Pausada'?'En Proceso':'Programada'),
      o.inicio?fH(o.inicio):'',o.fin?fH(o.fin):'',o.hechas!=null?String(o.hechas):'',obs,o.prioridad!=null?String(o.prioridad):'',o.lote||'',
      (o.operarios||[]).join(' , '),o.inicio?fF(o.fin||o.inicio):'','',pesos,o.material==='Listo'?'TRUE':'',o.refPP||'',
      o.factorGalones!=null?String(Math.round(o.plan*o.factorGalones*100)/100):'',P.length+1]);
    var pausas=(o.pausas||[]).slice();if(o.pausa)pausas.push({inicio:o.pausa.inicio,fin:'',motivo:o.pausa.motivo});
    // Pausas programadas que ya pasaron con la orden en marcha.
    (o.agenda||[]).forEach(function(g){var i=Date.parse(g.inicio),f=i+g.minutos*60000,ini=Date.parse(o.inicio),ff=o.fin?Date.parse(o.fin):ahora;
      if(o.inicio&&i>=ini&&i<ff&&i<=ahora)pausas.push({inicio:g.inicio,fin:new Date(Math.min(f,ff)).toISOString(),motivo:g.motivo,programada:true});});
    pausas.forEach(function(x,i){var m=String(x.motivo||''),k=m.indexOf(' · ');R.push([id+'-P'+(i+1),id,fH(x.inicio),x.fin?fH(x.fin):'',k>0?m.slice(0,k):m,k>0?m.slice(k+3):'',R.length+1]);});
    (o.registroOperarios||[]).forEach(function(r,i){O.push([id+'-O'+(i+1),id,r.codigo,fH(r.inicio),r.fin?fH(r.fin):'',O.length+1]);});
  });
  return {PROGRAMACION:P,PARADAS:R,REGISTRO_OPERARIOS:O};
}

// ---------- servidor ----------
function plantaRol_(){if(!PLANTA_ROLES_[CURRENT_ROLE_]&&!PLANTA_JEFES_[CURRENT_ROLE_])throw new Error('No tienes permiso para la app de producción.');return CURRENT_ROLE_;}
function plantaJefe_(){plantaRol_();if(!plantaEsJefe_(CURRENT_ROLE_))throw new Error('Solo jefe de producción o supervisor.');}
function plantaHoja_(nombre){
  var ss=prodRegistro_(),cols=nombre==='APP_ORDENES'?PLANTA_COLS_:PLANTA_EV_COLS_,sh=ss.getSheetByName(nombre);
  if(!sh){sh=ss.insertSheet(nombre);sh.getRange(1,1,1,cols.length).setValues([cols]);sh.setFrozenRows(1);}
  return sh;
}
// '' mientras la app trabaja en APP_ORDENES; 'consulta' o 'completo' cuando trabaja sobre ERP_PLANTA (PlantaErp).
function plantaErp_(){return typeof erpModo_==='function'?erpModo_():'';}
function plantaLeer_(){return plantaErp_()?erpLeer_(true):plantaLeerApp_();}
function plantaLeerApp_(){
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
// lista = todas las órdenes ya con el cambio: se publica en la caché ANTES de escribir la hoja,
// así los otros celulares lo ven en la siguiente consulta (~0,4 s) sin esperar a Sheets.
// antes: la orden como estaba (solo la necesita PlantaErp para escribir lo que cambió).
function plantaGuardar_(o,lista,antes){
  if(plantaErp_()){try{erpGuardar_(o,antes);}finally{plantaMarcar_();}}
  else plantaGuardarApp_(o,lista);
  // Histórico para análisis: si falla, la orden ya quedó guardada.
  if(o.estado==='Cerrada'&&typeof histAnotar_==='function')try{histAnotar_([o]);}catch(e){console.warn('Histórico: '+e.message);}
}
function plantaGuardarApp_(o,lista){
  var pub=false;
  if(lista)try{var j=JSON.stringify(lista);if(j.length<95000){var c=CacheService.getScriptCache(),v=Date.now().toString(36)+Math.random().toString(36).slice(2,6);
    c.put('plantaOrd_'+v,j,600);c.put('plantaVer',v,21600);pub=true;}}catch(e){} // primero los datos, luego el sello
  try{
    var sh=plantaHoja_('APP_ORDENES'),fila=plantaFila_(o);
    if(o._fila)sh.getRange(o._fila,1,1,fila.length).setValues([fila]);else sh.appendRow(fila);
    SpreadsheetApp.flush();
  }catch(e){plantaMarcar_();throw e;}
  if(!pub)plantaMarcar_();
}
function plantaCon_(lista,o){var x=JSON.parse(JSON.stringify(o)),hay=false;lista=lista.map(function(y){if(y.id===o.id){hay=true;return x;}return y;});if(!hay)lista.push(x);return lista;}
// Sello de cambios: cada guardado cambia 'plantaVer'. La app pregunta cada ~1 s si cambió (barato, sin leer la hoja).
function plantaMarcar_(){var v=Date.now().toString(36)+Math.random().toString(36).slice(2,6);CacheService.getScriptCache().put('plantaVer',v,21600);return v;}
// Sobre ERP_PLANTA el sello también cambia cuando escribe la app de siempre.
function plantaVer_(){var v=CacheService.getScriptCache().get('plantaVer')||plantaMarcar_();return plantaErp_()?v+'.'+erpSello_():v;}
function plantaVer(){plantaRol_();return plantaVer_();}
// Portal en modo prueba: pregunta cada ~1 s si la app cambió (no lee hojas).
function prodVerApp(){prodRole_();return plantaVer_();}
// Lectura para mostrar (no para guardar): usa caché atada al sello, así nunca queda vieja.
function plantaLeerRapido_(){
  if(plantaErp_()){var k='erpLista_'+plantaVer_(),x=prodCacheGet_(k);if(!x){x=erpLeer_(false);prodCachePut_(k,x,30);}return x;}
  var c=CacheService.getScriptCache(),v=plantaVer_(),hit=c.get('plantaOrd_'+v);if(hit)return JSON.parse(hit);
  var l=plantaLeer_(),j=JSON.stringify(l);if(j.length<95000)try{c.put('plantaOrd_'+v,j,600);}catch(e){}
  return l;
}
function plantaEvento_(o,accion,k,detalle){
  if(k)CacheService.getScriptCache().put('plantaK_'+k,'1',21600);
  plantaHoja_('APP_EVENTOS').appendRow([new Date().toISOString(),CURRENT_USER_,CURRENT_ROLE_,o.id,accion,k||'',JSON.stringify(detalle||{}).slice(0,2000)]);
}
function plantaYaHecho_(k){
  if(!k)return false;if(CacheService.getScriptCache().get('plantaK_'+k))return true;var sh=plantaHoja_('APP_EVENTOS'),n=sh.getLastRow();if(n<2)return false;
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
// Lista OPERARIOS de ERP_PLANTA (solo lectura): [[código, nombre]].
function plantaOperarios_(){
  var hit=prodCacheGet_('plantaOps');if(hit)return hit;
  var sh=SpreadsheetApp.openById(PROD_ERP_ID_).getSheetByName('OPERARIOS'),v=sh?sh.getRange(2,1,Math.max(1,sh.getLastRow()-1),2).getDisplayValues():[];
  var out=v.filter(function(r){return String(r[0]).trim()&&String(r[1]).trim();}).map(function(r){return [String(r[0]).trim(),String(r[1]).trim()];}).sort(function(a,b){return a[1].localeCompare(b[1]);});
  prodCachePut_('plantaOps',out,600);return out;
}
// REFERENCIAS de ERP_PLANTA por código (ID_Ref = código SIIGO sin los 00 de adelante): nombre, PP y factor de galones.
function plantaReferencia_(codigo){
  var c13=prodCod13_(codigo),m=prodCacheGet_('plantaRefs');
  if(!m){m={};var sh=SpreadsheetApp.openById(PROD_ERP_ID_).getSheetByName('REFERENCIAS');if(!sh)return {};
    sh.getRange(2,1,Math.max(1,sh.getLastRow()-1),4).getDisplayValues().forEach(function(r){var c=prodCod13_(r[0]);if(c&&!m[c])m[c]=[String(r[1]).trim(),String(r[2]).trim(),Number(String(r[3]).replace(',','.'))||null];});
    prodCachePut_('plantaRefs',m,21600);}
  var x=m[c13];return x?{refNombre:x[0],refPP:x[1],factorGalones:x[2]}:{};
}
// Modo prueba: abrir el portal con ?fuente=app (ej. la URL /dev + ?fuente=app). Solo esa vista lee las órdenes de la app;
// sin el parámetro, el portal, el editor y los disparadores siguen leyendo ERP_PLANTA.
function plantaComoErp_(hojas){
  var tz='America/Bogota',fF=function(v){return Utilities.formatDate(new Date(v),tz,'dd/MM/yyyy');},fH=function(v){return Utilities.formatDate(new Date(v),tz,'H:mm:ss');};
  var f=plantaFilasErp_(plantaLeerRapido_(),fF,fH,Date.now());Object.keys(f).forEach(function(k){hojas[k]=f[k];});return hojas;
}
function plantaValidarOperarios_(lista){
  if(!Array.isArray(lista)||!lista.length)return;var ok={};plantaOperarios_().forEach(function(r){ok[r[0]]=1;});
  lista.forEach(function(c){if(!ok[String(c).trim()])throw new Error('El operario '+c+' no está en la lista OPERARIOS.');});
}
function plantaInicio(){
  var rol=plantaRol_(),ahora=Date.now();
  var ordenes=plantaLeerRapido_().filter(function(o){return plantaVisible_(rol,CURRENT_USER_,o,ahora);}).map(function(o){delete o._fila;return plantaRecortar_(rol,o);})
    .sort(function(a,b){return String(b.creadoEn||'').localeCompare(String(a.creadoEn||''));});
  var out={usuario:CURRENT_USER_,rol:rol,jefe:plantaEsJefe_(rol),ordenes:ordenes,hora:new Date(ahora).toISOString()};
  out.motivos=PLANTA_MOTIVOS_;
  if(out.jefe||rol==='envasado'){try{out.operarios=plantaOperarios_();}catch(e){out.operarios=[];}}
  if(out.jefe){out.envasadores=plantaUsuariosRol_('envasado');out.herramientas=PLANTA_HERRAMIENTAS_;}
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
  var res={productos:out,actualizado:f.getLastUpdated().toISOString()};prodCachePut_(k,res,1800);
  try{plantaReferencia_('');}catch(e){} // deja REFERENCIAS en caché antes de crear la orden
  return res;
}
function plantaEmpaqueProducto(p){
  plantaJefe_();p=p||{};var cod=prodCod13_(p.codigo),plan=Math.max(1,Math.floor(Number(p.plan)||1));
  var ck='plantaEmp_'+cod+'_'+plan,c=CacheService.getScriptCache(),hit=c.get(ck);if(hit)return JSON.parse(hit);
  var comp=plantaFormula_(cod);if(!comp)return [];
  var saldos={};prodEmpaque_().filas.forEach(function(r){if(r[0]==='0001')saldos[r[1]]=(saldos[r[1]]||0)+r[3];});
  var res=plantaCalcEmpaque_(comp,plan,saldos);try{c.put(ck,JSON.stringify(res),300);}catch(e){}return res;
}
// Fórmula de un producto: [[código, descripción, '', unidad, cantidad]]. Se parte el CSV una vez y se guarda por producto (caché 6 h por versión del archivo).
function plantaFormula_(cod){
  var c=CacheService.getScriptCache(),vk=c.get('plantaFxVer');
  if(vk){var hit=c.get('plantaFx_'+vk+'_'+cod);if(hit)return JSON.parse(hit);}
  var f=prodArchivo_('FORMULAS_PRODUCTOS.csv');if(!f)return null;
  var ver=String(prodVersionArchivo_(f)).replace(/[^\w]/g,'').slice(-20);
  if(vk!==ver){var h2=c.get('plantaFx_'+ver+'_'+cod);if(h2){c.put('plantaFxVer',ver,1800);return JSON.parse(h2);}}
  else return [];
  var rows=Utilities.parseCsv(f.getBlob().getDataAsString('UTF-8').replace(/^\ufeff/,'')),h=rows[0].map(function(x){return String(x).trim().toLowerCase();}),ix=function(n){return h.indexOf(n);};
  var por={};rows.slice(1).forEach(function(r){var p=prodCod13_(r[ix('codigo_producto')]);(por[p]=por[p]||[]).push([prodCod13_(r[ix('codigo_material')]),String(r[ix('descripcion_material')]||'').trim(),'',String(r[ix('unidad_material')]||'').trim(),Number(r[ix('cantidad')])||0]);});
  var lote={},n=0;Object.keys(por).forEach(function(p){lote['plantaFx_'+ver+'_'+p]=JSON.stringify(por[p]);if(++n%200===0){try{c.putAll(lote,21600);}catch(e){}lote={};}});
  try{c.putAll(lote,21600);c.put('plantaFxVer',ver,1800);}catch(e){}
  return por[cod]||[];
}
function plantaCrearOrden(p){
  plantaJefe_();p=p||{};
  var env=plantaUsuariosRol_('envasado');(Array.isArray(p.asignados)?p.asignados:[]).forEach(function(u){if(env.indexOf(String(u).toLowerCase())<0)throw new Error('El usuario '+u+' no es envasador activo.');});
  plantaValidarOperarios_(p.operarios);
  // Empaque y REFERENCIAS fuera del bloqueo (salen de caché si el jefe ya vio el formulario).
  var empaque=[],ref={};try{empaque=plantaEmpaqueProducto({codigo:p.codigo,plan:p.plan});}catch(e){}
  try{ref=plantaReferencia_(p.codigo);}catch(e){}
  var erp=plantaErp_();
  if(erp){erpPermitir_('crear');if(!ref.refNombre)throw new Error('Ese producto no está en REFERENCIAS de ERP_PLANTA. Créalo en la app de siempre.');}
  var lock=prodLock_();
  try{
    if(plantaYaHecho_(p.k)){var ya=plantaLeer_().filter(function(o){return o.id===p.id||(!!p.id&&o.appId===p.id);})[0];if(ya){delete ya._fila;return ya;}}
    var d=JSON.parse(JSON.stringify(p));d.id=String(p.id||Utilities.getUuid()).slice(0,40);d.numero=erp?'':plantaNumero_();d.empaque=empaque;
    if(erp)d.id=d.numero=erpNuevoId_(erpColA_(erpHoja_('PROGRAMACION')));
    d.refNombre=ref.refNombre||'';d.refPP=ref.refPP||'';d.factorGalones=ref.factorGalones;
    var r=plantaAplicar_(CURRENT_ROLE_,CURRENT_USER_,null,'crear',d,Date.now());
    if(erp){r.orden.appId=String(p.id||'').slice(0,40);r.orden.producto=r.orden.refNombre;}
    plantaGuardar_(r.orden,erp?null:plantaCon_(plantaLeerRapido_(),r.orden));plantaEvento_(r.orden,'crear',p.k,{plan:r.orden.plan,asignados:r.orden.asignados});
    return r.orden;
  }finally{lock.releaseLock();}
}
function plantaAccion(p){
  var rol=plantaRol_();p=p||{};var acc=String(p.accion||'');if(acc==='crear')throw new Error('Usa crear orden.');
  var lock=prodLock_();
  try{
    var id=String(p.id||''),todas=plantaLeer_(),o=todas.filter(function(x){return x.id===id||(!!id&&x.appId===id);})[0];if(!o)throw new Error('No existe la orden.');
    if(plantaYaHecho_(p.k)){delete o._fila;return plantaRecortar_(rol,o);}
    if(plantaErp_())erpPermitir_(acc);
    if(acc==='reasignar'||acc==='iniciar')plantaValidarOperarios_(p.operarios);
    if(acc==='reasignar'){var env=plantaUsuariosRol_('envasado');(p.asignados||[]).forEach(function(u){if(env.indexOf(String(u).toLowerCase())<0)throw new Error('El usuario '+u+' no es envasador activo.');});}
    var fila=o._fila,r=plantaAplicar_(rol,CURRENT_USER_,o,acc,p,Date.now());r.orden._fila=fila;
    plantaGuardar_(r.orden,plantaCon_(todas,r.orden),o);plantaEvento_(r.orden,acc,p.k,r.detalle);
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
    var out={resultados:res};
    try{out.v=rpc(req.token,'plantaVer',[]);if(!ops.length&&req.desde&&req.desde===out.v){out.sinCambios=true;return out;}out.inicio=rpc(req.token,'plantaInicio',[]);}
    catch(e){out.errorRefrescar=String(e&&e.message||e);if(/SESION_EXPIRADA|CAMBIO_CONTRASENA/.test(out.errorRefrescar))out.corte=out.errorRefrescar;}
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
  if(plantaErp_())throw new Error('Apaga primero el modo ERP_PLANTA (adminErpApagar): esta prueba crea órdenes.');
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
    var ops=plantaOperarios_().slice(0,3).map(function(r){return r[0];});ok(ops.length>=2,'lista OPERARIOS: '+plantaOperarios_().length+' operarios');
    var p=cat.productos[0],o=llamar('prueba.supervisor','plantaCrearOrden',{id:idPrueba,k:idPrueba+'c',codigo:p[0],producto:'PRUEBA APP · '+p[1],plan:10,asignados:['prueba.envasado'],operarios:[ops[0],ops[1]],herramienta:'FILTRO',prioridad:1,lote:'PRUEBA',pesos:{min:1,optimo:2,max:3},nota:'Orden de prueba automática'});
    ok(o.estado==='Programada','orden creada '+o.numero+' con '+o.empaque.length+' materiales de empaque');
    var o2=llamar('prueba.supervisor','plantaCrearOrden',{id:idPrueba,k:idPrueba+'c'});ok(o2.id===o.id,'reintento no duplica');
    var vis=function(u){return post({a:'rpc',token:tok[u],fn:'plantaInicio',args:[]}).ordenes.some(function(x){return x.id===idPrueba;});};
    ok(vis('prueba.envasado')&&!vis('prueba.envasado2'),'solo el envasador asignado la ve');
    var a=function(u,acc,d){d=d||{};d.id=idPrueba;d.accion=acc;d.k=idPrueba+acc+u;return llamar(u,'plantaAccion',d);};
    o=a('prueba.envasado','iniciar');ok(o.estado==='En proceso'&&o.inicioSinMaterial&&o.registroOperarios.length===2,'envasado inicia sin material con 2 operarios');
    o=a('prueba.almacen','enviar_aprobacion');ok(o.material==='Por aprobar'&&o.asignados===undefined,'almacén envía a aprobación (ve solo empaque)');
    o=a('prueba.jefe','aceptar_material');ok(o.material==='Listo','jefe acepta empaque');
    o=a('prueba.supervisor','programar_pausa',{inicio:Date.now()+3600000,minutos:10,motivo:'Descanso Programado'});ok(o.agenda.length===1,'supervisor programa pausa');
    o=a('prueba.supervisor','reasignar',{asignados:['prueba.envasado'],operarios:[ops[0],ops[2]||ops[1]]});ok(o.registroOperarios.length>=2,'supervisor cambia operarios con la orden en marcha');
    o=a('prueba.envasado','pausar',{motivo:'Prueba pausa'});ok(o.estado==='Pausada','envasado reporta pausa');
    o=a('prueba.envasado','reanudar');ok(o.estado==='En proceso','envasado reanuda');
    o=a('prueba.envasado','cerrar',{hechas:10});ok(o.estado==='En calidad','envasado cierra y manda a calidad');
    o=a('prueba.calidad','dictamen',{aprobadas:8,motivo:'Prueba parcial'});ok(o.estado==='Por O2'&&o.aprobadas===8&&o.rechazadas===2,'calidad aprueba 8 de 10 y queda por O2');
    var sinO2=false;try{a('prueba.jefe','cerrar_o2',{o2:''});}catch(e){sinO2=/O2/.test(e.message);}ok(sinO2,'sin O2 no cierra');
    o=a('prueba.supervisor','cerrar_o2',{o2:'PRUEBA-123'});ok(o.estado==='Cerrada'&&o.o2==='PRUEBA-123','supervisor cierra con la O2');
    ok(post({a:'lote',token:tok['prueba.calidad'],ops:[]}).inicio.rol==='calidad','lote responde');
    var erp=plantaComoErp_({}),fila=erp.PROGRAMACION.filter(function(r){return String(r[0]).indexOf('OE-')===0&&r[2]&&String(r[9]).indexOf('8 aprobadas')>=0;}).pop();
    ok(!!fila&&fila[5]==='Finalizada'&&fila[8]==='10','vista ERP: PROGRAMACION '+(erp.PROGRAMACION.length-1)+', PARADAS '+(erp.PARADAS.length-1)+', REGISTRO_OPERARIOS '+(erp.REGISTRO_OPERARIOS.length-1));
    CURRENT_USER_='prueba.jefe';CURRENT_ROLE_='jefe_produccion';
    var dErp=prodDatos({forzar:true}),dApp=prodDatos({forzar:true,fuente:'app'});CURRENT_USER_='';CURRENT_ROLE_='';
    ok(!dErp.fuente&&dErp.hojas.PROGRAMACION.length>1&&String(dErp.hojas.PROGRAMACION[1][0]).indexOf('OE-')!==0,'portal sin parámetro lee ERP_PLANTA ('+(dErp.hojas.PROGRAMACION.length-1)+' filas)');
    ok(dApp.fuente==='app'&&dApp.hojas.PROGRAMACION.slice(1).every(function(r){return String(r[0]).indexOf('OE-')===0;}),'portal con ?fuente=app lee la app ('+(dApp.hojas.PROGRAMACION.length-1)+' filas)');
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
