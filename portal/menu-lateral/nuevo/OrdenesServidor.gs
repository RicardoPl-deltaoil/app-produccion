// ===== Pedidos y órdenes (dentro de Producción, portal web) =====
// En qué etapa va cada orden y cada pedido de facturación, y cierre con la O2 de las que calidad ya liberó.
// Las órdenes salen de dos sitios:
//   - App de producción (APP_ORDENES): Almacén, Envasado, Calidad, Liberada y Cerrada con O2 (lógica de PlantaServidor).
//   - ERP_PLANTA › PROGRAMACION (solo lectura): Almacén, Envasado y Terminada. No registra calidad ni O2.
// Va al FINAL de la lista de archivos del proyecto (después de Código, PlantaServidor y SolicitudesServidor).

var ORD_VEN_={admin:1,control:1,analyst:1,gerencia:1,despachos:1,jefe_produccion:1,supervisor:1,aux_facturacion:1};
var ORD_TODAS_={admin:1,control:1,analyst:1,gerencia:1,despachos:1,jefe_produccion:1,supervisor:1}; // el auxiliar solo ve sus pedidos
var ORD_CIERRAN_={admin:1,control:1,despachos:1,jefe_produccion:1,supervisor:1};
var ORD_FUNCS_={ordUi:1,ordInicio:1,ordCerrarO2:1,ordAlertas:1,ordAlDia:1,ordHistorico:1};
var ORD_DIAS_CERRADAS_=30; // días que la pestaña Cerradas muestra sin pedir fechas; no se borra nada
var ORD_HIST_MAX_=1000;
var ORD_ERP_DIAS_=7;     // órdenes de ERP_PLANTA "Programada" más viejas que esto no se listan
var ORD_ERP_GUARDA_=60;  // días de órdenes terminadas que se leen, para el estado de los pedidos
var ORD_ERP_CADA_=10;    // segundos: cada cuánto se vuelve a leer ERP_PLANTA mientras alguien está mirando
(function(){
  if(typeof RPC_FUNCS_==='undefined')return;
  Object.keys(ORD_FUNCS_).forEach(function(f){RPC_FUNCS_[f]=1;}); // sin módulo: el permiso lo revisa ordRol_
})();

// ---------- lógica pura (se prueba en node) ----------
// El auxiliar, y el jefe de despachos que no tenga Producción asignada, ven en Producción solo "Pedidos y órdenes".
function ordSoloPedidos_(rol,mods){return rol==='aux_facturacion'||(rol==='despachos'&&(mods||[]).indexOf('produccion')<0);}
// Menú del portal. Solo agrega la opción Producción al jefe de despachos: no le asigna el módulo ni sus demás datos.
function ordPortalInfo_(rol,mods,info,catalogo){
  info.soloPedidos=ordSoloPedidos_(rol,mods);
  info.cierraO2=!!ORD_CIERRAN_[rol]&&ordPuedeVer_(rol,mods); // puede cerrar con la O2
  info.verOrdenes=ordPuedeVer_(rol,mods); // con la pantalla abierta, el portal le pregunta por cambios
  info.avisaOrdenes=info.verOrdenes&&!!(info.cierraO2||SOL_DECIDEN_[rol]||SOL_PIDEN_[rol]); // y si algo espera por él, también en otras pantallas
  if(info.soloPedidos&&rol==='despachos')info.modulos=catalogo.filter(function(m){return m.id==='produccion'||mods.indexOf(m.id)>=0;});
  return info;
}
function ordPuedeVer_(rol,mods){return !!ORD_VEN_[rol]&&(rol==='despachos'||(mods||[]).indexOf('produccion')>=0);}
function ordEtapa_(o){
  if(o.estado==='Programada')return o.material==='Listo'?'envasado':'almacen';
  if(o.estado==='En proceso'||o.estado==='Pausada')return 'envasado';
  if(o.estado==='En calidad')return 'calidad';
  if(o.estado==='Por O2')return 'liberada';
  return o.estado==='Cerrada'?'cerrada':'';
}
// Minutos en pausa durante el envasado: las reportadas y las programadas que cayeron dentro, sin contar dos veces.
function ordPausaMin_(o,ahora){
  var ini=Date.parse(o.inicio),fin=o.fin?Date.parse(o.fin):ahora;if(!(fin>ini))return 0;
  var tramos=(o.pausas||[]).concat(o.pausa?[{inicio:o.pausa.inicio}]:[]).map(function(p){return [Date.parse(p.inicio),p.fin?Date.parse(p.fin):fin];})
    .concat((o.agenda||[]).map(function(g){var i=Date.parse(g.inicio);return [i,i+g.minutos*60000];}))
    .map(function(t){return [Math.max(t[0],ini),Math.min(t[1],fin)];}).filter(function(t){return t[1]>t[0];}).sort(function(a,b){return a[0]-b[0];});
  var total=0,hasta=ini;
  tramos.forEach(function(t){if(t[1]>hasta){total+=t[1]-Math.max(t[0],hasta);hasta=t[1];}});
  return Math.round(total/60000);
}
// Hora de cada paso de una orden de la app. Vacío: todavía no pasa o no quedó registrado.
function ordTiempos_(o,ahora){
  // En las de ERP_PLANTA que no creó la app solo se sabe el día en que se programaron, no la hora.
  return {programada:o.programadaSinHora?'':o.creadoEn||'',alistado:o.alistado&&o.material!=='Pendiente'?o.alistado.en:'',inicio:o.inicio||'',fin:o.fin||'',
    pausaMin:o.inicio?ordPausaMin_(o,ahora||Date.now()):0,calidad:o.dictamen?o.dictamen.en:'',o2:o.o2Registro?o.o2Registro.en:''};
}
// Fecha 'yyyy-mm-dd' y hora 'h:mm:ss' de ERP_PLANTA (hora de Colombia) → ISO.
function ordHoraErp_(fecha,hora){
  var m=String(hora||'').match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);if(!m)return '';
  var d=new Date(fecha+'T'+('0'+m[1]).slice(-2)+':'+m[2]+':'+(m[3]||'00')+'-05:00');
  return isNaN(d.getTime())?'':d.toISOString();
}
function ordDeApp_(o){
  var d=o.dictamen||{};
  return {tiempos:ordTiempos_(o),origen:'app',id:o.id,numero:o.numero,etapa:ordEtapa_(o),estado:o.estado,material:o.material,codigo:o.codigo||'',producto:o.producto,plan:o.plan,
    fecha:o.fechaProgramada||String(o.creadoEn||'').slice(0,10),lote:o.lote||'',inicio:o.inicio||'',fin:o.fin||'',pausa:o.pausa?o.pausa.motivo:'',
    hechas:o.hechas==null?'':o.hechas,aprobadas:o.aprobadas==null?'':o.aprobadas,rechazadas:o.rechazadas==null?'':o.rechazadas,
    motivoRechazo:o.motivoRechazo||'',notaCierre:o.notaCierre||'',calidadPor:d.por||'',calidadEn:d.en||'',
    o2:o.o2||'',o2Por:o.o2Registro?o.o2Registro.por:'',o2En:o.o2Registro?o.o2Registro.en:''};
}
function ordFecha_(v){
  var m=String(v||'').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m?m[3]+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[1]).slice(-2):String(v||'').trim().slice(0,10);
}
// PROGRAMACION y PARADAS en texto (getDisplayValues) → órdenes por ID. Busca las columnas por nombre.
function ordDeErp_(prog,paradas){
  function cols(t,nombres){
    var h=(t[0]||[]).map(function(x){return String(x).trim().toUpperCase();});
    return nombres.map(function(n){var i=h.indexOf(n.toUpperCase());if(i<0)throw new Error('En ERP_PLANTA falta la columna '+n+'.');return i;});
  }
  var c=cols(prog,['ID_Orden','Fecha','ID_Ref','Cantidad_Programada','Estatus','Hora_Inicio','Hora_Fin','Cantidad_Real','Lote/Fecha FP','Fecha_Fin','Material_Alistado']);
  var pausas={};
  if(paradas&&paradas.length>1){var p=cols(paradas,['ID_Orden','Hora_Inicio_Parada','Hora_Fin_Parada','Motivo']);
    paradas.slice(1).forEach(function(r){var id=String(r[p[0]]).trim();if(id&&String(r[p[1]]).trim()&&!String(r[p[2]]).trim())pausas[id]=String(r[p[3]]).trim()||'sin motivo';});}
  var out={};
  prog.slice(1).forEach(function(r){
    var v=c.map(function(i){return String(r[i]==null?'':r[i]).trim();}),id=v[0],est=v[4].toLowerCase();if(!id)return;
    var alistado=v[10].toUpperCase()==='TRUE'||v[10].toUpperCase()==='VERDADERO';
    var etapa=est==='finalizada'?'terminada':est==='en proceso'?'envasado':est==='programada'?(alistado?'envasado':'almacen'):'';
    if(!etapa)return;
    var pausa=est==='en proceso'?(pausas[id]||''):'';
    // ERP_PLANTA solo deja la hora de envasado de las terminadas; no guarda programación, calidad ni O2.
    var fin=etapa==='terminada'?ordHoraErp_(ordFecha_(v[9]),v[6]):'',ini=fin?ordHoraErp_(ordFecha_(v[9]),v[5]):'';
    out[id]={tiempos:{programada:'',alistado:'',inicio:ini&&ini<=fin?ini:'',fin:fin,pausaMin:0,calidad:'',o2:''},origen:'erp',id:id,numero:id,etapa:etapa,estado:est==='en proceso'?(pausa?'Pausada':'En proceso'):v[4],material:alistado?'Listo':'Pendiente',
      codigo:'',producto:v[2],plan:v[3],fecha:ordFecha_(v[1]),lote:v[8],inicio:v[5],fin:etapa==='terminada'?ordFecha_(v[9]):'',hora:etapa==='terminada'?v[6]:'',
      hechas:v[7],pausa:pausa};
  });
  return out;
}
function ordNorm_(t){return String(t||'').replace(/\s+/g,' ').trim().toUpperCase();}
// La orden es del mismo producto que el pedido (por código en la app, por nombre en ERP_PLANTA).
function ordMismoProducto_(o,s){return (!!o.codigo&&o.codigo===s.codigo)||ordNorm_(o.producto)===ordNorm_(s.producto);}
// Junta los pedidos con su orden y arma la lista de órdenes según el rol.
function ordArmar_(rol,app,erp,pedidos,ahora,hoy){
  var deApp={},porOrden={};
  app.forEach(function(o){deApp[o.id]=o;if(o.numero)deApp[o.numero]=o;});
  pedidos.forEach(function(s){
    s.orden=null;if(s.estado!=='Programada'||!s.ordenId)return;
    var a=deApp[s.ordenId],k=a?a.id:s.ordenId;
    s.orden=a?ordDeApp_(a):(erp[s.ordenId]||null);
    (porOrden[k]=porOrden[k]||[]).push(s);
  });
  // Unidades ya pedidas de cada orden: una misma orden puede cubrir varios pedidos.
  var pedidas={};
  Object.keys(porOrden).forEach(function(k){pedidas[k]=porOrden[k].reduce(function(n,s){return n+(Number(s.cantidad)||0);},0);
    porOrden[k].forEach(function(s){if(s.orden)s.orden.pedidas=pedidas[k];});});
  if(!ORD_TODAS_[rol])return null;
  function dias(n){return new Date(Date.parse(hoy+'T00:00:00Z')-n*86400000).toISOString().slice(0,10);}
  var lim=ahora-ORD_DIAS_CERRADAS_*86400000,desde=dias(ORD_ERP_DIAS_);
  var lista=app.filter(function(o){var e=ordEtapa_(o);return e&&(e!=='cerrada'||Date.parse((o.o2Registro&&o.o2Registro.en)||o.actualizadoEn||o.creadoEn)>lim);}).map(ordDeApp_);
  Object.keys(erp).forEach(function(id){var o=erp[id];if(deApp[id])return; // cuando la app trabaja sobre ERP_PLANTA ya está
    if(o.etapa!=='terminada'&&(o.estado!=='Programada'||o.fecha>=desde))lista.push(o);});
  lista.forEach(function(o){var l=porOrden[o.id]||[];o.npedidos=l.length;o.pedidas=pedidas[o.id]||0;
    o.pedido=l.slice().sort(function(a,b){return String(a.numero).localeCompare(String(b.numero));}).map(function(s){return s.numero+' · '+s.cliente+' ('+s.cantidad+' und)';}).join(', ');});
  return lista.sort(function(a,b){return String(b.fecha).localeCompare(String(a.fecha))||String(a.numero).localeCompare(String(b.numero));});
}

// ---------- servidor ----------
function ordRol_(){if(!ordPuedeVer_(CURRENT_ROLE_,CURRENT_MODULES_))throw new Error('No tienes permiso para ver las órdenes.');return CURRENT_ROLE_;}
// Pantalla "Pedidos y órdenes" (archivo Ordenes.html).
function ordUi(){
  var html=HtmlService.createHtmlOutputFromFile('ProduccionMenu').getContent()+HtmlService.createHtmlOutputFromFile('Ordenes').getContent();
  // Quien programa también monta órdenes (archivo Montar.html).
  if(SOL_DECIDEN_[ordRol_()])html+=HtmlService.createHtmlOutputFromFile('Montar').getContent();
  return html;
}
// Lee ERP_PLANTA (solo las abiertas y las terminadas recientes), la deja en caché y anota su huella,
// que cambia solo si cambia lo que se muestra.
function ordErpLeer_(hoy){
  var ss=SpreadsheetApp.openById(PROD_ERP_ID_);
  function leer(n,cols){var sh=ss.getSheetByName(n);if(!sh)throw new Error('No está la hoja '+n+'.');
    return sh.getRange(1,1,Math.max(1,sh.getLastRow()),Math.min(cols,sh.getLastColumn())).getDisplayValues();}
  var todas=ordDeErp_(leer('PROGRAMACION',19),leer('PARADAS',8)),out={};
  var desde=new Date(Date.parse(hoy+'T00:00:00Z')-ORD_ERP_GUARDA_*86400000).toISOString().slice(0,10);
  Object.keys(todas).forEach(function(id){var o=todas[id];if(o.etapa!=='terminada'||o.fecha>=desde)out[id]=o;});
  var c=CacheService.getScriptCache();prodCachePut_('ordErp',out,600);
  c.put('ordErpSello',Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,JSON.stringify(out),Utilities.Charset.UTF_8)).slice(0,12),21600);
  c.put('ordErpFresco','1',ORD_ERP_CADA_);return out;
}
function ordErp_(hoy){
  if(CacheService.getScriptCache().get('ordErpFresco')){var hit=prodCacheGet_('ordErp');if(hit)return hit;}
  return ordErpLeer_(hoy);
}
// ---------- consulta de cambios (el mismo método de la app: un sello en caché) ----------
// La pantalla pregunta por el sello cada ~1 s y solo relee cuando cambia. El sello junta:
//   plantaVer_  lo que guardan la app y el portal sobre las órdenes (PlantaServidor);
//   solVer_     lo que guarda el portal sobre los pedidos;
//   ERP         la huella de ERP_PLANTA, que la app de siempre escribe sin pasar por aquí.
function ordErpSello_(){
  var c=CacheService.getScriptCache(),s=c.get('ordErpSello');
  if(s&&(c.get('ordErpFresco')||c.get('ordErpLeyendo')))return s; // vigente, o ya la está leyendo otra consulta
  c.put('ordErpLeyendo','1',15);
  try{ordErpLeer_(solHoy_());return c.get('ordErpSello')||'-';}
  catch(e){console.warn('ERP_PLANTA: '+e.message);s=s||'-';c.put('ordErpSello',s,21600);c.put('ordErpFresco','1',ORD_ERP_CADA_);return s;}
  finally{c.remove('ordErpLeyendo');}
}
function ordSello_(){return plantaVer_()+'|'+solVer_()+'|'+ordErpSello_();}
// La pregunta de la pantalla. No pasa por rpc: solo mira la caché (no lee usuarios ni hojas), para no gastar
// la cuota diaria de propiedades. El sello no dice nada del negocio: los datos siguen pidiendo permiso.
function ordVer(token){
  token=String(token||'');
  if(!/^[a-f0-9]{64}$/.test(token)||!CacheService.getScriptCache().get('sess_'+token))throw new Error('SESION_EXPIRADA');
  return ordSello_();
}
function ordInicio(){
  // El sello se toma antes de leer: si algo cambia mientras tanto, la siguiente consulta lo nota.
  var rol=ordRol_(),sello=ordSello_(),hoy=solHoy_(),erp={},aviso='';
  var out={sello:sello,rol:rol,hoy:hoy,cierra:!!ORD_CIERRAN_[rol],pide:false,decide:false,solicitudes:null};
  if(SOL_PIDEN_[rol]||SOL_DECIDEN_[rol]){
    var s=solInicio();out.usuario=s.usuario;out.pide=s.pide;out.decide=s.decide;out.solicitudes=s.solicitudes;out.productos=s.productos||null;out.herramientas=s.herramientas||null;
  }
  try{erp=ordErp_(hoy);}catch(e){aviso='No se pudo leer ERP_PLANTA: '+e.message;}
  // Para los demás roles los pedidos solo sirven para rotular cada orden con su número y cliente.
  var pedidos=out.solicitudes||solLeerRapido_().map(solPublica_);
  out.ordenes=ordArmar_(rol,plantaLeerRapido_(),erp,pedidos,Date.now(),hoy);
  // Quien no decide (auxiliar) recibe solo lo que pidió.
  if(out.solicitudes&&!out.decide)out.solicitudes=out.solicitudes.filter(function(s){return s.creadoPor===out.usuario;});
  out.aviso=aviso;out.hora=new Date().toISOString();
  if(ORD_TODAS_[rol]&&typeof histUrl_==='function')try{out.hojaHistorico=histUrl_();}catch(e){}
  return out;
}
// Copia diaria al histórico. La pantalla la pide después de pintar, para que no demore la primera carga del día.
function ordAlDia(){ordRol_();if(typeof histAlDia_==='function')histAlDia_();return true;}
// Lo que espera a quien está conectado, para el número del menú y los avisos, sin traer toda la pantalla.
function ordAlertas(){
  var rol=ordRol_(),out={sello:ordSello_(),cerrar:[],programar:[],mios:[]};
  if(ORD_CIERRAN_[rol])out.cerrar=plantaLeerRapido_().filter(function(o){return o.estado==='Por O2';})
    .map(function(o){return {id:o.id,texto:o.numero+' · '+o.producto};});
  if(!SOL_PIDEN_[rol]&&!SOL_DECIDEN_[rol])return out;
  var pedidos=solLeerRapido_().map(solPublica_);
  if(SOL_DECIDEN_[rol])out.programar=pedidos.filter(function(s){return s.estado==='Pendiente';})
    .map(function(s){return {id:s.id,mio:s.creadoPor===CURRENT_USER_,texto:s.numero+' · '+s.producto+' · '+s.cantidad+' und, pidió '+s.creadoPor};});
  if(SOL_PIDEN_[rol]){
    var mios=pedidos.filter(function(s){return s.creadoPor===CURRENT_USER_;}),erp={},hoy=solHoy_();
    try{erp=ordErp_(hoy);}catch(e){}
    ordArmar_(rol,plantaLeerRapido_(),erp,mios,Date.now(),hoy); // deja en cada pedido su orden
    out.mios=mios.map(function(s){return {id:s.id,numero:s.numero,estado:s.estado,etapa:s.orden?s.orden.etapa:'',motivo:s.motivo};});
  }
  return out;
}
// Cerradas de cualquier fecha (la del cierre, hora de Colombia), para la pestaña Cerradas.
function ordHistorico(p){
  if(!ORD_TODAS_[ordRol_()])throw new Error('No tienes permiso para ver las órdenes.');p=p||{};
  function dia(v){v=String(v||'');if(v&&!/^\d{4}-\d{2}-\d{2}$/.test(v))throw new Error('Revisa las fechas.');return v;}
  var desde=dia(p.desde),hasta=dia(p.hasta),pedidos={};
  solLeerRapido_().forEach(function(s){if(s.estado==='Programada'&&s.ordenId)(pedidos[s.ordenId]=pedidos[s.ordenId]||[]).push(s.numero+' · '+s.cliente+' ('+s.cantidad+' und)');});
  var todas=plantaLeerRapido_();if(plantaErp_())todas=todas.concat(plantaLeerApp_()); // las cerradas antes de pasar a ERP_PLANTA
  var lista=todas.filter(function(o){
    if(o.estado!=='Cerrada'||!o.o2Registro)return false;
    var d=new Date(Date.parse(o.o2Registro.en)-18000000).toISOString().slice(0,10);return (!desde||d>=desde)&&(!hasta||d<=hasta);
  }).map(function(o){var x=ordDeApp_(o);x.pedido=(pedidos[o.id]||[]).concat(o.numero!==o.id?pedidos[o.numero]||[]:[]).join(', ');return x;})
    .sort(function(a,b){return String(b.o2En).localeCompare(String(a.o2En));});
  return {desde:desde,hasta:hasta,total:lista.length,ordenes:lista.slice(0,ORD_HIST_MAX_)};
}
// La orden a la que se quiere cruzar un pedido: debe seguir activa y ser del mismo producto.
function ordParaCruzar_(s,ordenId){
  var a=plantaLeerRapido_().filter(function(x){return x.id===ordenId;})[0];
  var o=a?ordDeApp_(a):ordErp_(solHoy_())[ordenId];
  if(!o||!o.etapa||o.etapa==='cerrada'||o.etapa==='terminada'||!ordMismoProducto_(o,s))
    throw new Error('Esa orden ya no está activa o es de otro producto. Actualiza la lista.');
  return o;
}
function ordCerrarO2(p){
  var rol=ordRol_();p=p||{};
  if(!ORD_CIERRAN_[rol])throw new Error('Tu usuario solo puede consultar.');
  var lock=prodLock_();
  try{
    var todas=plantaLeer_(),o=todas.filter(function(x){return x.id===String(p.id||'');})[0];if(!o)throw new Error('No existe la orden.');
    if(o.estado==='Cerrada'){
      if(o.o2===String(p.o2||'').trim())return ordDeApp_(o); // doble clic o reintento
      throw new Error('La orden ya la cerró '+(o.o2Registro?o.o2Registro.por:'otra persona')+' con la O2 '+o.o2+'.');
    }
    if(o.estado!=='Por O2')throw new Error('Calidad todavía no ha liberado esta orden.');
    // plantaAplicar_ solo deja cerrar al jefe o supervisor de planta. Aquí también puede el jefe de despachos,
    // ya validado arriba; el evento queda registrado con su usuario y su rol reales.
    var fila=o._fila,r=plantaAplicar_('jefe_produccion',CURRENT_USER_,o,'cerrar_o2',{o2:p.o2},Date.now());r.orden._fila=fila;
    plantaGuardar_(r.orden,plantaCon_(todas,r.orden),o);plantaEvento_(r.orden,'cerrar_o2','',r.detalle);
    return ordDeApp_(r.orden);
  }finally{lock.releaseLock();}
}
