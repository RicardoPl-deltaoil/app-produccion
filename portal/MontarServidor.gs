// ===== Montar órdenes desde el portal (Producción › Pedidos y órdenes) =====
// El jefe de producción monta órdenes una por una o desde un archivo plano. Cada orden es una fila de
// ERP_PLANTA › PROGRAMACION, columnas A:Q (R y S las calcula la hoja; no se crean ni renombran hojas).
// Lo montado queda anotado en PRODUCCION_PORTAL_REGISTRO, pestaña APP_CARGAS (una fila por orden):
// con esa lista se puede quitar una orden o deshacer una carga, solo mientras nadie la haya iniciado.
// Las funciones que llama la pantalla se anuncian en SOL_FUNCS_ (SolicitudesServidor.gs).

var MON_HOJA_='APP_CARGAS';
var MON_COLS_=['carga','orden','creadaEn','creadaPor','origen','archivo','huella','codigo','producto','cantidad','fecha','herramienta','prioridad','lote','observaciones','estado','quitadaEn','quitadaPor','copia'];
var MON_CAB_=['ID_Orden','Fecha','ID_Ref','Cantidad_Programada','Herramienta','Estatus','Hora_Inicio','Hora_Fin','Cantidad_Real','Observaciones','Prioridad','Lote/Fecha FP'];
var MON_MAX_=200;
var MON_DIAS_CARGAS_=14; // días que la pantalla muestra las cargas por archivo

// ---------- lógica pura (se prueba en node) ----------
function monTexto_(v){return String(v==null?'':v).replace(/[\u0000-\u001f]+/g,' ').trim();}
function monNorm_(v){return monTexto_(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').toUpperCase();}
function monIso_(v){var m=String(v||'').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);return m?m[3]+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[1]).slice(-2):'';}
// Separa un texto en filas y campos (comillas dobles como en Excel). Cada fila recuerda su línea.
function monPartir_(t,sep){
  var filas=[],campos=[],campo='',comillas=false,linea=1,inicio=1;
  function cerrar(){campos.push(campo);filas.push({linea:inicio,campos:campos});campos=[];campo='';}
  for(var i=0;i<t.length;i++){var c=t[i];
    if(c==='\n')linea++;
    if(comillas){if(c==='"'){if(t[i+1]==='"'){campo+='"';i++;}else comillas=false;}else campo+=c;}
    else if(c==='"'&&!campo)comillas=true;
    else if(c===sep){campos.push(campo);campo='';}
    else if(c==='\n'){cerrar();inicio=linea;}
    else if(c!=='\r')campo+=c;
  }
  if(campo||campos.length)cerrar();
  return filas;
}
// Lee el archivo plano: {error, filas}. Separador: el que más aparezca en los títulos (; tabulador o ,).
function monLeerArchivo_(texto){
  var t=String(texto||'').replace(/^\ufeff/,'');
  function mal(m){return {error:m,filas:[]};}
  if(!t.trim())return mal('El archivo está vacío.');
  if(t.length>300000)return mal('El archivo es demasiado grande para una carga de órdenes.');
  var titulos=t.split('\n')[0],sep=[';','\t',','].sort(function(a,b){return titulos.split(b).length-titulos.split(a).length;})[0];
  var filas=monPartir_(t,sep),cab=filas[0].campos.map(function(x){return monNorm_(x).replace(/[^A-Z0-9]/g,'');});
  function col(){for(var i=0;i<arguments.length;i++){var k=cab.indexOf(arguments[i]);if(k>=0)return k;}return -1;}
  var ix={producto:col('CODIGO','CODIGOPRODUCTO','PRODUCTO','REFERENCIA'),cantidad:col('CANTIDAD','CANT','UNIDADES'),fecha:col('FECHA','FECHAPROGRAMADA'),
    prioridad:col('PRIORIDAD'),herramienta:col('HERRAMIENTA'),lote:col('LOTE','LOTEFECHAFP'),observaciones:col('OBSERVACIONES','OBS','NOTA')};
  if(ix.producto<0)return mal('Falta la columna producto (o código) en la primera línea.');
  if(ix.cantidad<0)return mal('Falta la columna cantidad en la primera línea.');
  var datos=filas.slice(1).filter(function(f){return f.campos.some(function(x){return x.trim();});});
  if(!datos.length)return mal('El archivo no tiene filas para montar.');
  if(datos.length>MON_MAX_)return mal('El archivo tiene '+datos.length+' filas y se admiten hasta '+MON_MAX_+'. Pártelo en dos.');
  return {error:'',filas:datos.map(function(f){
    var r={linea:f.linea,sug:true};Object.keys(ix).forEach(function(k){r[k]=ix[k]<0?'':monTexto_(f.campos[ix[k]]);});return r;})};
}
// cat: {lista:[[código,nombre,pp,factor]],porCodigo,porNombre,ultima:{nombre:herramienta}}
function monIndice_(lista){
  var c={lista:lista,porCodigo:{},porNombre:{},ultima:{}};
  lista.forEach(function(p){c.porCodigo[p[0].replace(/^0+/,'')]=p;c.porNombre[monNorm_(p[1])]=p;});
  return c;
}
// El producto cuyo nombre comparte más palabras con lo escrito (al menos 6 de cada 10).
function monParecido_(texto,lista){
  var palabras=monNorm_(texto).split(' ').filter(String),mejor=null,nota=0;
  lista.forEach(function(p){
    var nombre=' '+monNorm_(p[1])+' ',n=palabras.filter(function(w){return nombre.indexOf(' '+w+' ')>=0;}).length/palabras.length;
    if(n>=0.6&&(n>nota||(n===nota&&p[1].length<mejor[1].length))){mejor=p;nota=n;}
  });
  return mejor&&{codigo:mejor[0],nombre:mejor[1]};
}
function monCantidad_(v){
  var t=String(v).replace(/\s/g,'');
  if(/^\d{1,3}(\.\d{3})+(,0+)?$/.test(t))t=t.replace(/\./g,''); // 1.200 es mil doscientos
  var m=t.match(/^(\d+)([.,]0+)?$/),n=m?Number(m[1]):0;
  return n>=1&&n<=999999?n:0;
}
function monFecha_(v){
  var t=monTexto_(v),m=t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/),a,mes,d;
  if(m){a=+m[1];mes=+m[2];d=+m[3];}
  else{m=t.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4}|\d{2})$/);if(!m)return '';d=+m[1];mes=+m[2];a=+m[3];if(a<100)a+=2000;}
  var f=new Date(Date.UTC(a,mes-1,d));
  return f.getUTCMonth()===mes-1&&f.getUTCDate()===d?f.toISOString().slice(0,10):'';
}
// Una fila revisada: los campos ya convertidos (o como venían, si tienen error) y sus errores.
function monFila_(cruda,cat,hoy,defecto){
  cruda=cruda||{};
  var f={linea:Number(cruda.linea)||0,errores:[],avisos:[],codigo:'',nombre:'',pp:'',galones:0,sugerida:false,parecido:null,sug:false};
  ['producto','cantidad','fecha','herramienta','prioridad','lote','observaciones'].forEach(function(k){f[k]=monTexto_(cruda[k]);});
  function error(campo,texto){f.errores.push({campo:campo,texto:texto});}
  f.sinFecha=!f.fecha; // toma la de pantalla; se recalcula si la cambian
  var p=null,t=f.producto;
  if(!t)error('producto','Falta el producto.');
  else if(/^\d+([.,]\d+)?\s*E\+?\d+$/i.test(t))error('producto','Excel dañó el código ('+t+'). Pon esa columna como texto y vuelve a guardar el archivo.');
  else{
    p=/^\d+$/.test(t)?cat.porCodigo[t.replace(/^0+/,'')]:cat.porNombre[monNorm_(t)];
    if(!p){f.parecido=/^\d+$/.test(t)?null:monParecido_(t,cat.lista);error('producto','No existe ese producto en REFERENCIAS.');}
  }
  if(p){f.codigo=p[0];f.nombre=p[1];f.pp=p[2];f.producto=p[0];}
  var n=monCantidad_(f.cantidad);
  if(n){f.cantidad=n;if(p)f.galones=Math.round(n*p[3]*100)/100;}else error('cantidad','La cantidad debe ser un número entero mayor que cero.');
  var iso=monFecha_(f.fecha||defecto);
  if(!iso)error('fecha',f.fecha?'Fecha mal escrita (dd/mm/aaaa).':'Escoge la fecha.');
  else{f.fecha=iso;if(iso<hoy)error('fecha','La fecha ya pasó.');}
  if(!f.prioridad)f.prioridad=1;
  else if(/^\d{1,2}$/.test(f.prioridad)&&Number(f.prioridad)>=1)f.prioridad=Number(f.prioridad);
  else error('prioridad','La prioridad va de 1 a 99.');
  if(f.herramienta){
    var h=PLANTA_HERRAMIENTAS_.filter(function(x){return monNorm_(x)===monNorm_(f.herramienta);})[0];
    if(h)f.herramienta=h;else error('herramienta','Herramienta desconocida. Usa '+PLANTA_HERRAMIENTAS_.join(', ')+'.');
  }else if(cruda.sug!==false){
    if(p){f.herramienta=cat.ultima[p[1]]||'';f.sugerida=!!f.herramienta;}else f.sug=true; // se sugiere cuando se sepa el producto
  }
  if(f.lote.length>80)error('lote','El lote es muy largo (máximo 80).');
  if(f.observaciones.length>300)error('observaciones','Las observaciones son muy largas (máximo 300).');
  if(/^EJEMPLO: BORRA/.test(monNorm_(f.observaciones)))error('observaciones','Es una fila de ejemplo de la plantilla: quítala, o borra esa nota si la orden es real.');
  return f;
}
// prog: filas de PROGRAMACION como se ven en la hoja, sin los títulos.
function monAbiertas_(prog){
  return prog.filter(function(r){return r[0]&&(r[5]==='Programada'||r[5]==='En Proceso');})
    .map(function(r){return [String(r[2]).trim(),monIso_(r[1]),Number(String(r[3]).replace(',','.'))||0,String(r[0]).trim()];});
}
function monUltima_(prog){
  var m={};prog.forEach(function(r){var h=String(r[4]||'').trim();if(r[2]&&h)m[String(r[2]).trim()]=h;});return m;
}
// Lo que identifica una fila cargada (no cuentan la herramienta ni la prioridad, que se pueden sugerir distinto).
function monClave_(f){return [f.codigo,f.cantidad,f.fecha,f.lote,f.observaciones].join('|');}
// reg: lo que ya montó el portal, para marcar las filas que se cargaron antes desde un archivo.
// Los ID_Orden que hoy están en PROGRAMACION: lo que alguien borró a mano de la hoja ya no cuenta como cargado.
function monIds_(prog){var m={};prog.forEach(function(r){var id=String(r[0]||'').trim();if(id)m[id]=1;});return m;}
function monRevisar_(crudas,cat,prog,hoy,defecto,reg){
  cat.ultima=monUltima_(prog);
  var vivas=monIds_(prog),cargadas={};(reg||[]).forEach(function(r){if(r.origen==='archivo'&&r.estado==='lista'&&vivas[r.orden])cargadas[monClave_(r)]=r;});
  var filas=crudas.map(function(c){return monFila_(c,cat,hoy,defecto);}),iguales={},abiertas=monAbiertas_(prog);
  function clave(f){return f.codigo&&!f.errores.length?[f.codigo,f.fecha,f.cantidad].join('|'):'';}
  filas.forEach(function(f){var k=clave(f);if(k)(iguales[k]=iguales[k]||[]).push(f.linea);});
  filas.forEach(function(f){
    var otras=(iguales[clave(f)]||[]).filter(function(l){return l!==f.linea;});
    if(otras.length)f.avisos.push('Está repetida en el archivo (fila '+otras.join(', ')+').');
    var antes=f.errores.length?null:cargadas[monClave_(f)];
    f.yaCargada=!!antes;
    var ya=f.nombre&&abiertas.filter(function(a){return a[0]===f.nombre&&a[1]===f.fecha;})[0];
    if(antes){var d=monDia_(antes.creadaEn);f.avisos.push('Ya se cargó el '+d.slice(8,10)+'/'+d.slice(5,7)+' desde '+(antes.archivo||'un archivo')+'.');}
    else if(ya)f.avisos.push('Ya hay una orden abierta de este producto para ese día ('+ya[3]+', '+ya[2]+' und).');
  });
  return filas;
}
// Fila A:Q de PROGRAMACION. r = fila del registro; fecha = objeto Date en la zona de la hoja.
function monFilaErp_(r,fecha){
  return [r.orden,fecha,r.producto,Number(r.cantidad),r.herramienta,'Programada','','','',r.observaciones,Number(r.prioridad),r.lote,'','','','','']
    .map(function(v){return typeof v==='string'&&/^[=+\-@]/.test(v)?"'"+v:v;});
}

// ---------- servidor ----------
function monDia_(iso){return Utilities.formatDate(new Date(iso),'America/Bogota','yyyy-MM-dd');}
function monRol_(){if(!SOL_DECIDEN_[CURRENT_ROLE_])throw new Error('No tienes permiso para montar órdenes.');}
function monErp_(){return SpreadsheetApp.openById(PROD_ERP_ID_);}
// REFERENCIAS de ERP_PLANTA (solo lectura): código, nombre, PP y galones por unidad.
function monCatalogo_(){
  var lista=prodCacheGet_('monProductos');
  if(!lista){
    var sh=monErp_().getSheetByName('REFERENCIAS');if(!sh)throw new Error('No está la hoja REFERENCIAS.');
    var vistos={};
    lista=sh.getRange(2,1,Math.max(1,sh.getLastRow()-1),4).getDisplayValues()
      .map(function(r){return [String(r[0]).trim(),String(r[1]).trim(),String(r[2]).trim(),Number(String(r[3]).replace(',','.'))||0];})
      .filter(function(r){if(!r[0]||!r[1]||vistos[r[0]])return false;vistos[r[0]]=1;return true;})
      .sort(function(a,b){return a[1].localeCompare(b[1]);});
    prodCachePut_('monProductos',lista,600);
  }
  return monIndice_(lista);
}
function monHojaProg_(){var sh=monErp_().getSheetByName('PROGRAMACION');if(!sh)throw new Error('No está la hoja PROGRAMACION.');return sh;}
// PROGRAMACION como se ve (A:S), con los títulos comprobados.
function monLeerProg_(){
  var sh=monHojaProg_(),v=sh.getRange(1,1,Math.max(1,sh.getLastRow()),19).getDisplayValues();
  MON_CAB_.forEach(function(c,i){if(String(v[0][i]).trim()!==c)throw new Error('Las columnas de PROGRAMACION cambiaron (falta '+c+'). No se escribió nada.');});
  return v;
}
function monHoja_(){
  var ss=prodRegistro_(),sh=ss.getSheetByName(MON_HOJA_);
  if(!sh){sh=ss.insertSheet(MON_HOJA_);sh.getRange(1,1,1,MON_COLS_.length).setValues([MON_COLS_]);sh.setFrozenRows(1);
    sh.getRange(1,1,sh.getMaxRows(),MON_COLS_.length).setNumberFormat('@');} // todo como texto
  return sh;
}
function monRegistroLeer_(){
  var sh=monHoja_(),n=sh.getLastRow();if(n<2)return [];
  return sh.getRange(2,1,n-1,MON_COLS_.length).getDisplayValues().map(function(r,i){var o={_fila:i+2};MON_COLS_.forEach(function(c,j){o[c]=r[j];});return o;});
}
// Guarda las filas nuevas (sin _fila) al final, de una vez, y las ya leídas en su sitio.
function monRegistroGuardar_(regs){
  var sh=monHoja_(),nuevas=regs.filter(function(r){return !r._fila;});
  function valores(o){return MON_COLS_.map(function(c){var v=o[c]==null?'':String(o[c]);return /^[=+\-@]/.test(v)?"'"+v:v;});}
  if(nuevas.length){
    var desde=sh.getLastRow()+1;
    if(desde+nuevas.length-1>sh.getMaxRows())sh.insertRowsAfter(sh.getMaxRows(),nuevas.length+100);
    sh.getRange(desde,1,nuevas.length,MON_COLS_.length).setNumberFormat('@').setValues(nuevas.map(valores));
    nuevas.forEach(function(r,i){r._fila=desde+i;});
  }
  regs.filter(function(r){return nuevas.indexOf(r)<0;}).forEach(function(r){sh.getRange(r._fila,1,1,MON_COLS_.length).setNumberFormat('@').setValues([valores(r)]);});
  SpreadsheetApp.flush();
}
// Misma huella = mismas filas y fechas.
function monHuella_(filas){
  var t=filas.map(monClave_).sort().join('\n');
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,t,Utilities.Charset.UTF_8));
}
// Una carga por archivo anterior con las mismas filas, de la que no se ha quitado ninguna y que sigue en la hoja
// (o que se quedó a medias: esa se termina).
function monPrevia_(huella,reg,carga,vivas){
  var por={};
  reg.forEach(function(r){if(r.origen==='archivo'&&r.huella===huella&&r.carga!==carga)(por[r.carga]=por[r.carga]||[]).push(r);});
  var id=Object.keys(por).filter(function(k){return por[k].every(function(r){return r.estado!=='quitada';})
    &&por[k].some(function(r){return r.estado==='escribiendo'||vivas[r.orden];});})[0];
  return id?{carga:id,filas:por[id],escribiendo:por[id].some(function(r){return r.estado==='escribiendo';})}:null;
}
function monYaCargado_(p){
  var r=p.filas[0],cuando=Utilities.formatDate(new Date(r.creadaEn),'America/Bogota','yyyy-MM-dd HH:mm:ss');
  return 'Estas mismas filas ya se cargaron el '+cuando.slice(8,10)+'/'+cuando.slice(5,7)+' a las '+cuando.slice(11,16)+' ('+p.filas.length+' órdenes, por '+r.creadaPor+'). No se montó nada.';
}
function monLimpiar_(){
  try{var c=CacheService.getScriptCache();['prodDatos_n','prodErpParaApp_n','ordErp_n','ordErpFresco','erpCrudo_n','erpSello'].forEach(function(k){c.remove(k);});}catch(e){}
}
function monLog_(accion,regs){
  try{prodLog_(Utilities.formatDate(new Date(),'America/Bogota','yyyy-MM-dd HH:mm:ss'),regs.map(function(r){
    return {accion:accion,orden:r.orden,antes:'',despues:r.producto+' × '+r.cantidad};}));}catch(e){}
}
// Escribe las órdenes que todavía no estén. Inserta filas nuevas en vez de usar las vacías del final: si la app
// de planta escribe en ese momento, su fila se corre hacia abajo en vez de quedar pisada. Al final comprueba.
function monEscribir_(regs){
  var sh=monHojaProg_(),tz=monErp_().getSpreadsheetTimeZone();
  for(var intento=0;;intento++){
    var v=monLeerProg_(),hay={},ultima=1;
    for(var i=1;i<v.length;i++){var id=String(v[i][0]).trim();if(id)hay[id]=1;if(id||String(v[i][2]).trim())ultima=i+1;}
    var faltan=regs.filter(function(r){return !hay[r.orden];});
    if(!faltan.length)return;
    if(intento===3)throw new Error('No quedaron todas las órdenes en PROGRAMACION. Vuelve a intentar: las que ya están no se repiten.');
    var filas=faltan.map(function(r){return monFilaErp_(r,Utilities.parseDate(r.fecha,tz,'yyyy-MM-dd'));}),n=filas.length;
    sh.insertRowsAfter(ultima,n);
    sh.getRange(ultima+1,2,n,1).setNumberFormat('d/m/yyyy');
    sh.getRange(ultima+1,10,n,1).setNumberFormat('@');
    sh.getRange(ultima+1,12,n,1).setNumberFormat('@');
    sh.getRange(ultima+1,1,n,filas[0].length).setValues(filas);
    SpreadsheetApp.flush();
  }
}
// Termina de escribir lo pendiente de una carga y devuelve su resumen. Sirve también para un reintento.
function monTerminar_(carga,regs,repetida){
  var pendientes=regs.filter(function(r){return r.estado==='escribiendo';});
  if(pendientes.length){
    try{monEscribir_(pendientes);}finally{monLimpiar_();}
    pendientes.forEach(function(r){r.estado='lista';});monRegistroGuardar_(pendientes);
    // Si la app de producción ya trabaja sobre ERP_PLANTA, queda la hora en que se programó.
    if(typeof erpModo_==='function'&&erpModo_())pendientes.forEach(function(r){try{erpAnotar_(r.orden,{creadoEn:r.creadaEn,creadoPor:r.creadaPor});}catch(e){console.warn('Seguimiento: '+e.message);}});
    monLog_('montar orden',pendientes);
  }
  var cat=monCatalogo_(),galones=0;
  var ordenes=regs.map(function(r){var p=cat.porCodigo[r.codigo.replace(/^0+/,'')];galones+=p?Number(r.cantidad)*p[3]:0;
    return {id:r.orden,producto:r.producto,cantidad:Number(r.cantidad),fecha:r.fecha,herramienta:r.herramienta,prioridad:Number(r.prioridad)};});
  return {carga:carga,repetida:repetida,ordenes:ordenes,galones:Math.round(galones*100)/100};
}
// p = {texto, fecha} al subir el archivo, o {filas, fecha} al corregir en pantalla. No escribe nada.
function monRevisar(p){
  monRol_();p=p||{};
  var crudas=p.filas;
  if(!crudas){var a=monLeerArchivo_(p.texto);if(a.error)return {errorArchivo:a.error,filas:[],yaCargado:null};crudas=a.filas;}
  if(!Array.isArray(crudas)||crudas.length>MON_MAX_)throw new Error('Se admiten hasta '+MON_MAX_+' filas.');
  var reg=monRegistroLeer_(),prog=monLeerProg_().slice(1),filas=monRevisar_(crudas,monCatalogo_(),prog,solHoy_(),monTexto_(p.fecha),reg);
  var previa=filas.length?monPrevia_(monHuella_(filas),reg,'',monIds_(prog)):null;
  return {errorArchivo:'',filas:filas,yaCargado:previa&&!previa.escribiendo?{texto:monYaCargado_(previa)}:null};
}
// p = {id, origen:'una'|'archivo', archivo, fecha, filas}. id lo pone la pantalla: repetirlo no duplica.
function monMontar(p){
  monRol_();p=p||{};
  var id=String(p.id||'').replace(/[^A-Za-z0-9-]/g,'').slice(0,40),origen=p.origen==='una'?'una':'archivo',crudas=Array.isArray(p.filas)?p.filas:[];
  if(!crudas.length)throw new Error('No hay órdenes para montar.');
  if(crudas.length>(origen==='una'?1:MON_MAX_))throw new Error('Se admiten hasta '+MON_MAX_+' filas.');
  if(!id)throw new Error('Falta el identificador de la carga.');
  var lock=prodLock_();
  try{
    var reg=monRegistroLeer_(),mias=reg.filter(function(r){return r.carga===id;});
    if(mias.length)return monTerminar_(id,mias,true);
    var prog=monLeerProg_().slice(1),filas=monRevisar_(crudas,monCatalogo_(),prog,solHoy_(),monTexto_(p.fecha));
    var mala=filas.filter(function(f){return f.errores.length;})[0];
    if(mala)throw new Error('La fila '+mala.linea+' tiene un error: '+mala.errores[0].texto);
    var huella=monHuella_(filas);
    if(origen==='archivo'){
      var previa=monPrevia_(huella,reg,id,monIds_(prog));
      if(previa){if(previa.escribiendo)return monTerminar_(previa.carga,previa.filas,true);throw new Error(monYaCargado_(previa));}
    }
    var usados={},ahora=new Date().toISOString();prog.forEach(function(r){usados[String(r[0]).trim()]=1;});reg.forEach(function(r){usados[r.orden]=1;});
    var nuevas=filas.map(function(f){
      var orden;do{orden=Utilities.getUuid().replace(/-/g,'').slice(0,8);}while(usados[orden]);usados[orden]=1;
      return {carga:id,orden:orden,creadaEn:ahora,creadaPor:CURRENT_USER_,origen:origen,archivo:monTexto_(p.archivo).slice(0,80),huella:huella,codigo:f.codigo,producto:f.nombre,
        cantidad:f.cantidad,fecha:f.fecha,herramienta:f.herramienta,prioridad:f.prioridad,lote:f.lote,observaciones:f.observaciones,estado:'escribiendo',quitadaEn:'',quitadaPor:'',copia:''};
    });
    monRegistroGuardar_(nuevas); // primero queda anotado: si se corta, el reintento sabe qué falta
    return monTerminar_(id,nuevas,false);
  }finally{lock.releaseLock();}
}
// Cómo va cada orden de PROGRAMACION. 'por iniciar' es la única que se puede quitar.
function monEstados_(prog){
  var ss=monErp_(),tocada={},out={};
  ['PARADAS','REGISTRO_OPERARIOS'].forEach(function(n){
    var sh=ss.getSheetByName(n);if(!sh)return;
    var v=sh.getRange(1,1,Math.max(1,sh.getLastRow()),2).getDisplayValues();
    if(String(v[0][1]).trim()!=='ID_Orden')throw new Error('En ERP_PLANTA › '+n+' cambiaron las columnas. No se hizo nada.');
    v.forEach(function(r){tocada[String(r[1]).trim()]=1;});
  });
  var seg=ss.getSheetByName('APP_SEGUIMIENTO'); // material que el almacén ya alistó con la app
  if(seg)seg.getRange(1,1,Math.max(1,seg.getLastRow()),3).getDisplayValues().forEach(function(r){if(r[2]==='Por aprobar'||r[2]==='Listo')tocada[String(r[0]).trim()]=1;});
  prog.forEach(function(r,i){
    var id=String(r[0]).trim();if(!id)return;
    var inicio=String(r[6]).trim(),fin=String(r[7]).trim(); // algunas traen inicio = fin de relleno
    var estado=r[5]==='Finalizada'?'finalizada':(r[5]!=='Programada'||String(r[8]).trim()||(inicio&&inicio!==fin)||tocada[id])?'en proceso':'por iniciar';
    out[id]={fila:i+2,valores:r,estado:estado};
  });
  return out;
}
// Quita de PROGRAMACION las órdenes del registro que cumplan el filtro y que nadie haya iniciado.
function monBorrar_(filtro){
  var lock=prodLock_();
  try{
    var regs=monRegistroLeer_().filter(function(r){return r.estado!=='quitada'&&filtro(r);}),out={encontradas:regs.length,quitadas:0,yaNoEstaban:0,quedan:[],pedidos:[]};
    if(!regs.length)return out;
    var est=monEstados_(monLeerProg_().slice(1)),borrar=[],fuera=[];
    regs.forEach(function(r){
      var e=est[r.orden];
      if(!e)fuera.push(r);
      else if(e.estado!=='por iniciar')out.quedan.push({producto:r.producto,cantidad:Number(r.cantidad),motivo:e.estado==='finalizada'?'ya terminó':'ya empezó en planta'});
      else{r.copia=JSON.stringify(e.valores);borrar.push({r:r,fila:e.fila});}
    });
    monRegistroGuardar_(borrar.map(function(x){return x.r;})); // la copia queda antes de borrar
    var sh=monHojaProg_();
    try{
      borrar.sort(function(a,b){return b.fila-a.fila;}).forEach(function(x){ // de abajo hacia arriba
        var fila=x.fila;
        if(String(sh.getRange(fila,1).getDisplayValues()[0][0]).trim()!==x.r.orden){ // alguien movió las filas
          fila=monLeerProg_().map(function(v){return String(v[0]).trim();}).indexOf(x.r.orden)+1;if(!fila)return;
        }
        sh.deleteRow(fila);
      });
      SpreadsheetApp.flush();
    }finally{monLimpiar_();}
    var hechas=borrar.map(function(x){return x.r;});
    out.quitadas=hechas.length;out.yaNoEstaban=fuera.length;
    var ahora=new Date().toISOString(),ids={};
    hechas.concat(fuera).forEach(function(r){r.estado='quitada';r.quitadaEn=ahora;r.quitadaPor=CURRENT_USER_;ids[r.orden]=1;});
    monRegistroGuardar_(hechas.concat(fuera));
    monLog_('quitar orden',hechas);
    // Un pedido cruzado con una orden quitada vuelve a quedar por programar.
    solLeer_().forEach(function(s){
      if(s.estado!=='Programada'||!ids[s.ordenId])return;
      s.estado='Pendiente';s.ordenId='';s.fechaProgramada='';s.cruce='';s.decididoPor='';s.decididoEn='';solGuardar_(s);out.pedidos.push(s.numero);
    });
    return out;
  }finally{lock.releaseLock();}
}
function monQuitar(p){
  monRol_();var id=String((p||{}).id||'');
  var r=monBorrar_(function(x){return x.orden===id;});
  if(!r.encontradas)throw new Error('Esa orden no la montó el portal (o ya se había quitado).');
  if(r.quedan.length)throw new Error('Esa orden '+r.quedan[0].motivo+': no se quita.');
  return r;
}
function monDeshacer(p){
  monRol_();var carga=String((p||{}).carga||'');
  var r=monBorrar_(function(x){return x.carga===carga;});
  if(!r.encontradas)throw new Error('Esa carga no existe o ya se deshizo.');
  return r;
}
// Lo que necesita la pantalla: productos, sugerencias, órdenes abiertas y lo que se ha montado.
function monInicio(){
  monRol_();
  var hoy=solHoy_(),cat=monCatalogo_(),prog=monLeerProg_().slice(1),est=monEstados_(prog),reg=monRegistroLeer_();
  function orden(r){var estado=r.estado==='quitada'?'quitada':est[r.orden]?est[r.orden].estado:'no está';
    return {id:r.orden,producto:r.producto,cantidad:Number(r.cantidad),fecha:r.fecha,herramienta:r.herramienta,prioridad:Number(r.prioridad),estado:estado,quitable:estado==='por iniciar'};}
  var limite=new Date().getTime()-MON_DIAS_CARGAS_*86400000,cargas={},orden_=[];
  reg.forEach(function(r){
    if(r.origen!=='archivo'||!(Date.parse(r.creadaEn)>limite))return;
    if(!cargas[r.carga]){cargas[r.carga]={carga:r.carga,archivo:r.archivo,en:r.creadaEn,por:r.creadaPor,ordenes:[],quitables:0};orden_.push(r.carga);}
    var o=orden(r);cargas[r.carga].ordenes.push(o);if(o.quitable)cargas[r.carga].quitables++;
  });
  return {hoy:hoy,productos:cat.lista,herramientas:PLANTA_HERRAMIENTAS_,ultima:monUltima_(prog),
    abiertas:monAbiertas_(prog).filter(function(a){return a[1]>=hoy;}),
    hoyUna:reg.filter(function(r){return r.origen==='una'&&r.estado!=='quitada'&&monDia_(r.creadaEn)===hoy;}).reverse().slice(0,30).map(orden),
    cargas:orden_.reverse().slice(0,10).map(function(k){return cargas[k];})};
}
