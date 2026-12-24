// ===== Solicitudes de pedidos a producción (portal web) =====
// El auxiliar de facturación pide; el jefe de producción programa, cruza con una orden que ya existe o rechaza.
// Las solicitudes se guardan en PRODUCCION_PORTAL_REGISTRO, pestaña APP_SOLICITUDES.
// Al programar (SOL_DESTINO_='erp') se escribe UNA fila en ERP_PLANTA › PROGRAMACION, columnas A:Q.
// No se tocan R y S (las calcula la hoja), ni se crean, renombran o borran hojas de ERP_PLANTA.

var SOL_DESTINO_='erp'; // 'erp' = crea la orden en ERP_PLANTA · 'ninguno' = solo la marca aprobada
var SOL_HOJA_='APP_SOLICITUDES';
var SOL_COLS_=['id','numero','estado','codigo','producto','cantidad','fechaRequerida','cliente','nota','creadoPor','creadoEn',
  'decididoPor','decididoEn','motivo','fechaProgramada','prioridad','herramienta','ordenId','cruce'];
var SOL_PIDEN_={aux_facturacion:1,admin:1};
var SOL_DECIDEN_={jefe_produccion:1,admin:1};
var SOL_FUNCS_={solCrear:1,solAnular:1,solProgramar:1,solRechazar:1,solCruzar:1,solDescruzar:1,
  monInicio:1,monRevisar:1,monMontar:1,monQuitar:1,monDeshacer:1}; // mon*: montar órdenes (MontarServidor.gs)
// Lo único que puede llamar el auxiliar de facturación.
var SOL_AUX_FUNCS_={getUserRole:1,getPlataformaInfo:1,getBrand:1,ordUi:1,ordInicio:1,ordAlertas:1,ordAlDia:1,solCrear:1,solAnular:1};
(function(){
  if(typeof RPC_FUNCS_==='undefined')return;
  Object.keys(SOL_FUNCS_).forEach(function(f){RPC_FUNCS_[f]=1;RPC_MODULE_[f]='produccion';});
})();

// ---------- lógica pura (se prueba en node) ----------
function solTexto_(v,max,opcional){
  v=String(v==null?'':v).replace(/[\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim();
  if(!v&&opcional)return '';
  if(!v||v.length>max)throw new Error('Revisa los campos de texto.');
  return v;
}
function solEntero_(v,min,max,msg){var n=Number(v);if(!isFinite(n)||Math.floor(n)!==n||n<min||n>max)throw new Error(msg);return n;}
function solFecha_(v,hoy){
  v=String(v||'').trim();var m=v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!m)throw new Error('Escribe la fecha.');
  var d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));
  if(d.getUTCMonth()!==+m[2]-1)throw new Error('Esa fecha no existe.');
  if(v<hoy)throw new Error('La fecha no puede ser anterior a hoy.');
  return v;
}
// s = solicitud actual (null al crear). Devuelve la solicitud nueva sin modificar la original.
function solAplicar_(rol,usuario,s,accion,d,hoy,iso){
  d=d||{};
  var a=s?JSON.parse(JSON.stringify(s)):null;
  function pendiente(){if(!a||a.estado!=='Pendiente')throw new Error('Esa solicitud ya fue atendida o anulada. Actualiza la lista.');}
  function permitir(ok){if(!ok)throw new Error('No tienes permiso para esta acción.');}
  switch(accion){
    case 'crear':
      permitir(SOL_PIDEN_[rol]&&!s);
      return {estado:'Pendiente',codigo:solTexto_(d.codigo,20),producto:solTexto_(d.producto,160),
        cantidad:solEntero_(d.cantidad,1,999999,'La cantidad debe ser un número entero mayor que cero.'),
        fechaRequerida:solFecha_(d.fechaRequerida,hoy),cliente:solTexto_(d.cliente,120),nota:solTexto_(d.nota,300,true),
        creadoPor:usuario,creadoEn:iso,decididoPor:'',decididoEn:'',motivo:'',fechaProgramada:'',prioridad:'',herramienta:'',ordenId:'',cruce:''};
    case 'anular':
      pendiente();permitir(rol==='admin'||(rol==='aux_facturacion'&&a.creadoPor===usuario));
      a.estado='Anulada';break;
    case 'rechazar':
      permitir(SOL_DECIDEN_[rol]);pendiente();
      a.motivo=solTexto_(d.motivo,300);a.estado='Rechazada';break;
    case 'programar':
      permitir(SOL_DECIDEN_[rol]);pendiente();
      a.fechaProgramada=solFecha_(d.fechaProgramada,hoy);
      a.prioridad=d.prioridad===''||d.prioridad==null?'':solEntero_(d.prioridad,1,99,'La prioridad va de 1 a 99.');
      a.herramienta=solTexto_(d.herramienta,30,true);
      a.estado='Programada';break;
    case 'cruzar': // d.orden = orden que ya existe y es del mismo producto; la cantidad puede ser otra
      permitir(SOL_DECIDEN_[rol]);pendiente();
      if(!d.orden)throw new Error('Elige la orden.');
      a.ordenId=d.orden.id;a.fechaProgramada=d.orden.fecha;a.prioridad='';a.herramienta='';a.cruce='si';
      a.estado='Programada';break;
    case 'descruzar': // deshace un cruce equivocado; un pedido que creó su propia orden no se puede descruzar
      permitir(SOL_DECIDEN_[rol]);
      if(!a||a.estado!=='Programada'||!a.cruce)throw new Error('Ese pedido no está cruzado con una orden. Actualiza la lista.');
      a.estado='Pendiente';a.ordenId='';a.fechaProgramada='';a.cruce='';a.decididoPor='';a.decididoEn='';return a;
    default:throw new Error('Acción desconocida.');
  }
  a.decididoPor=usuario;a.decididoEn=iso;
  return a;
}
// Fila A:Q de PROGRAMACION. fecha = objeto Date ya en la zona de la hoja.
function solFilaErp_(s,ordenId,fecha){
  var obs=['Solicitud '+s.numero,s.cliente,s.nota].filter(String).join(' · ');
  return [ordenId,fecha,s.producto,s.cantidad,s.herramienta,'Programada','','','',obs,s.prioridad,'','','','','',''];
}

// ---------- servidor ----------
function solRol_(){if(!SOL_PIDEN_[CURRENT_ROLE_]&&!SOL_DECIDEN_[CURRENT_ROLE_])throw new Error('No tienes permiso para las solicitudes de pedidos.');return CURRENT_ROLE_;}
function solHoja_(){
  var ss=prodRegistro_(),sh=ss.getSheetByName(SOL_HOJA_);
  if(!sh){sh=ss.insertSheet(SOL_HOJA_);sh.getRange(1,1,1,SOL_COLS_.length).setValues([SOL_COLS_]);sh.setFrozenRows(1);
    sh.getRange(1,1,sh.getMaxRows(),SOL_COLS_.length).setNumberFormat('@');} // todo como texto
  // La pestaña ya publicada no tiene el título de la columna nueva.
  else if(!sh.getRange(1,SOL_COLS_.length,1,1).getDisplayValues()[0][0])sh.getRange(1,1,1,SOL_COLS_.length).setValues([SOL_COLS_]);
  return sh;
}
function solLeer_(){
  var sh=solHoja_(),n=sh.getLastRow();if(n<2)return [];
  return sh.getRange(2,1,n-1,SOL_COLS_.length).getDisplayValues().map(function(r,i){
    var o={_fila:i+2};SOL_COLS_.forEach(function(c,j){o[c]=r[j];});
    o.cantidad=Number(o.cantidad);if(o.prioridad!=='')o.prioridad=Number(o.prioridad);return o;});
}
// Sello de los pedidos: cada guardado lo cambia. Así la pantalla sabe cuándo releer y no abre la hoja si nada cambió.
function solMarcar_(){var v=Date.now().toString(36)+Math.random().toString(36).slice(2,6);CacheService.getScriptCache().put('solVer',v,21600);return v;}
function solVer_(){return CacheService.getScriptCache().get('solVer')||solMarcar_();}
// Para mostrar. Para decidir o numerar se lee siempre la hoja (solLeer_).
function solLeerRapido_(){var k='solLista_'+solVer_(),x=prodCacheGet_(k);if(!x){x=solLeer_();prodCachePut_(k,x,600);}return x;}
function solValores_(s){return SOL_COLS_.map(function(c){var v=s[c]==null?'':String(s[c]);return /^[=+\-@]/.test(v)?"'"+v:v;});}
function solGuardar_(s){
  var sh=solHoja_(),fila=s._fila||sh.getLastRow()+1;
  try{sh.getRange(fila,1,1,SOL_COLS_.length).setNumberFormat('@').setValues([solValores_(s)]);SpreadsheetApp.flush();}
  finally{solMarcar_();}
  s._fila=fila;
}
// REFERENCIAS de ERP_PLANTA (solo lectura): [[código, nombre]].
function solProductos_(){
  var hit=prodCacheGet_('solProductos');if(hit)return hit;
  var sh=SpreadsheetApp.openById(PROD_ERP_ID_).getSheetByName('REFERENCIAS');if(!sh)throw new Error('No está la hoja REFERENCIAS.');
  var vistos={},out=sh.getRange(2,1,Math.max(1,sh.getLastRow()-1),2).getDisplayValues()
    .map(function(r){return [String(r[0]).trim(),String(r[1]).trim()];})
    .filter(function(r){if(!r[0]||!r[1]||vistos[r[0]])return false;vistos[r[0]]=1;return true;})
    .sort(function(a,b){return a[1].localeCompare(b[1]);});
  prodCachePut_('solProductos',out,600);return out;
}
function solHoy_(){return Utilities.formatDate(new Date(),'America/Bogota','yyyy-MM-dd');}
function solPublica_(s){var o={};SOL_COLS_.forEach(function(c){o[c]=s[c];});return o;}
function solInicio(){
  var rol=solRol_(),lim=Date.now()-45*86400000;
  var lista=solLeerRapido_().filter(function(s){return s.estado==='Pendiente'||Date.parse(s.decididoEn||s.creadoEn)>lim;});
  lista.sort(function(a,b){return String(b.creadoEn).localeCompare(String(a.creadoEn));});
  var out={usuario:CURRENT_USER_,pide:!!SOL_PIDEN_[rol],decide:!!SOL_DECIDEN_[rol],hoy:solHoy_(),solicitudes:lista.slice(0,200).map(solPublica_)};
  if(out.pide)out.productos=solProductos_();
  if(out.decide)out.herramientas=PLANTA_HERRAMIENTAS_;
  return out;
}
function solCrear(p){
  solRol_();p=p||{};
  var ref=solProductos_().filter(function(r){return r[0]===String(p.codigo||'');})[0];
  if(!ref)throw new Error('Elige un producto de la lista.');
  var lock=prodLock_();
  try{
    var s=solAplicar_(CURRENT_ROLE_,CURRENT_USER_,null,'crear',{codigo:ref[0],producto:ref[1],cantidad:p.cantidad,fechaRequerida:p.fechaRequerida,cliente:p.cliente,nota:p.nota},solHoy_(),new Date().toISOString());
    s.id=String(p.id||Utilities.getUuid()).replace(/[^A-Za-z0-9-]/g,'').slice(0,40);
    var todas=solLeer_(),ya=todas.filter(function(x){return x.id===s.id;})[0];if(ya)return solPublica_(ya); // doble clic o reintento
    var max=todas.reduce(function(m,x){var n=Number(String(x.numero).replace(/^SP-/,''));return n>m?n:m;},0);
    s.numero='SP-'+('000'+(max+1)).slice(-Math.max(4,String(max+1).length));
    solGuardar_(s);return solPublica_(s);
  }finally{lock.releaseLock();}
}
// Escribe la orden en PROGRAMACION, en la fila siguiente a la última con ID_Orden. Devuelve el ID.
// Si la solicitud ya está escrita (reintento), devuelve ese ID sin duplicar.
function solEscribirErp_(s){
  var ss=SpreadsheetApp.openById(PROD_ERP_ID_),sh=ss.getSheetByName('PROGRAMACION');
  if(!sh)throw new Error('No está la hoja PROGRAMACION.');
  var head=sh.getRange(1,1,1,17).getDisplayValues()[0];
  var esperado=['ID_Orden','Fecha','ID_Ref','Cantidad_Programada','Herramienta','Estatus','Hora_Inicio','Hora_Fin','Cantidad_Real','Observaciones','Prioridad'];
  for(var i=0;i<esperado.length;i++)if(String(head[i]).trim()!==esperado[i])throw new Error('Las columnas de PROGRAMACION cambiaron (falta '+esperado[i]+'). No se escribió nada.');
  var n=Math.max(1,sh.getLastRow()),col=sh.getRange(1,1,n,1).getDisplayValues(),obs=sh.getRange(1,10,n,1).getDisplayValues();
  var ultima=1,ids={},marca='Solicitud '+s.numero;
  for(var f=1;f<col.length;f++){var id=String(col[f][0]).trim();if(!id)continue;ultima=f+1;ids[id]=1;
    var o=String(obs[f][0]);if(o===marca||o.indexOf(marca+' · ')===0)return id;}
  var nuevo;do{nuevo=Utilities.getUuid().replace(/-/g,'').slice(0,8);}while(ids[nuevo]);
  if(ultima+1>sh.getMaxRows())sh.insertRowsAfter(sh.getMaxRows(),100);
  var fecha=Utilities.parseDate(s.fechaProgramada,ss.getSpreadsheetTimeZone(),'yyyy-MM-dd'),fila=solFilaErp_(s,nuevo,fecha);
  fila=fila.map(function(v){return typeof v==='string'&&/^[=+\-@]/.test(v)?"'"+v:v;});
  sh.getRange(ultima+1,1,1,fila.length).setValues([fila]);
  SpreadsheetApp.flush();
  // Si la app de producción ya trabaja sobre ERP_PLANTA, queda la hora en que se programó.
  if(typeof erpModo_==='function'&&erpModo_())try{erpAnotar_(nuevo,{creadoEn:s.decididoEn||new Date().toISOString(),creadoPor:s.decididoPor||''});}catch(e){console.warn('Seguimiento: '+e.message);}
  return nuevo;
}
function solDecidir_(accion,p){
  solRol_();p=p||{};
  var lock=prodLock_();
  try{
    var s=solLeer_().filter(function(x){return x.id===String(p.id||'');})[0];if(!s)throw new Error('No existe la solicitud.');
    if(accion==='cruzar')p={orden:ordParaCruzar_(s,String(p.ordenId||''))};
    var r=solAplicar_(CURRENT_ROLE_,CURRENT_USER_,s,accion,p,solHoy_(),new Date().toISOString());
    if(accion==='programar'&&SOL_DESTINO_==='erp'){
      r.ordenId=solEscribirErp_(r); // primero la orden: si falla, la solicitud sigue Pendiente
      try{var c=CacheService.getScriptCache();c.remove('prodDatos_n');c.remove('prodErpParaApp_n');c.remove('ordErp_n');c.remove('ordErpFresco');}catch(e){}
    }
    solGuardar_(r);
    try{prodLog_(Utilities.formatDate(new Date(),'America/Bogota','yyyy-MM-dd HH:mm:ss'),[{accion:'solicitud '+accion,orden:r.ordenId||s.ordenId||r.numero,antes:s.estado,despues:r.estado+(r.motivo?': '+r.motivo:'')}]);}catch(e){}
    return solPublica_(r);
  }finally{lock.releaseLock();}
}
function solProgramar(p){return solDecidir_('programar',p);}
function solRechazar(p){return solDecidir_('rechazar',p);}
function solAnular(p){return solDecidir_('anular',p);}
function solCruzar(p){if(!SOL_DECIDEN_[CURRENT_ROLE_])throw new Error('No tienes permiso para esta acción.');return solDecidir_('cruzar',p);}
function solDescruzar(p){return solDecidir_('descruzar',p);}
