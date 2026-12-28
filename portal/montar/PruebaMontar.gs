// Prueba de UNA orden contra ERP_PLANTA, para correr desde el editor de Apps Script (solo el propietario).
// BORRAR este archivo del editor antes de publicar una versión.
//   1. adminPruebaMontarPoner  : monta una orden de prueba y revisa la hoja. La orden queda puesta.
//   2. adminPruebaMontarQuitar : la quita y revisa que las demás filas sigan igual.
var PRUEBA_OBS_='PRUEBA DEL PORTAL - NO PRODUCIR';
var PRUEBA_FOTO_='pruebaMontarFoto';

function pruebaComo_(fn){
  requireOwnerEditor_();
  CURRENT_ROLE_='jefe_produccion';CURRENT_USER_='prueba-portal';CURRENT_MODULES_=['produccion'];
  try{var r=fn();Logger.log(JSON.stringify(r,null,1));return r;}
  finally{CURRENT_ROLE_='';CURRENT_USER_='';CURRENT_MODULES_=[];}
}
function pruebaPendientes_(){return monRegistroLeer_().filter(function(r){return r.observaciones===PRUEBA_OBS_&&r.estado!=='quitada';});}
// PROGRAMACION como se ve: una huella por ID_Orden, y las dos fórmulas de R y S.
function pruebaFoto_(){
  var filas={};
  monLeerProg_().slice(1).forEach(function(r){
    var id=String(r[0]).trim();
    if(id)filas[id]=Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,r.join('\u0001'),Utilities.Charset.UTF_8));
  });
  return {filas:filas,formulas:monHojaProg_().getRange(1,18,1,2).getFormulas()[0].join(' | ')};
}
// Qué cambió entre dos fotos, sin contar la orden de prueba.
function pruebaCambios_(antes,despues,orden){
  var mal=[];
  Object.keys(antes.filas).forEach(function(id){if(id!==orden&&despues.filas[id]!==antes.filas[id])mal.push((despues.filas[id]?'Cambió la fila ':'Falta la fila ')+id+'.');});
  Object.keys(despues.filas).forEach(function(id){if(id!==orden&&!antes.filas[id])mal.push('Apareció otra orden: '+id+'.');});
  if(despues.formulas!==antes.formulas)mal.push('Cambiaron las fórmulas de R o S.');
  return mal;
}
// Tipo de dato de A:L en una fila, para compararla con las que escribe la app de planta.
function pruebaTipos_(fila){
  return monHojaProg_().getRange(fila,1,1,12).getValues()[0].map(function(x){return Object.prototype.toString.call(x).slice(8,-1);}).join(',');
}
function pruebaFilaDe_(v,orden){return v.map(function(r){return String(r[0]).trim();}).indexOf(orden)+1;}

function adminPruebaMontarPoner(){return pruebaComo_(function(){
  if(pruebaPendientes_().length)throw new Error('Ya hay una orden de prueba puesta. Corre adminPruebaMontarQuitar.');
  var antes=pruebaFoto_(),ini=monInicio();
  // El producto de la última orden de la hoja que exista en REFERENCIAS.
  var prog=monLeerProg_(),referencia=0,producto=null,herramienta='';
  for(var i=prog.length-1;i>0&&!producto;i--){
    var p=ini.productos.filter(function(x){return x[1]===String(prog[i][2]).trim();})[0];
    if(p){producto=p;referencia=i+1;herramienta=PLANTA_HERRAMIENTAS_.indexOf(prog[i][4])>=0?prog[i][4]:'';}
  }
  if(!producto)throw new Error('No hay en PROGRAMACION un producto conocido para la prueba.');
  var fila={producto:producto[0],cantidad:'1',fecha:ini.hoy,herramienta:herramienta,prioridad:'99',lote:'',observaciones:PRUEBA_OBS_};
  var mala=monRevisar({filas:[fila]}).filas[0].errores[0];
  if(mala)throw new Error('La revisión rechazó la fila de prueba: '+mala.texto);
  var orden=monMontar({id:'prueba-'+new Date().getTime(),origen:'una',filas:[fila]}).ordenes[0].id;
  CacheService.getScriptCache().put(PRUEBA_FOTO_,JSON.stringify(antes),21600);

  var problemas=pruebaCambios_(antes,pruebaFoto_(),orden),v=monLeerProg_(),n=pruebaFilaDe_(v,orden),nueva=n?v[n-1]:[];
  if(!n)problemas.push('La orden de prueba no quedó en PROGRAMACION.');
  else{
    var esperado={2:producto[1],3:'1',5:'Programada',9:PRUEBA_OBS_,10:'99'};
    if(herramienta)esperado[4]=herramienta;
    Object.keys(esperado).forEach(function(c){if(String(nueva[c])!==esperado[c])problemas.push('La columna '+MON_CAB_[c]+' quedó "'+nueva[c]+'".');});
    if(monIso_(nueva[1])!==ini.hoy)problemas.push('La fecha quedó "'+nueva[1]+'".');
  }
  var enPantalla=monInicio().hoyUna.filter(function(o){return o.id===orden;})[0];
  if(!enPantalla||!enPantalla.quitable)problemas.push('La pantalla no la muestra como por iniciar.');
  if(ordUi().indexOf('Montar órdenes')<0)problemas.push('La pantalla de pedidos y órdenes no trae el panel Montar órdenes.');
  ['monInicio','monRevisar','monMontar','monQuitar','monDeshacer'].forEach(function(f){if(!RPC_FUNCS_[f])problemas.push(f+' no está anunciada para la pantalla.');});
  return {ok:!problemas.length,problemas:problemas,orden:orden,fila:n,producto:producto[1],cantidad:1,fecha:ini.hoy,herramienta:nueva[4],
    refPP:nueva[17],galones:nueva[18],ordenesAntes:Object.keys(antes.filas).length,
    tipos:{nueva:n?pruebaTipos_(n):'',filaDeReferencia:pruebaTipos_(referencia)}};
});}

function adminPruebaMontarQuitar(){return pruebaComo_(function(){
  var pendiente=pruebaPendientes_()[0];
  if(!pendiente)throw new Error('No hay orden de prueba puesta.');
  var orden=pendiente.orden,justoAntes=pruebaFoto_(),quitadas=monQuitar({id:orden}).quitadas,despues=pruebaFoto_();
  var problemas=pruebaCambios_(justoAntes,despues,orden);
  if(despues.filas[orden])problemas.push('La orden '+orden+' sigue en PROGRAMACION.');
  var guardada=CacheService.getScriptCache().get(PRUEBA_FOTO_);
  return {ok:!problemas.length,problemas:problemas,orden:orden,quitadas:quitadas,
    // Lo que cambió en la hoja desde antes de poner la prueba (la planta puede haber trabajado entre tanto).
    cambiosDesdeQueSePuso:guardada?pruebaCambios_(JSON.parse(guardada),despues,orden):'no hay foto de antes',
    ordenesAhora:Object.keys(despues.filas).length};
});}
