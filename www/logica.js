/* Reglas de pantalla (sin red ni DOM). Las mismas reglas las vuelve a revisar el servidor. */
(function(root){
'use strict';
var ROLES={jefe_produccion:'Jefe de producción',supervisor:'Supervisor',almacenista:'Almacén',envasado:'Envasado',calidad:'Calidad',admin:'Administrador',control:'Control interno'};
var JEFES={jefe_produccion:1,supervisor:1,admin:1,control:1};
var ACTIVAS={'Programada':1,'En proceso':1,'Pausada':1};
var MOTIVOS_PAUSA=['Cambio de tarea programación','Descanso Programado','Capacitacion/bienestar','Ajuste de parametros envasadora','Falta de material','Falla de máquina','Otro'];
var NOMBRE_ACCION={enviar_aprobacion:'Enviar a aprobación',aceptar_material:'Aceptar empaque',devolver_material:'Devolver a almacén',programar_pausa:'Programar pausa',reasignar:'Reasignar',anular:'Anular',iniciar:'Iniciar',pausar:'Reportar pausa',reanudar:'Reanudar',cerrar:'Cerrar y enviar a calidad',dictamen:'Registrar dictamen',cerrar_o2:'Ingresar O2 y cerrar'};
function esJefe(rol){return !!JEFES[rol];}
// Botones que ve cada rol en una orden.
function acciones(rol,usuario,o){
  var activa=!!ACTIVAS[o.estado],out=[];
  if(esJefe(rol)){
    if(activa&&o.material==='Por aprobar')out.push('aceptar_material','devolver_material');
    if(activa)out.push('programar_pausa','reasignar');
    if(o.estado==='Programada')out.push('anular');
    if(o.estado==='Por O2')out.push('cerrar_o2');
  }else if(rol==='almacenista'){
    if(activa&&o.material==='Pendiente')out.push('enviar_aprobacion');
  }else if(rol==='envasado'){
    if((o.asignados||[]).length&&(o.asignados||[]).indexOf(usuario)<0)return [];
    out=({'Programada':['iniciar'],'En proceso':['pausar','cerrar'],'Pausada':['reanudar','cerrar']})[o.estado]||[];
  }else if(rol==='calidad'){
    if(o.estado==='En calidad')out.push('dictamen');
  }
  return out.slice();
}
function pestanas(rol){
  if(esJefe(rol))return [['ordenes','Órdenes'],['nueva','+ Nueva orden'],['bodega','Bodega 21'],['cerradas','Cerradas']];
  if(rol==='almacenista')return [['ordenes','Por alistar'],['enviadas','Enviadas']];
  if(rol==='envasado')return [['ordenes','Mis órdenes']];
  if(rol==='calidad')return [['ordenes','Por revisar'],['cerradas','Revisadas']];
  return [];
}
// Qué órdenes van en cada pestaña.
function filtrar(rol,pestana,ordenes){
  return ordenes.filter(function(o){
    if(pestana==='cerradas')return o.estado==='Cerrada'||o.estado==='Anulada'||(rol==='calidad'&&o.estado==='Por O2');
    if(rol==='almacenista')return pestana==='enviadas'?o.material!=='Pendiente':o.material==='Pendiente';
    if(rol==='calidad')return o.estado==='En calidad';

    return o.estado!=='Cerrada'&&o.estado!=='Anulada';
  });
}
function buscar(filas,q,max){
  var norm=function(s){return String(s==null?'':s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();};
  var partes=norm(q).trim().split(/\s+/).filter(String),out=[];
  for(var i=0;i<filas.length&&out.length<(max||60);i++){var k=norm(filas[i][0]+' '+filas[i][1]);if(partes.every(function(p){return k.indexOf(p)>=0;}))out.push(filas[i]);}
  return out;
}
function vnum(v){return String(v||'0').split('.').map(Number).reduce(function(a,n){return a*1000+(n||0);},0);}
var L={ROLES:ROLES,MOTIVOS_PAUSA:MOTIVOS_PAUSA,NOMBRE_ACCION:NOMBRE_ACCION,esJefe:esJefe,acciones:acciones,pestanas:pestanas,filtrar:filtrar,buscar:buscar,vnum:vnum};
if(typeof module!=='undefined'&&module.exports)module.exports=L;else root.L=L;
})(this);
