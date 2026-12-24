// ===== Órdenes de envasado activas (portal web) =====
// Muestra en qué etapa va cada orden de la app y permite cerrar con la O2 las que calidad ya liberó.
// Lee y escribe las mismas órdenes de la app (APP_ORDENES), con la lógica de PlantaServidor.
// Va al FINAL de la lista de archivos del proyecto (después de Código y PlantaServidor).

var ORD_VEN_={admin:1,control:1,gerencia:1,despachos:1,jefe_produccion:1,supervisor:1};
var ORD_CIERRAN_={admin:1,control:1,despachos:1,jefe_produccion:1,supervisor:1}; // gerencia solo consulta
var ORD_FUNCS_={ordUi:1,ordInicio:1,ordCerrarO2:1};
var ORD_DIAS_CERRADAS_=7;
(function(){
  if(typeof RPC_FUNCS_==='undefined')return;
  Object.keys(ORD_FUNCS_).forEach(function(f){RPC_FUNCS_[f]=1;RPC_MODULE_[f]='ordenes';});
})();

// ---------- lógica pura (se prueba en node) ----------
// El módulo depende del rol, no de la lista guardada del usuario: así lo ve el jefe de despachos sin configurarlo.
function ordModulos_(rec,mods){
  var otros=(mods||[]).filter(function(m){return m!=='ordenes';});
  return rec&&ORD_VEN_[rec.role]?otros.concat('ordenes'):otros;
}
function ordEtapa_(o){
  if(o.estado==='Programada')return o.material==='Listo'?'envasado':'almacen';
  if(o.estado==='En proceso'||o.estado==='Pausada')return 'envasado';
  if(o.estado==='En calidad')return 'calidad';
  if(o.estado==='Por O2')return 'liberada';
  return o.estado==='Cerrada'?'cerrada':'';
}
function ordResumen_(o){
  var d=o.dictamen||{};
  return {id:o.id,numero:o.numero,etapa:ordEtapa_(o),estado:o.estado,material:o.material,codigo:o.codigo,producto:o.producto,plan:o.plan,
    fechaProgramada:o.fechaProgramada||'',lote:o.lote||'',inicio:o.inicio||'',fin:o.fin||'',pausa:o.pausa?o.pausa.motivo:'',
    hechas:o.hechas,aprobadas:o.aprobadas,rechazadas:o.rechazadas,motivoRechazo:o.motivoRechazo||'',notaCierre:o.notaCierre||'',
    calidadPor:d.por||'',calidadEn:d.en||'',o2:o.o2||'',o2Por:o.o2Registro?o.o2Registro.por:'',o2En:o.o2Registro?o.o2Registro.en:''};
}
// Activas, más las cerradas de los últimos días. Las anuladas no salen.
function ordLista_(ordenes,ahora){
  var lim=ahora-ORD_DIAS_CERRADAS_*86400000;
  return ordenes.filter(function(o){var e=ordEtapa_(o);return e&&(e!=='cerrada'||Date.parse((o.o2Registro&&o.o2Registro.en)||o.actualizadoEn||o.creadoEn)>lim);})
    .map(ordResumen_).sort(function(a,b){return String(a.numero).localeCompare(String(b.numero));});
}

// ---------- servidor ----------
function ordRol_(){if(!ORD_VEN_[CURRENT_ROLE_])throw new Error('No tienes permiso para ver las órdenes.');return CURRENT_ROLE_;}
// Pantalla de la pestaña Órdenes (archivo Ordenes.html).
function ordUi(){ordRol_();return HtmlService.createHtmlOutputFromFile('Ordenes').getContent();}
function ordInicio(){
  var rol=ordRol_();
  return {cierra:!!ORD_CIERRAN_[rol],hora:new Date().toISOString(),ordenes:ordLista_(plantaLeerRapido_(),Date.now())};
}
function ordCerrarO2(p){
  var rol=ordRol_();p=p||{};
  if(!ORD_CIERRAN_[rol])throw new Error('Tu usuario solo puede consultar.');
  var lock=prodLock_();
  try{
    var todas=plantaLeer_(),o=todas.filter(function(x){return x.id===String(p.id||'');})[0];if(!o)throw new Error('No existe la orden.');
    if(o.estado==='Cerrada'){
      if(o.o2===String(p.o2||'').trim())return ordResumen_(o); // doble clic o reintento
      throw new Error('La orden ya la cerró '+(o.o2Registro?o.o2Registro.por:'otra persona')+' con la O2 '+o.o2+'.');
    }
    if(o.estado!=='Por O2')throw new Error('Calidad todavía no ha liberado esta orden.');
    // plantaAplicar_ solo deja cerrar al jefe o supervisor de planta. Aquí también puede el jefe de despachos,
    // ya validado arriba; el evento queda registrado con su usuario y su rol reales.
    var fila=o._fila,r=plantaAplicar_('jefe_produccion',CURRENT_USER_,o,'cerrar_o2',{o2:p.o2},Date.now());r.orden._fila=fila;
    plantaGuardar_(r.orden,plantaCon_(todas,r.orden));plantaEvento_(r.orden,'cerrar_o2','',r.detalle);
    return ordResumen_(r.orden);
  }finally{lock.releaseLock();}
}
