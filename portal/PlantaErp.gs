// ===== La app de producción trabajando sobre ERP_PLANTA =====
// Apagado mientras no exista la propiedad PLANTA_ERP: la app sigue en APP_ORDENES, como hoy.
// Se prende desde el editor:
//   adminErpConsulta()  La app muestra las órdenes de ERP_PLANTA y guarda material, calidad y O2 en la hoja
//                       nueva APP_SEGUIMIENTO. No escribe en las hojas que usa la app de siempre.
//   adminErpCompleto()  Además crea, inicia, pausa y cierra en PROGRAMACION, PARADAS y REGISTRO_OPERARIOS,
//                       con el mismo formato de la app de siempre. Cada orden se trabaja en una sola app.
//   adminErpApagar()    Vuelve a APP_ORDENES. No borra nada.
// Nunca crea, mueve ni renombra columnas de las hojas que ya existían.

var ERP_SEG_='APP_SEGUIMIENTO';
var ERP_SEG_COLS_=['ID_Orden','Estado','Material','Aprobadas','Rechazadas','Motivo_Rechazo','Calidad_Por','Calidad_Fecha','O2','O2_Por','O2_Fecha','Actualizado','json'];
// Lo que la app sabe de una orden y no cabe en las hojas de siempre.
var ERP_EXTRAS_=['appId','creadoPor','creadoEn','asignados','empaque','alistado','materialAceptado','devolucion','agenda','iniciadaPor','inicioSinMaterial','cerradaPor','notaCierre','incompleta','aprobadas','rechazadas','motivoRechazo','dictamen','liberadaDespachos','o2','o2Registro','estado','actualizadoEn'];
var ERP_DIAS_PROG_=7; // una "Programada" más vieja que esto, que la app no haya tocado, no se muestra
// Lo que en modo consulta se sigue registrando en la app de siempre.
var ERP_DE_PLANTA_={crear:1,iniciar:1,pausar:1,reanudar:1,cerrar:1,programar_pausa:1,reasignar:1,anular:1};
var ERP_COLS_PROG_=['ID_Orden','Fecha','ID_Ref','Cantidad_Programada','Herramienta','Estatus','Hora_Inicio','Hora_Fin','Cantidad_Real','Observaciones','Prioridad','Lote/Fecha FP','Equipo_Envasado','Fecha_Fin','Pesos_referencia','Material_Alistado','Ref_PP','Galones_Programados'];
var ERP_COLS_PARADAS_=['ID_Parada','ID_Orden','Hora_Inicio_Parada','Hora_Fin_Parada','Motivo','Detalle'];
var ERP_COLS_REG_=['ID_Registro','ID_Orden','Codigo_Operario','Hora_Inicio_Operario','Hora_Fin_Operario'];
// Cómo se escribe cada columna de PROGRAMACION: texto, número, fecha, hora o casilla.
var ERP_TIPOS_={ID_Orden:'t',Fecha:'d',ID_Ref:'t',Cantidad_Programada:'n',Herramienta:'t',Estatus:'t',Hora_Inicio:'h',Hora_Fin:'h',Cantidad_Real:'n',
  Observaciones:'t',Prioridad:'n','Lote/Fecha FP':'t',Equipo_Envasado:'t',Fecha_Fin:'d',Pesos_referencia:'t',Material_Alistado:'b'};

// ---------- lógica pura (se prueba en node) ----------
function erpNorm_(t){return String(t||'').replace(/\s+/g,' ').trim().toUpperCase();}
function erpFecha_(v){var m=String(v||'').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);return m?m[3]+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[1]).slice(-2):'';}
// Fecha 'yyyy-mm-dd' y hora 'h:mm:ss' de la hoja (Colombia, sin cambio de horario) → ISO.
function erpIso_(fecha,hora){
  var m=String(hora||'').trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);if(!m||!fecha)return '';
  var d=new Date(fecha+'T'+('0'+m[1]).slice(-2)+':'+m[2]+':'+(m[3]||'00')+'-05:00');return isNaN(d.getTime())?'':d.toISOString();
}
function erpLocal_(iso){return new Date(Date.parse(iso)-18000000).toISOString();}
function erpDia_(iso){return erpLocal_(iso).slice(0,10);}
function erpHora_(iso){return erpLocal_(iso).slice(11,19).replace(/^0/,'');}
function erpLegible_(iso){if(!iso)return '';var l=erpLocal_(iso);return l.slice(8,10)+'/'+l.slice(5,7)+'/'+l.slice(0,4)+' '+erpHora_(iso);}
// La hoja guarda horas sin fecha: se toma el día de la referencia, o el siguiente si queda muy atrás.
function erpDespues_(ref,hora){
  var x=erpIso_(erpDia_(ref),hora);
  return x&&Date.parse(x)<Date.parse(ref)-43200000?new Date(Date.parse(x)+86400000).toISOString():x;
}
function erpNum_(v){
  var t=String(v==null?'':v).trim();if(!t)return null;
  if(/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t))t=t.replace(/\./g,'');
  var n=Number(t.replace(',','.'));return isFinite(n)?n:null;
}
function erpPesos_(t){
  function uno(re){var m=String(t||'').match(re);return m?erpNum_(m[1]):null;}
  return {min:uno(/M.NIMO\s*([\d.,]+)/i),optimo:uno(/.PTIMO\s*([\d.,]+)/i),max:uno(/M.XIMO\s*([\d.,]+)/i)};
}
function erpPesosTexto_(p){
  p=p||{};function v(x){return x==null?'':x;}
  return p.min!=null||p.optimo!=null||p.max!=null?'PESO MÌNIMO '+v(p.min)+' PESO ÒPTIMO '+v(p.optimo)+' PESO MÀXIMO '+v(p.max)+' ':'';
}
function erpColumnas_(tabla,hoja,nombres){
  var h=(tabla[0]||[]).map(function(x){return erpNorm_(x);}),ix={};
  nombres.forEach(function(n){var i=h.indexOf(erpNorm_(n));if(i<0)throw new Error('En ERP_PLANTA › '+hoja+' falta la columna '+n+'. No se hizo nada.');ix[n]=i;});
  return ix;
}
function erpObjetos_(tabla,hoja,nombres){
  var ix=erpColumnas_(tabla,hoja,nombres);
  return tabla.slice(1).map(function(r){var o={};nombres.forEach(function(n){o[n]=String(r[ix[n]]==null?'':r[ix[n]]).trim();});return o;});
}
function erpPorOrden_(filas){var m={};filas.forEach(function(r){if(r.ID_Orden)(m[r.ID_Orden]=m[r.ID_Orden]||[]).push(r);});return m;}
function erpSegLeer_(tabla){
  var m={};(tabla||[]).slice(1).forEach(function(r){var id=String(r[0]).trim();if(!id)return;try{m[id]=JSON.parse(r[ERP_SEG_COLS_.length-1]||'{}');}catch(e){m[id]={};}});
  return m;
}
// Una fila de PROGRAMACION con sus paradas, operarios y lo guardado aparte → orden con la forma que usa la app.
function erpOrden_(r,x,paradas,registros,codigos,opt){
  var id=r.ID_Orden,est=r.Estatus.toLowerCase();if(!id||(est!=='programada'&&est!=='en proceso'&&est!=='finalizada'))return null;
  var tocada=!!x;x=x||{};
  var fecha=erpFecha_(r.Fecha),fechaFin=erpFecha_(r.Fecha_Fin),dia0=erpIso_(fecha,'0:00:00');
  if(!tocada&&est==='programada'&&fecha<opt.desdeProg)return null;
  if(!tocada&&est==='finalizada'&&(fechaFin||fecha)<opt.desde)return null; // terminadas antes de prender: historia
  var exactas={},inicio='',fin='';
  if(est==='finalizada'){
    if(x.fin&&erpHora_(x.fin)===r.Hora_Fin.replace(/^0/,'')){fin=x.fin;exactas.fin=1;}else fin=erpIso_(fechaFin||fecha,r.Hora_Fin);
  }
  if(est!=='programada'&&r.Hora_Inicio){ // las "Programada" a veces traen horas de relleno
    if(x.inicio&&erpHora_(x.inicio)===r.Hora_Inicio.replace(/^0/,'')){inicio=x.inicio;exactas.inicio=1;}
    else if(est==='finalizada'){inicio=erpIso_(fechaFin||fecha,r.Hora_Inicio);if(inicio>fin)inicio='';}
    else{inicio=erpIso_(opt.hoy,r.Hora_Inicio);if(Date.parse(inicio)>opt.ahora)inicio=new Date(Date.parse(inicio)-86400000).toISOString();}
  }
  var base=inicio||dia0,pausas=[],pausa=null;
  (paradas||[]).forEach(function(p){
    var ini=base&&erpDespues_(base,p.Hora_Inicio_Parada);if(!ini)return;
    var motivo=p.Motivo+(p.Detalle?' · '+p.Detalle:'');
    if(p.Hora_Fin_Parada)pausas.push({inicio:ini,fin:erpDespues_(ini,p.Hora_Fin_Parada),motivo:motivo,programada:false});
    else if(est==='en proceso')pausa={inicio:ini,motivo:motivo,por:''};
  });
  var ops=(registros||[]).map(function(g){
    var o={codigo:g.Codigo_Operario,inicio:base?erpDespues_(base,g.Hora_Inicio_Operario):''};
    if(g.Hora_Fin_Operario)o.fin=erpDespues_(o.inicio||base,g.Hora_Fin_Operario);return o;
  });
  // Un dictamen no vale si la orden se volvió a terminar después (la reabrieron en la app de siempre).
  var vale=(x.estado==='Por O2'||x.estado==='Cerrada')&&!(x.dictamen&&fin&&Date.parse(fin)>Date.parse(x.dictamen.en)+900000);
  var estado=est==='programada'?'Programada':est==='en proceso'?(pausa?'Pausada':'En proceso'):(vale?x.estado:'En calidad');
  var plan=erpNum_(r.Cantidad_Programada)||0,galones=erpNum_(r.Galones_Programados);
  var o={id:id,numero:id,estado:estado,material:/^(TRUE|VERDADERO)$/i.test(r.Material_Alistado)?'Listo':x.material||'Pendiente',
    codigo:codigos[erpNorm_(r.ID_Ref)]||'',producto:r.ID_Ref,plan:plan,asignados:x.asignados||[],fechaProgramada:fecha,nota:r.Observaciones,
    operarios:r.Equipo_Envasado.split(',').map(function(c){return c.trim();}).filter(String),herramienta:r.Herramienta,prioridad:erpNum_(r.Prioridad),
    lote:r['Lote/Fecha FP'],pesos:erpPesos_(r.Pesos_referencia),refNombre:r.ID_Ref,refPP:r.Ref_PP,factorGalones:plan&&galones?galones/plan:null,
    empaque:x.empaque||[],agenda:x.agenda||[],pausas:pausas,registroOperarios:ops,exactas:exactas,origenErp:true,
    creadoPor:x.creadoPor||'',creadoEn:x.creadoEn||dia0,programadaSinHora:!x.creadoEn,actualizadoEn:x.actualizadoEn||fin||inicio||dia0};
  if(pausa)o.pausa=pausa;if(inicio)o.inicio=inicio;if(fin)o.fin=fin;
  if(est==='finalizada'){var real=erpNum_(r.Cantidad_Real);o.hechas=real==null?plan:real;}
  ['appId','alistado','materialAceptado','devolucion','iniciadaPor','inicioSinMaterial','cerradaPor','notaCierre','incompleta'].forEach(function(k){if(x[k]!=null)o[k]=x[k];});
  // Lo de calidad y la O2 solo vale mientras la orden siga terminada.
  if(estado==='Por O2'||estado==='Cerrada')['aprobadas','rechazadas','motivoRechazo','dictamen','liberadaDespachos','o2','o2Registro'].forEach(function(k){if(x[k]!=null)o[k]=x[k];});
  return o;
}
// datos: {prog, paradas, registro, seg, refs} como getDisplayValues. opt: {ahora (ms), desde 'yyyy-mm-dd'}.
function erpOrdenes_(datos,opt){
  var iso=new Date(opt.ahora).toISOString();
  var o={ahora:opt.ahora,desde:opt.desde,hoy:erpDia_(iso),desdeProg:erpDia_(new Date(opt.ahora-ERP_DIAS_PROG_*86400000).toISOString())};
  var prog=erpObjetos_(datos.prog,'PROGRAMACION',ERP_COLS_PROG_);
  var paradas=erpPorOrden_(erpObjetos_(datos.paradas,'PARADAS',ERP_COLS_PARADAS_));
  var registros=erpPorOrden_(erpObjetos_(datos.registro,'REGISTRO_OPERARIOS',ERP_COLS_REG_));
  var seg=erpSegLeer_(datos.seg),codigos={};
  (datos.refs||[]).slice(1).forEach(function(r){var n=erpNorm_(r[1]);if(n&&!codigos[n])codigos[n]=prodCod13_(r[0]);});
  return prog.map(function(r){return erpOrden_(r,seg[r.ID_Orden],paradas[r.ID_Orden],registros[r.ID_Orden],codigos,o);}).filter(Boolean);
}
// Qué se guarda aparte.
function erpExtras_(o,antes){
  var x={};
  ERP_EXTRAS_.forEach(function(k){var v=o[k];if(v==null||v===''||(Array.isArray(v)&&!v.length))return;x[k]=v;});
  if(o.programadaSinHora)delete x.creadoEn;
  if(o.alistado||o.devolucion||o.materialAceptado)x.material=o.material;
  // Las horas exactas (con fecha) solo se guardan si las puso la app.
  ['inicio','fin'].forEach(function(k){if(o[k]&&(!antes||antes[k]!==o[k]||(antes.exactas||{})[k]))x[k]=o[k];});
  return x;
}
// Qué cambió en una orden → qué escribir en las hojas de siempre. Solo las celdas que cambian.
function erpCambios_(antes,o){
  function estatus(e){return e==='Programada'?'Programada':e==='En proceso'||e==='Pausada'?'En Proceso':'Finalizada';}
  var c={prog:{},pausasNuevas:[],cerrarPausas:'',opsNuevos:[],opsCerrados:[]};
  if(estatus(antes.estado)!==estatus(o.estado))c.prog.Estatus=estatus(o.estado);
  if(antes.estado==='Programada'&&o.inicio){c.prog.Hora_Inicio=o.inicio;c.prog.Hora_Fin='';}
  if(o.fin&&o.fin!==antes.fin){c.prog.Hora_Fin=o.fin;c.prog.Fecha_Fin=o.fin;c.prog.Cantidad_Real=o.hechas;}
  if((o.operarios||[]).join()!==(antes.operarios||[]).join())c.prog.Equipo_Envasado=(o.operarios||[]).join(' , ');
  if((o.lote||'')!==(antes.lote||''))c.prog['Lote/Fecha FP']=o.lote||'';
  if(o.material==='Listo'&&antes.material!=='Listo')c.prog.Material_Alistado=true;
  if(o.pausa&&!antes.pausa)c.pausasNuevas.push({inicio:o.pausa.inicio,fin:'',motivo:o.pausa.motivo});
  if(antes.pausa&&!o.pausa){var u=(o.pausas||[])[(o.pausas||[]).length-1];c.cerrarPausas=(u&&u.fin)||o.actualizadoEn;}
  // Al cerrar, las pausas programadas que cayeron dentro del envasado quedan en PARADAS.
  if(o.fin&&o.fin!==antes.fin&&o.inicio)(o.agenda||[]).forEach(function(g){
    var i=Date.parse(g.inicio),ff=Date.parse(o.fin);
    if(i>=Date.parse(o.inicio)&&i<ff)c.pausasNuevas.push({inicio:g.inicio,fin:new Date(Math.min(i+g.minutos*60000,ff)).toISOString(),motivo:g.motivo});});
  function clave(g){return g.codigo+'|'+g.inicio;}
  var habia={};(antes.registroOperarios||[]).forEach(function(g){habia[clave(g)]=g;});
  (o.registroOperarios||[]).forEach(function(g){var a=habia[clave(g)];
    if(!a)c.opsNuevos.push(g);else if(g.fin&&!a.fin)c.opsCerrados.push(g);});
  return c;
}

// ---------- servidor ----------
// Se guarda en caché: la app pregunta cada segundo y las propiedades del script tienen cupo diario.
function erpModo_(){
  var c=CacheService.getScriptCache(),m=c.get('erpModo');
  if(!m){m=authProps_().getProperty('PLANTA_ERP')||'no';c.put('erpModo',m,600);}
  return m==='consulta'||m==='completo'?m:'';
}
function erpPermitir_(accion){
  if(erpModo_()==='consulta'&&ERP_DE_PLANTA_[accion])throw new Error('Esto todavía se registra en la app de siempre. Aquí van el material, calidad y la O2.');
  if(accion==='anular')throw new Error('Las órdenes de ERP_PLANTA se anulan en la app de siempre.');
}
function erpHoja_(n){var sh=SpreadsheetApp.openById(PROD_ERP_ID_).getSheetByName(n);if(!sh)throw new Error('No está la hoja '+n+' en ERP_PLANTA.');return sh;}
function erpCrudo_(fresco){
  if(!fresco){var hit=prodCacheGet_('erpCrudo');if(hit)return hit;}
  var ss=SpreadsheetApp.openById(PROD_ERP_ID_);
  function leer(n,cols){var sh=ss.getSheetByName(n);if(!sh)return [];return sh.getRange(1,1,Math.max(1,sh.getLastRow()),Math.min(cols,sh.getMaxColumns())).getDisplayValues();}
  var d={prog:leer('PROGRAMACION',19),paradas:leer('PARADAS',12),registro:leer('REGISTRO_OPERARIOS',12),seg:leer(ERP_SEG_,ERP_SEG_COLS_.length),refs:leer('REFERENCIAS',2)};
  prodCachePut_('erpCrudo',d,10);return d;
}
// La app de siempre escribe sin avisar: cada 10 s se revisa si las hojas cambiaron.
function erpSello_(){
  var c=CacheService.getScriptCache(),v=c.get('erpSello');if(v)return v;
  v=Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,JSON.stringify(erpCrudo_(true)),Utilities.Charset.UTF_8)).slice(0,12);
  c.put('erpSello',v,10);return v;
}
function erpLeer_(fresco){
  var ahora=Date.now(),desde=authProps_().getProperty('PLANTA_ERP_DESDE')||erpDia_(new Date(ahora).toISOString());
  var lista=erpOrdenes_(erpCrudo_(fresco),{ahora:ahora,desde:desde}),saldos=null;
  // Empaque de las que siguen en planta y no lo tienen guardado.
  lista.forEach(function(o){
    if(!PLANTA_ESTADOS_ACTIVOS_[o.estado]||o.empaque.length||!o.codigo)return;
    try{
      if(!saldos){saldos={};prodEmpaque_().filas.forEach(function(r){if(r[0]==='0001')saldos[r[1]]=(saldos[r[1]]||0)+r[3];});}
      o.empaque=plantaCalcEmpaque_(plantaFormula_(o.codigo),o.plan,saldos);
    }catch(e){console.warn('Empaque de '+o.id+': '+e.message);}
  });
  return lista;
}
// ----- escritura -----
function erpPoner_(rango,tipo,v){
  if(v===''||v==null){rango.setValue('');return;}
  if(tipo==='h'){var l=erpLocal_(v);rango.setNumberFormat('h:mm:ss').setValue((Number(l.slice(11,13))*3600+Number(l.slice(14,16))*60+Number(l.slice(17,19)))/86400);}
  else if(tipo==='d'){var tz=SpreadsheetApp.openById(PROD_ERP_ID_).getSpreadsheetTimeZone(),dia=v.length>10?erpDia_(v):v;rango.setNumberFormat('d/m/yyyy').setValue(Utilities.parseDate(dia,tz,'yyyy-MM-dd'));}
  else if(tipo==='t'){v=String(v);rango.setNumberFormat('@').setValue(/^[=+\-@]/.test(v)?"'"+v:v);}
  else rango.setValue(v);
}
function erpColA_(sh){return sh.getRange(1,1,Math.max(1,sh.getLastRow()),1).getDisplayValues();}
function erpFilaDe_(col,id){for(var i=1;i<col.length;i++)if(String(col[i][0]).trim()===id)return i+1;return 0;}
// Primera fila libre después de la última con ID. No se usa appendRow: las fórmulas de R y S lo mandan al fondo.
function erpLibre_(sh,col){var u=1;for(var i=col.length-1;i>0;i--)if(String(col[i][0]).trim()){u=i+1;break;}if(u+1>sh.getMaxRows())sh.insertRowsAfter(sh.getMaxRows(),100);return u+1;}
function erpNuevoId_(col){var usados={};(col||[]).forEach(function(r){usados[String(r[0]).trim()]=1;});var id;do{id=Utilities.getUuid().replace(/-/g,'').slice(0,8);}while(usados[id]);return id;}
// Posición de cada columna por su nombre. La del ID tiene que seguir siendo la A: con ella se buscan las filas.
function erpEncabezado_(sh,hoja,columnas){
  var ix=erpColumnas_(sh.getRange(1,1,1,Math.min(19,sh.getMaxColumns())).getDisplayValues(),hoja,columnas);
  if(ix[columnas[0]]!==0)throw new Error('En ERP_PLANTA › '+hoja+' la columna '+columnas[0]+' ya no está de primera. No se hizo nada.');
  return ix;
}
function erpCrearFila_(o){
  var sh=erpHoja_('PROGRAMACION'),ix=erpEncabezado_(sh,'PROGRAMACION',ERP_COLS_PROG_),col=erpColA_(sh);
  if(erpFilaDe_(col,o.id))throw new Error('La orden '+o.id+' ya existe en PROGRAMACION.');
  var fila=erpLibre_(sh,col),v={ID_Orden:o.id,Fecha:o.fechaProgramada||erpDia_(o.creadoEn),ID_Ref:o.refNombre,Cantidad_Programada:o.plan,Herramienta:o.herramienta,Estatus:'Programada',
    Observaciones:o.nota,Prioridad:o.prioridad,'Lote/Fecha FP':o.lote,Equipo_Envasado:(o.operarios||[]).join(' , '),Pesos_referencia:erpPesosTexto_(o.pesos)};
  Object.keys(v).forEach(function(k){if(v[k]!==''&&v[k]!=null)erpPoner_(sh.getRange(fila,ix[k]+1),ERP_TIPOS_[k],v[k]);});
}
function erpAgregar_(hoja,columnas,valores){
  var sh=erpHoja_(hoja),ix=erpEncabezado_(sh,hoja,columnas),col=erpColA_(sh),fila=erpLibre_(sh,col);
  valores[0]=erpNuevoId_(col);
  valores.forEach(function(v,i){if(v!==''&&v!=null)erpPoner_(sh.getRange(fila,ix[columnas[i]]+1),/^Hora_/.test(columnas[i])?'h':'t',v);});
}
// Pone la hora final en las filas abiertas de esa orden (y de ese operario, si se pide).
function erpCerrarFilas_(hoja,columnas,id,codigo,cuando){
  var sh=erpHoja_(hoja),ix=erpEncabezado_(sh,hoja,columnas),v=sh.getRange(1,1,Math.max(1,sh.getLastRow()),Math.min(12,sh.getMaxColumns())).getDisplayValues();
  var ini=ix[columnas.filter(function(c){return /^Hora_Inicio/.test(c);})[0]],fin=ix[columnas.filter(function(c){return /^Hora_Fin/.test(c);})[0]];
  for(var i=1;i<v.length;i++){var r=v[i];
    if(String(r[ix.ID_Orden]).trim()===id&&(!codigo||String(r[ix.Codigo_Operario]).trim()===codigo)&&String(r[ini]).trim()&&!String(r[fin]).trim())erpPoner_(sh.getRange(i+1,fin+1),'h',cuando);
  }
}
function erpAplicarCambios_(id,c){
  if(Object.keys(c.prog).length){
    var sh=erpHoja_('PROGRAMACION'),ix=erpEncabezado_(sh,'PROGRAMACION',ERP_COLS_PROG_),fila=erpFilaDe_(erpColA_(sh),id);
    if(!fila)throw new Error('La orden '+id+' ya no está en PROGRAMACION.');
    Object.keys(c.prog).forEach(function(k){erpPoner_(sh.getRange(fila,ix[k]+1),ERP_TIPOS_[k],c.prog[k]);});
  }
  if(c.cerrarPausas)erpCerrarFilas_('PARADAS',ERP_COLS_PARADAS_,id,'',c.cerrarPausas);
  c.pausasNuevas.forEach(function(p){var m=String(p.motivo||''),k=m.indexOf(' · ');erpAgregar_('PARADAS',ERP_COLS_PARADAS_,['',id,p.inicio,p.fin,k>0?m.slice(0,k):m,k>0?m.slice(k+3):'']);});
  c.opsCerrados.forEach(function(g){erpCerrarFilas_('REGISTRO_OPERARIOS',ERP_COLS_REG_,id,g.codigo,g.fin);});
  c.opsNuevos.forEach(function(g){erpAgregar_('REGISTRO_OPERARIOS',ERP_COLS_REG_,['',id,g.codigo,g.inicio,g.fin||'']);});
}
function erpSegHoja_(){
  var ss=SpreadsheetApp.openById(PROD_ERP_ID_),sh=ss.getSheetByName(ERP_SEG_);
  if(!sh){sh=ss.insertSheet(ERP_SEG_);sh.getRange(1,1,sh.getMaxRows(),ERP_SEG_COLS_.length).setNumberFormat('@');
    sh.getRange(1,1,1,ERP_SEG_COLS_.length).setValues([ERP_SEG_COLS_]);sh.setFrozenRows(1);}
  return sh;
}
// Guarda (o completa) la fila de la orden en APP_SEGUIMIENTO.
function erpAnotar_(id,x){
  var sh=erpSegHoja_(),col=erpColA_(sh),fila=erpFilaDe_(col,id)||erpLibre_(sh,col),d=x.dictamen||{},r=x.o2Registro||{};
  var v=[id,x.estado||'',x.material||'',x.aprobadas,x.rechazadas,x.motivoRechazo||'',d.por||'',erpLegible_(d.en),x.o2||'',r.por||'',erpLegible_(r.en),erpLegible_(x.actualizadoEn),JSON.stringify(x)]
    .map(function(y){y=y==null?'':String(y);return /^[=+\-@]/.test(y)?"'"+y:y;});
  sh.getRange(fila,1,1,v.length).setNumberFormat('@').setValues([v]);
}
// Reemplaza a la escritura de APP_ORDENES. antes: la orden como estaba al leerla.
function erpGuardar_(o,antes){
  if(!antes)antes=erpLeer_(true).filter(function(x){return x.id===o.id;})[0];
  if(erpModo_()==='completo'){
    if(antes)erpAplicarCambios_(o.id,erpCambios_(antes,o));else erpCrearFila_(o);
  }else if(!antes)throw new Error('La orden ya no está en ERP_PLANTA.');
  erpAnotar_(o.id,erpExtras_(o,antes));
  SpreadsheetApp.flush();
  var c=CacheService.getScriptCache();c.remove('erpSello');c.remove('erpCrudo_n');
}

// ----- desde el editor -----
function erpPrender_(modo){
  requireOwnerEditor_();
  erpOrdenes_(erpCrudo_(true),{ahora:Date.now(),desde:erpDia_(new Date().toISOString())}); // si falta una columna, no se prende
  erpSegHoja_();
  var p=authProps_();
  if(!p.getProperty('PLANTA_ERP_DESDE'))p.setProperty('PLANTA_ERP_DESDE',erpDia_(new Date().toISOString()));
  p.setProperty('PLANTA_ERP',modo);CacheService.getScriptCache().put('erpModo',modo,600);plantaMarcar_();
  Logger.log('La app de producción trabaja sobre ERP_PLANTA en modo '+modo+' desde '+p.getProperty('PLANTA_ERP_DESDE')+'.');
}
function adminErpConsulta(){erpPrender_('consulta');}
function adminErpCompleto(){erpPrender_('completo');}
function adminErpApagar(){
  requireOwnerEditor_();var p=authProps_();p.deleteProperty('PLANTA_ERP');p.deleteProperty('PLANTA_ERP_DESDE');CacheService.getScriptCache().remove('erpModo');plantaMarcar_();
  Logger.log('La app de producción volvió a APP_ORDENES. No se borró nada.');
}
