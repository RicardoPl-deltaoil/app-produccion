// ===== Histórico de órdenes, para analizar datos =====
// Hoja nueva HISTORICO_ORDENES de ERP_PLANTA: una fila por orden con envasado terminado, con la hora de cada
// paso y los minutos que tardó. Se actualiza al cerrar con O2 y, una vez al día, la primera vez que alguien abre
// "Pedidos y órdenes" (así entran las que la planta termina en la app de siempre). Nunca borra filas ni toca
// otras hojas. Necesita PlantaErp (lee ERP_PLANTA) y OrdenesServidor (calcula los tiempos).

var HIST_HOJA_='HISTORICO_ORDENES';
var HIST_COLS_=['Orden','Origen','Estado','Fecha_programada','Producto','Codigo','Programadas','Envasadas','Aprobadas','Rechazadas','Lote','Operarios','Herramienta','Pedidos',
  'Pedido_hora','Programada_hora','Material_hora','Inicio_envasado','Fin_envasado','Calidad_hora','O2_hora','O2','Cerro',
  'Min_almacen','Min_envasado','Min_pausa','Pausas_por_motivo','Min_calidad','Min_por_O2','Min_total','Min_desde_pedido','Motivo_rechazo','Nota','Control_interno'];
var HIST_HORAS_={Pedido_hora:1,Programada_hora:1,Material_hora:1,Inicio_envasado:1,Fin_envasado:1,Calidad_hora:1,O2_hora:1};
var HIST_TEXTO_={Orden:1,Codigo:1,Lote:1,Operarios:1,Pedidos:1,Pausas_por_motivo:1,O2:1,Motivo_rechazo:1,Nota:1,Control_interno:1};

// ---------- lógica pura (se prueba en node) ----------
function histMin_(a,b){var m=(Date.parse(b)-Date.parse(a))/60000;return m>=0?Math.round(m):'';}
// Minutos de cada motivo de parada durante el envasado, p. ej. "Descanso Programado: 15; Falla de máquina: 20".
function histPausas_(o){
  var ini=Date.parse(o.inicio),fin=Date.parse(o.fin),m={};if(!(fin>ini))return '';
  (o.pausas||[]).concat((o.agenda||[]).map(function(g){return {inicio:g.inicio,fin:new Date(Date.parse(g.inicio)+g.minutos*60000).toISOString(),motivo:g.motivo};})).forEach(function(p){
    var min=Math.round((Math.min(Date.parse(p.fin),fin)-Math.max(Date.parse(p.inicio),ini))/60000);if(!(min>0))return;
    var k=String(p.motivo||'Sin motivo').split(' · ')[0];m[k]=(m[k]||0)+min;});
  return Object.keys(m).map(function(k){return k+': '+m[k];}).join('; ');
}
// pedidos: solicitudes programadas en esa orden. nombres: {código de operario: nombre}.
function histFila_(o,pedidos,nombres){
  var t=ordTiempos_(o),ped=pedidos||[];
  // Las que se programaron desde un pedido: esa hora es la de programación.
  var creadora=ped.filter(function(s){return s.cruce!=='si'&&s.decididoEn;}).map(function(s){return s.decididoEn;}).sort()[0];
  if(!t.programada&&creadora)t.programada=creadora;
  var pedido=ped.map(function(s){return s.creadoEn;}).filter(String).sort()[0]||'';
  var envasado=t.inicio&&t.fin,dia=o.fechaProgramada||(o.creadoEn?new Date(Date.parse(o.creadoEn)-18000000).toISOString().slice(0,10):'');
  var etiquetas=ped.map(function(s){return s.numero+' · '+s.cliente+' ('+s.cantidad+')';}).join(', ');
  var v={Orden:o.numero||o.id,Origen:o.origenErp&&!o.appId?'ERP_PLANTA':'App', // appId: la creó tu app
    // Las de ERP_PLANTA que no han pasado por calidad en la app salen como allí: Finalizada.
    Estado:o.origenErp&&o.estado==='En calidad'?'Finalizada':o.estado,Fecha_programada:dia,Producto:o.producto,Codigo:o.codigo||'',Programadas:o.plan,
    Envasadas:o.hechas,Aprobadas:o.aprobadas,Rechazadas:o.rechazadas,Lote:o.lote,Operarios:(o.operarios||[]).map(function(c){return (nombres||{})[c]||c;}).join(', '),
    Herramienta:o.herramienta,Pedidos:etiquetas,Pedido_hora:pedido,Programada_hora:t.programada,Material_hora:t.alistado,Inicio_envasado:t.inicio,Fin_envasado:t.fin,
    Calidad_hora:t.calidad,O2_hora:t.o2,O2:o.o2,Cerro:o.o2Registro&&o.o2Registro.por,
    Min_almacen:histMin_(t.programada,t.alistado),Min_envasado:histMin_(t.inicio,t.fin),Min_pausa:envasado?t.pausaMin:'',Pausas_por_motivo:histPausas_(o),Min_calidad:histMin_(t.fin,t.calidad),
    Min_por_O2:histMin_(t.calidad,t.o2),Min_total:histMin_(t.programada,t.o2),Min_desde_pedido:histMin_(pedido,t.o2),Motivo_rechazo:o.motivoRechazo,Nota:o.notaCierre||o.nota};
  // Si algo de esto cambia, la fila se vuelve a escribir (columna oculta).
  v.Control_interno=[o.estado,o.actualizadoEn,o.hechas,o.aprobadas,o.o2,t.inicio,t.fin,etiquetas].join('|');
  return HIST_COLS_.map(function(c){return v[c]==null?'':v[c];});
}
// Terminó el envasado (ya sea que esté en calidad, por O2 o cerrada).
function histTerminada_(o){return o.estado==='En calidad'||o.estado==='Por O2'||o.estado==='Cerrada';}

// ---------- servidor ----------
function histHoja_(){
  var ss=SpreadsheetApp.openById(PROD_ERP_ID_),sh=ss.getSheetByName(HIST_HOJA_);
  if(!sh){
    sh=ss.insertSheet(HIST_HOJA_);
    var faltan=HIST_COLS_.length-sh.getMaxColumns();if(faltan>0)sh.insertColumnsAfter(sh.getMaxColumns(),faltan); // una hoja nueva trae 26
    HIST_COLS_.forEach(function(c,i){var f=HIST_TEXTO_[c]?'@':HIST_HORAS_[c]?'dd/mm/yyyy hh:mm':c==='Fecha_programada'?'dd/mm/yyyy':'';if(f)sh.getRange(1,i+1,sh.getMaxRows(),1).setNumberFormat(f);});
    sh.getRange(1,1,1,HIST_COLS_.length).setValues([HIST_COLS_]);sh.setFrozenRows(1);sh.hideColumns(HIST_COLS_.length);
  }
  return sh;
}
function histCeldas_(f){
  var tz=SpreadsheetApp.openById(PROD_ERP_ID_).getSpreadsheetTimeZone();
  return f.map(function(v,i){
    var c=HIST_COLS_[i];if(v==='')return '';
    if(HIST_HORAS_[c])return new Date(v);
    if(c==='Fecha_programada')return Utilities.parseDate(v,tz,'yyyy-MM-dd');
    return typeof v==='string'&&/^[=+\-@]/.test(v)?"'"+v:v;
  });
}
// Pedidos de facturación por orden (guardan el ID de la orden o, en las de la app, a veces su número).
function histPedidos_(){
  var m={};if(typeof solLeer_!=='function')return m;
  solLeer_().forEach(function(s){if(s.estado==='Programada'&&s.ordenId)(m[s.ordenId]=m[s.ordenId]||[]).push(s);});
  return m;
}
function histDe_(m,o){return (m[o.id]||[]).concat(o.numero&&o.numero!==o.id?m[o.numero]||[]:[]);}
// Agrega las órdenes que faltan y reescribe las que cambiaron. Devuelve cuántas tocó.
function histAnotar_(ordenes){
  ordenes=ordenes.filter(function(o){return String(o.id).indexOf('PRUEBA-')!==0;}); // las de adminProbarAppPlanta
  if(!ordenes.length)return 0;
  var sh=histHoja_();
  if(sh.getMaxColumns()<HIST_COLS_.length||sh.getRange(1,1,1,HIST_COLS_.length).getDisplayValues()[0].join('|')!==HIST_COLS_.join('|'))
    throw new Error('Cambiaron las columnas de '+HIST_HOJA_+'. No se escribió nada: las columnas propias van a la derecha de las de siempre.');
  var n=Math.max(1,sh.getLastRow()),ids=sh.getRange(1,1,n,1).getDisplayValues(),marcas=sh.getRange(1,HIST_COLS_.length,n,1).getDisplayValues(),hay={};
  for(var i=1;i<n;i++)hay[String(ids[i][0]).trim()]={fila:i+1,marca:String(marcas[i][0])};
  var pedidos=histPedidos_(),nombres={},nuevas=[],cambiadas=0;
  try{plantaOperarios_().forEach(function(r){nombres[r[0]]=r[1];});}catch(e){}
  ordenes.forEach(function(o){
    var f=histFila_(o,histDe_(pedidos,o),nombres),ya=hay[String(f[0])];
    if(!ya)nuevas.push(f);
    else if(ya.marca!==f[f.length-1]){sh.getRange(ya.fila,1,1,f.length).setValues([histCeldas_(f)]);cambiadas++;}
  });
  if(nuevas.length){
    if(n+nuevas.length>sh.getMaxRows())sh.insertRowsAfter(sh.getMaxRows(),n+nuevas.length-sh.getMaxRows()+200);
    sh.getRange(n+1,1,nuevas.length,HIST_COLS_.length).setValues(nuevas.map(histCeldas_));
  }
  return nuevas.length+cambiadas;
}
// Todas las terminadas: las de APP_ORDENES y las que hay en ERP_PLANTA desde siempre.
function histSincronizar_(){
  var erp=erpOrdenes_(erpCrudo_(true),{ahora:Date.now(),desde:''});
  return histAnotar_(plantaLeerApp_().concat(erp).filter(histTerminada_));
}
function histAlDia_(){
  var p=authProps_(),hoy=Utilities.formatDate(new Date(),'America/Bogota','yyyy-MM-dd');
  if(p.getProperty('HIST_DIA')===hoy)return;
  var lock=prodLock_();
  // La marca va antes: si algo falla, se reintenta al otro día y no en cada ingreso.
  try{if(p.getProperty('HIST_DIA')===hoy)return;p.setProperty('HIST_DIA',hoy);histSincronizar_();}finally{lock.releaseLock();}
}
// Dirección de la hoja, para el enlace en Cerradas (vacía si todavía no existe).
function histUrl_(){
  var c=CacheService.getScriptCache(),u=c.get('histUrl');if(u)return u;
  var sh=SpreadsheetApp.openById(PROD_ERP_ID_).getSheetByName(HIST_HOJA_);if(!sh)return '';
  u='https://docs.google.com/spreadsheets/d/'+PROD_ERP_ID_+'/edit#gid='+sh.getSheetId();c.put('histUrl',u,21600);return u;
}
// Desde el editor: crea la hoja y trae todo lo que ya existe.
function adminCrearHistorico(){requireOwnerEditor_();Logger.log('Órdenes escritas o actualizadas en '+HIST_HOJA_+': '+histSincronizar_());}
