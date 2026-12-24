// La app trabajando sobre ERP_PLANTA y el histórico, contra una copia simulada de las hojas.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path'),crypto=require('crypto')
const leer=f=>fs.readFileSync(path.join(__dirname,'..','portal',f),'utf8')
const json=x=>JSON.parse(JSON.stringify(x))
const AHORA=Date.now(),local=ms=>new Date(ms-5*3600000).toISOString() // Colombia
const dmy=ms=>{const l=local(ms);return `${+l.slice(8,10)}/${+l.slice(5,7)}/${l.slice(0,4)}`}
const hms=ms=>local(ms).slice(11,19).replace(/^0/,'')

// Cómo muestra Google Sheets cada valor según el formato de la celda.
function muestra(v,fmt){
  if(v===''||v==null)return ''
  if(typeof v==='boolean')return v?'TRUE':'FALSE'
  if(typeof v==='number'&&fmt==='h:mm:ss'){const s=Math.round(v*86400),d=n=>String(n).padStart(2,'0');return `${Math.floor(s/3600)}:${d(Math.floor(s/60)%60)}:${d(s%60)}`}
  if(Object.prototype.toString.call(v)==='[object Date]'){if(fmt==='d/m/yyyy')return dmy(v.getTime());const l=local(v.getTime());return `${l.slice(8,10)}/${l.slice(5,7)}/${l.slice(0,4)}`+(/hh/.test(fmt||'')?' '+l.slice(11,16):'')}
  return String(v).replace(/^'/,'')
}
function hoja(nombre,filas,escrituras,{conFormulas,propia}={}){
  const datos=filas.map(f=>f.slice()),formatos={};let maxFilas=1000,maxColumnas=26
  const self={datos,getSheetId:()=>7,setFrozenRows(){},hideColumns(){},getMaxRows:()=>maxFilas,getMaxColumns:()=>maxColumnas,insertRowsAfter(_,n){maxFilas+=n},insertColumnsAfter(_,n){maxColumnas+=n},
    // PROGRAMACION tiene ARRAYFORMULA hasta el fondo: su última fila no es la última orden.
    getLastRow(){if(conFormulas)return maxFilas;for(let i=datos.length;i>0;i--)if((datos[i-1]||[]).some(x=>x!==''&&x!=null))return i;return 0},
    getLastColumn:()=>Math.max(1,...datos.map(f=>f?f.length:0)),
    appendRow(v){assert.ok(propia,'appendRow en '+nombre);datos[self.getLastRow()]=v.slice()},
    getRange(f,c,nf=1,nc=1){
      assert.ok(f>=1&&c>=1&&nf>=1&&f+nf-1<=maxFilas&&c+nc-1<=maxColumnas,`rango fuera de ${nombre}: ${f},${c},${nf},${nc}`)
      const celdas=fn=>Array.from({length:nf},(_,i)=>Array.from({length:nc},(_,j)=>fn(f+i,c+j,i,j)))
      const escribir=(r,col,v)=>{(datos[r-1]=datos[r-1]||[])[col-1]=v;escrituras.push([nombre,r,col,v])}
      const rango={getDisplayValues:()=>celdas((r,col)=>muestra((datos[r-1]||[])[col-1],formatos[r+','+col])),getValues:()=>celdas((r,col)=>(datos[r-1]||[])[col-1]??''),
        setValues(v){assert.equal(v.length,nf);v.forEach(x=>assert.equal(x.length,nc));celdas((r,col,i,j)=>escribir(r,col,v[i][j]));return rango},
        setValue(v){celdas((r,col)=>escribir(r,col,v));return rango},setNumberFormat(x){celdas((r,col)=>{formatos[r+','+col]=x});return rango},
        createTextFinder:t=>({matchEntireCell(){return this},findNext:()=>celdas((r,col)=>(datos[r-1]||[])[col-1]).flat().includes(t)?{}:null})}
      return rango
    }}
  return self
}
function libro(hojas,escrituras,opciones){return {hojas,getSheetByName:n=>hojas[n]||null,insertSheet:n=>(hojas[n]=hoja(n,[],escrituras,opciones)),getSpreadsheetTimeZone:()=>'America/Bogota'}}

const CAB=['ID_Orden','Fecha','ID_Ref','Cantidad_Programada','Herramienta','Estatus','Hora_Inicio','Hora_Fin','Cantidad_Real','Observaciones','Prioridad','Lote/Fecha FP','Equipo_Envasado','Fecha_Fin','Fecha FF','Pesos_referencia','Material_Alistado','Ref_PP','Galones_Programados']
const fila=(id,x)=>{const r=CAB.map(()=>'');Object.entries({ID_Orden:id,ID_Ref:'ACEITE A',Cantidad_Programada:'10',Equipo_Envasado:'131 , 126',...x}).forEach(([k,v])=>r[CAB.indexOf(k)]=v);return r}

function mundo(){
  const escrituras=[],cache=new Map(),props=new Map([['USER_env1',JSON.stringify({role:'envasado',active:true})]])
  const hoy=dmy(AHORA),ayer=dmy(AHORA-86400000),E=(n,f,o)=>hoja(n,f,escrituras,o)
  const erp=libro({
    PROGRAMACION:E('PROGRAMACION',[CAB,
      fila('P1',{Fecha:hoy,Estatus:'Programada',Hora_Inicio:'8:16:33',Hora_Fin:'8:16:33',Fecha_Fin:hoy}),
      fila('P2',{Fecha:dmy(AHORA-30*86400000),Estatus:'Programada'}),
      fila('E1',{Fecha:hoy,Estatus:'En Proceso',Hora_Inicio:hms(AHORA-7200000),Material_Alistado:'TRUE'}),
      fila('F1',{Fecha:hoy,Estatus:'Finalizada',Fecha_Fin:hoy,Hora_Inicio:'0:00:01',Hora_Fin:'0:30:01',Cantidad_Real:'10'}),
      fila('F0',{Fecha:ayer,Estatus:'Finalizada',Fecha_Fin:ayer,Hora_Inicio:'8:00:00',Hora_Fin:'10:30:00',Cantidad_Real:'8'}),
      fila('',{Fecha:'',ID_Ref:'',Cantidad_Programada:'',Equipo_Envasado:''}),
      fila('H1',{Estatus:'Finalizada'})],{conFormulas:true}),
    PARADAS:E('PARADAS',[['ID_Parada','ID_Orden','Hora_Inicio_Parada','Hora_Fin_Parada','Motivo','Detalle'],['p1','E1',hms(AHORA-3600000),'','Falla de máquina','banda']]),
    REGISTRO_OPERARIOS:E('REGISTRO_OPERARIOS',[['ID_Registro','ID_Orden','Codigo_Operario','Hora_Inicio_Operario','Hora_Fin_Operario'],['r1','E1','131',hms(AHORA-7200000),'']]),
    REFERENCIAS:E('REFERENCIAS',[['ID_Ref','Nombre_Producto','Ref_PP','Factor_Galones'],['300','ACEITE A','PP ACEITE','0,25']]),
    OPERARIOS:E('OPERARIOS',[['Codigo','Nombre'],['131','Ana'],['126','Beto'],['140','Caro']]),
  },escrituras)
  const registro=libro({},[],{propia:true})
  const cacheScript={get:k=>cache.has(k)?cache.get(k):null,put:(k,v)=>cache.set(k,String(v)),remove:k=>cache.delete(k),
    putAll:o=>Object.entries(o).forEach(([k,v])=>cache.set(k,v)),getAll:ks=>Object.fromEntries(ks.filter(k=>cache.has(k)).map(k=>[k,cache.get(k)]))}
  const propiedades={getProperty:k=>props.has(k)?props.get(k):null,setProperty:(k,v)=>props.set(k,String(v)),deleteProperty:k=>props.delete(k),getProperties:()=>Object.fromEntries(props)}
  const ctx={console,RPC_FUNCS_:{},RPC_MODULE_:{},CURRENT_USER_:'',CURRENT_ROLE_:'',CURRENT_MODULES_:[],PROD_ERP_ID_:'erp',Logger:{log(){}},
    authProps_:()=>propiedades,requireOwnerEditor_(){},ensurePortalConfig_(){},prodRegistro_:()=>registro,prodLock_:()=>({releaseLock(){}}),prodLog_(){},
    prodCacheGet_:k=>cache.has(k+'_n')?JSON.parse(cache.get(k+'_0')):null,prodCachePut_:(k,o)=>{cacheScript.put(k+'_n','1');cacheScript.put(k+'_0',JSON.stringify(o))},
    prodCod13_:v=>{const d=String(v??'').replace(/\.0+$/,'').replace(/\D/g,'');return d?('0000000000000'+d).slice(-13):''},
    prodEmpaque_:()=>({filas:[['0001','0010009000001','ENVASE',100,'UND']]}),
    SpreadsheetApp:{flush(){},openById:()=>erp},CacheService:{getScriptCache:()=>cacheScript},
    Utilities:{getUuid:()=>crypto.randomUUID(),parseDate:s=>new Date(s+'T00:00:00-05:00'),
      formatDate:(d,tz,f)=>{const l=local(d.getTime());return f==='yyMMdd'?l.slice(2,4)+l.slice(5,7)+l.slice(8,10):l.slice(0,10)},
      DigestAlgorithm:{MD5:'md5'},Charset:{UTF_8:'utf8'},computeDigest:(a,s)=>Array.from(crypto.createHash(a).update(s).digest()),base64Encode:b=>Buffer.from(b).toString('base64')}}
  vm.createContext(ctx)
  for(const f of ['PlantaServidor.gs','SolicitudesServidor.gs','OrdenesServidor.gs','PlantaErp.gs','PlantaHistorico.gs'])vm.runInContext(leer(f),ctx,{filename:f})
  ctx.plantaFormula_=()=>[['0010009000001','ENVASE','','UND',1]]
  const como=(usuario,rol,modulos=['produccion'])=>{ctx.CURRENT_USER_=usuario;ctx.CURRENT_ROLE_=rol;ctx.CURRENT_MODULES_=modulos;return ctx}
  // Filas con ID de una hoja, como objetos por nombre de columna.
  const tabla=n=>{const sh=erp.hojas[n];if(!sh)return [];const v=sh.getRange(1,1,60,sh.getLastColumn()).getDisplayValues();return v.slice(1).filter(r=>r[0]).map(r=>Object.fromEntries(v[0].map((k,i)=>[k,r[i]])))}
  const de=(n,id,col='ID_Orden')=>tabla(n).filter(r=>r[col]===id)
  return {ctx,como,erp,registro,escrituras,cache,tabla,de}
}
const tocadas=(m,desde)=>[...new Set(m.escrituras.slice(desde).map(e=>e[0]))].sort()
const inicio=c=>Object.fromEntries(json(c.plantaInicio()).ordenes.map(o=>[o.id,o]))

test('apagado: la app sigue en APP_ORDENES y ERP_PLANTA no se toca',()=>{
  const m=mundo(),c=m.como('jefe','jefe_produccion')
  const o=c.plantaCrearOrden({id:'O1',k:'k1',codigo:'300',producto:'ACEITE A',plan:5,operarios:['131']})
  assert.match(o.numero,/^OE-/);assert.deepEqual(Object.keys(inicio(c)),['O1']);assert.equal(m.escrituras.length,0)
})
test('consulta: material, calidad y O2 quedan en APP_SEGUIMIENTO sin escribir en las hojas de siempre',()=>{
  const m=mundo();m.como('due','admin').adminErpConsulta()
  let c=m.como('jefe','jefe_produccion'),por=inicio(c)
  assert.deepEqual(Object.keys(por).sort(),['E1','F1','P1'],'ni la programada vieja ni lo terminado antes de prender')
  assert.equal(por.P1.material,'Pendiente');assert.equal(por.P1.empaque.length,1);assert.equal(por.P1.codigo,'0000000000300')
  assert.equal(por.E1.estado,'Pausada');assert.equal(por.E1.pausa.motivo,'Falla de máquina · banda');assert.equal(por.F1.estado,'En calidad')
  const antes=m.escrituras.length
  for(const accion of ['iniciar','anular','reasignar','programar_pausa'])assert.throws(()=>c.plantaAccion({id:'P1',accion,k:accion}),/app de siempre/,accion)
  assert.throws(()=>c.plantaCrearOrden({id:'x',k:'x',codigo:'300',producto:'ACEITE A',plan:1,operarios:['131']}),/app de siempre/)
  assert.equal(m.escrituras.length,antes)
  m.como('alm','almacenista').plantaAccion({id:'P1',accion:'enviar_aprobacion',k:'a1',items:[{codigo:'0010009000001',entregado:10}]})
  m.como('jefe','jefe_produccion').plantaAccion({id:'P1',accion:'aceptar_material',k:'a2'})
  m.como('cal','calidad').plantaAccion({id:'F1',accion:'dictamen',k:'a3',aprobadas:9,motivo:'1 mal sellada'})
  m.como('desp','despachos',['despachos']).ordCerrarO2({id:'F1',o2:'4567'})
  assert.deepEqual(tocadas(m,antes),['APP_SEGUIMIENTO','HISTORICO_ORDENES'])
  assert.equal(inicio(m.como('jefe','jefe_produccion')).P1.material,'Listo')
  const seg=m.de('APP_SEGUIMIENTO','F1')[0];assert.equal(seg.Estado,'Cerrada');assert.equal(seg.O2,'4567');assert.equal(seg.O2_Por,'desp');assert.equal(seg.Calidad_Por,'cal');assert.equal(seg.Aprobadas,'9')
  const h=m.de('HISTORICO_ORDENES','F1','Orden')[0]
  assert.equal(h.Origen,'ERP_PLANTA');assert.equal(h.O2,'4567');assert.equal(h.Min_envasado,'30');assert.equal(h.Aprobadas,'9');assert.equal(h.Rechazadas,'1')
  assert.equal(h.Operarios,'Ana, Beto');assert.equal(h.Programada_hora,'','la creó la app de siempre: no se sabe la hora');assert.notEqual(h.Calidad_hora,'')
  // En "Pedidos y órdenes" cada orden sale una sola vez.
  const v=json(m.como('jefe','jefe_produccion').ordInicio()),ids=v.ordenes.map(o=>o.id);assert.equal(new Set(ids).size,ids.length,ids.join())
})
test('completo: crear, iniciar, pausar, cambiar operarios y cerrar escriben como la app de siempre',()=>{
  const m=mundo();m.como('due','admin').adminErpCompleto()
  const jefe=()=>m.como('jefe','jefe_produccion'),env=()=>m.como('env1','envasado')
  const originales=json(m.tabla('PROGRAMACION')),marca=m.escrituras.length
  const pedido={id:'Oapp1',k:'c1',codigo:'300',producto:'lo que diga el celular',plan:12,operarios:['131','126'],herramienta:'FILTRO',prioridad:2,lote:'L-7',pesos:{min:1,optimo:2,max:3},nota:'=1+1',fechaProgramada:local(AHORA).slice(0,10)}
  const o=json(jefe().plantaCrearOrden(pedido))
  assert.match(o.id,/^[0-9a-f]{8}$/);assert.equal(o.numero,o.id);assert.equal(o.producto,'ACEITE A')
  const nueva=()=>m.de('PROGRAMACION',o.id)[0],f=m.erp.hojas.PROGRAMACION.datos.findIndex(r=>r&&r[0]===o.id)+1
  assert.equal(f,9,'justo después de la última orden, no al fondo de las fórmulas')
  assert.ok(m.escrituras.slice(marca).filter(e=>e[0]==='PROGRAMACION').every(e=>e[1]===f&&e[2]<=17),'ni R ni S')
  const esperado={Fecha:dmy(AHORA),ID_Ref:'ACEITE A',Cantidad_Programada:'12',Herramienta:'FILTRO',Estatus:'Programada',Hora_Inicio:'',Observaciones:'=1+1',Prioridad:'2','Lote/Fecha FP':'L-7',Equipo_Envasado:'131 , 126',Pesos_referencia:'PESO MÌNIMO 1 PESO ÒPTIMO 2 PESO MÀXIMO 3 ',Material_Alistado:''}
  for(const [k,v] of Object.entries(esperado))assert.equal(nueva()[k],v,k)
  assert.equal(jefe().plantaCrearOrden(pedido).id,o.id);assert.equal(m.tabla('PROGRAMACION').length,originales.length+1,'reintento sin duplicar')

  env().plantaAccion({id:'Oapp1',accion:'iniciar',k:'i1'}) // el celular todavía conoce la orden por su ID provisional
  assert.equal(nueva().Estatus,'En Proceso');assert.match(nueva().Hora_Inicio,/^\d{1,2}:\d\d:\d\d$/);assert.equal(nueva().Hora_Fin,'')
  assert.deepEqual(m.de('REGISTRO_OPERARIOS',o.id).map(r=>[r.Codigo_Operario,!!r.Hora_Inicio_Operario,r.Hora_Fin_Operario]),[['131',true,''],['126',true,'']])
  env().plantaAccion({id:o.id,accion:'pausar',k:'p1',motivo:'Falta de material'})
  assert.deepEqual(m.de('PARADAS',o.id).map(r=>[r.Motivo,!!r.Hora_Inicio_Parada,r.Hora_Fin_Parada]),[['Falta de material',true,'']])
  assert.equal(inicio(env())[o.id].estado,'Pausada')
  env().plantaAccion({id:o.id,accion:'reanudar',k:'r1'});assert.notEqual(m.de('PARADAS',o.id)[0].Hora_Fin_Parada,'');assert.equal(m.de('PARADAS',o.id).length,1)
  jefe().plantaAccion({id:o.id,accion:'reasignar',k:'s1',operarios:['131','140']})
  assert.equal(nueva().Equipo_Envasado,'131 , 140')
  assert.deepEqual(m.de('REGISTRO_OPERARIOS',o.id).map(r=>[r.Codigo_Operario,!!r.Hora_Fin_Operario]),[['131',false],['126',true],['140',false]])
  env().plantaAccion({id:o.id,accion:'cerrar',k:'z1',hechas:11,nota:'una caja dañada'})
  assert.equal(nueva().Estatus,'Finalizada');assert.match(nueva().Hora_Fin,/^\d{1,2}:\d\d:\d\d$/);assert.equal(nueva().Fecha_Fin,dmy(AHORA));assert.equal(nueva().Cantidad_Real,'11')
  assert.ok(m.de('REGISTRO_OPERARIOS',o.id).every(r=>r.Hora_Fin_Operario))
  m.como('cal','calidad').plantaAccion({id:o.id,accion:'dictamen',k:'d1',aprobadas:11})
  jefe().plantaAccion({id:o.id,accion:'cerrar_o2',k:'o1',o2:'999'})
  const h=m.de('HISTORICO_ORDENES',o.id,'Orden')[0];assert.equal(h.O2,'999');assert.equal(h.Origen,'App','la creó la app, aunque viva en ERP_PLANTA');assert.notEqual(h.Programada_hora,'');assert.equal(h.Lote,'L-7');assert.equal(h.Operarios,'Ana, Caro')
  assert.deepEqual(tocadas(m,marca),['APP_SEGUIMIENTO','HISTORICO_ORDENES','PARADAS','PROGRAMACION','REGISTRO_OPERARIOS'])
  assert.deepEqual(json(m.tabla('PROGRAMACION')).filter(r=>r.ID_Orden!==o.id),originales,'las demás órdenes quedan igual')
  assert.equal(m.de('PARADAS','E1')[0].Hora_Fin_Parada,'');assert.throws(()=>jefe().plantaAccion({id:'P1',accion:'anular',k:'an'}),/anulan/)
  env().plantaAccion({id:'P1',accion:'iniciar',k:'i2'}) // traía horas de relleno: la de inicio se pisa y la de fin se vacía
  const p1=m.de('PROGRAMACION','P1')[0];assert.equal(p1.Estatus,'En Proceso');assert.notEqual(p1.Hora_Inicio,'8:16:33');assert.equal(p1.Hora_Fin,'')
})
test('el sello de cambios se mueve cuando la app de siempre escribe',()=>{
  const m=mundo();m.como('due','admin').adminErpConsulta();const c=m.como('jefe','jefe_produccion')
  const v=c.plantaVer();assert.equal(c.plantaVer(),v)
  m.erp.hojas.PROGRAMACION.datos[1][CAB.indexOf('Estatus')]='En Proceso';m.cache.delete('erpSello') // pasan 10 s
  assert.notEqual(c.plantaVer(),v)
  c.adminErpApagar();assert.equal(c.plantaErp_(),'');assert.deepEqual(Object.keys(inicio(c)),[])
})
test('si cambian las columnas de ERP_PLANTA no se prende ni se escribe',()=>{
  const m=mundo(),sh=m.erp.hojas.PROGRAMACION,due=m.como('due','admin')
  sh.datos[0][5]='Estado';assert.throws(()=>due.adminErpCompleto(),/falta la columna Estatus/);assert.equal(due.plantaErp_(),'')
  sh.datos[0][5]='Estatus';due.adminErpCompleto()
  for(const r of sh.datos)if(r)[r[0],r[1]]=[r[1],r[0]] // alguien movió ID_Orden de la columna A
  const c=m.como('jefe','jefe_produccion'),antes=m.escrituras.length
  assert.throws(()=>c.plantaCrearOrden({id:'n',k:'n',codigo:'300',producto:'ACEITE A',plan:1,operarios:['131']}),/ya no está de primera/)
  assert.equal(m.escrituras.length,antes)
})
test('lo que dictó calidad no vale si la orden se volvió a terminar después',()=>{
  const {ctx}=mundo(),r=Object.fromEntries(CAB.map(k=>[k,'']));Object.assign(r,{ID_Orden:'X',Estatus:'Finalizada',Fecha:'20/12/2026',Fecha_Fin:'21/12/2026',Hora_Fin:'10:00:00',ID_Ref:'ACEITE A',Cantidad_Programada:'5'})
  const estado=en=>ctx.erpOrden_(r,{estado:'Cerrada',dictamen:{en},o2:'1'},[],[],{},{ahora:AHORA,desde:'',desdeProg:'',hoy:''})
  assert.equal(estado('2026-12-21T16:00:00.000Z').estado,'Cerrada') // una hora después de terminar (15:00 UTC)
  const vieja=estado('2026-12-20T16:00:00.000Z');assert.equal(vieja.estado,'En calidad');assert.equal(vieja.o2,undefined)
})

test('histórico: junta la app y ERP_PLANTA sin repetir y solo reescribe lo que cambió',()=>{
  const m=mundo(),jefe=()=>m.como('jefe','jefe_produccion'),env=()=>m.como('env1','envasado')
  const orden=(id,k)=>jefe().plantaCrearOrden({id,k,codigo:'300',producto:'ACEITE A',plan:5,operarios:['131']})
  const a=orden('A1','k1');orden('A2','k2') // A2 se queda programada
  env().plantaAccion({id:'A1',accion:'iniciar',k:'i'})
  const s=m.como('aux','aux_facturacion').solCrear({id:'s1',codigo:'300',cantidad:5,fechaRequerida:'2026-12-28',cliente:'Taller Uno'})
  jefe().solCruzar({id:s.id,ordenId:'A1'})
  env().plantaAccion({id:'A1',accion:'cerrar',k:'z',hechas:5})
  jefe().ordInicio();assert.equal(m.tabla('HISTORICO_ORDENES').length,0,'abrir la pantalla no espera la copia')
  jefe().ordAlDia() // la primera vez del día se llena solo; la pantalla lo pide después de pintar
  const h=()=>m.tabla('HISTORICO_ORDENES'),uno=id=>m.de('HISTORICO_ORDENES',id,'Orden')[0]
  assert.deepEqual(h().map(r=>r.Orden).sort(),['F0','F1','H1',a.numero].sort())
  assert.equal(uno('F0').Min_envasado,'150');assert.equal(uno('F0').Estado,'Finalizada');assert.equal(uno('F0').Envasadas,'8');assert.equal(uno('H1').Fin_envasado,'')
  assert.equal(uno(a.numero).Origen,'App');assert.match(uno(a.numero).Pedidos,/^SP-0001 · Taller Uno \(5\)$/);assert.notEqual(uno(a.numero).Pedido_hora,'')
  let marca=m.escrituras.length;m.como('due','admin').adminCrearHistorico();assert.equal(m.escrituras.length,marca,'nada cambió: nada se reescribe')
  m.erp.hojas.PROGRAMACION.datos[5][CAB.indexOf('Cantidad_Real')]='7' // corrigen F0 en la app de siempre
  jefe().ordAlDia();assert.equal(uno('F0').Envasadas,'8','la revisión automática es una vez al día')
  marca=m.escrituras.length;m.como('due','admin').adminCrearHistorico()
  assert.equal(new Set(m.escrituras.slice(marca).map(e=>e[1])).size,1);assert.equal(uno('F0').Envasadas,'7');assert.equal(h().length,4)
  m.como('cal','calidad').plantaAccion({id:'A1',accion:'dictamen',k:'d',aprobadas:5})
  m.como('desp','despachos',['despachos']).ordCerrarO2({id:'A1',o2:'77'}) // al cerrar entra de una
  const x=uno(a.numero);assert.equal(x.O2,'77');assert.equal(x.Cerro,'desp');assert.equal(x.Operarios,'Ana');assert.notEqual(x.Programada_hora,'')
  assert.notEqual(x.Min_total,'');assert.notEqual(x.Min_desde_pedido,'');assert.equal(h().length,4)
})
test('lo que se programa desde un pedido queda con su hora en el histórico',()=>{
  const m=mundo(),jefe=()=>m.como('jefe','jefe_produccion')
  const s=m.como('aux','aux_facturacion').solCrear({id:'s1',codigo:'300',cantidad:4,fechaRequerida:'2030-01-01',cliente:'Taller Dos'})
  const r=jefe().solProgramar({id:s.id,fechaProgramada:'2030-01-01',prioridad:1,herramienta:'FILTRO'})
  const fila=m.erp.hojas.PROGRAMACION.datos.find(x=>x&&x[0]===r.ordenId)
  Object.assign(fila,{5:'Finalizada',6:'9:00:00',7:'9:45:00',8:'4',13:dmy(AHORA)}) // la planta la termina en su app
  m.como('due','admin').adminCrearHistorico()
  const h=m.de('HISTORICO_ORDENES',r.ordenId,'Orden')[0]
  const l=local(Date.parse(r.decididoEn));assert.equal(h.Programada_hora,`${l.slice(8,10)}/${l.slice(5,7)}/${l.slice(0,4)} ${l.slice(11,16)}`,'la hora en que el jefe la programó')
  assert.equal(h.Min_envasado,'45');assert.match(h.Pedidos,/^SP-0001 · Taller Dos \(4\)$/)
})
test('el histórico no toma las órdenes de prueba ni escribe encima de columnas movidas',()=>{
  const m=mundo(),due=m.como('due','admin')
  assert.equal(due.histAnotar_([{id:'PRUEBA-1',estado:'Cerrada'}]),0);assert.equal(m.escrituras.length,0)
  due.adminCrearHistorico();const h=m.erp.hojas.HISTORICO_ORDENES;assert.equal(m.tabla('HISTORICO_ORDENES').length,3)
  ;[h.datos[0][0],h.datos[0][1]]=[h.datos[0][1],h.datos[0][0]]
  const antes=m.escrituras.length;assert.throws(()=>due.adminCrearHistorico(),/Cambiaron las columnas/);assert.equal(m.escrituras.length,antes)
  // Cerrar una orden sigue funcionando aunque el histórico no se pueda escribir.
  due.adminErpConsulta();m.como('cal','calidad').plantaAccion({id:'F1',accion:'dictamen',k:'d',aprobadas:10})
  m.ctx.console={warn(){},log(){}}
  assert.equal(m.como('jefe','jefe_produccion').plantaAccion({id:'F1',accion:'cerrar_o2',k:'o',o2:'5'}).estado,'Cerrada')
  assert.equal(m.de('APP_SEGUIMIENTO','F1')[0].O2,'5')
  assert.throws(()=>m.como('due','admin').adminProbarAppPlanta(),/Apaga primero/)
})
test('el histórico reparte las paradas por motivo, solo dentro del envasado',()=>{
  const {ctx}=mundo(),h=x=>'2026-12-24T'+x+':00.000Z'
  const o={inicio:h('13:00'),fin:h('15:00'),pausas:[{inicio:h('13:10'),fin:h('13:30'),motivo:'Falla de máquina · banda'},{inicio:h('14:50'),fin:h('15:20'),motivo:'Otro'}],
    agenda:[{inicio:h('14:00'),minutos:15,motivo:'Descanso Programado'},{inicio:h('16:00'),minutos:10,motivo:'fuera'}]}
  assert.equal(ctx.histPausas_(o),'Falla de máquina: 20; Otro: 10; Descanso Programado: 15');assert.equal(ctx.histPausas_({inicio:h('13:00')}),'')
})
test('Cerradas consulta por fechas de cierre y con permiso',()=>{
  const m=mundo(),cerrada=(id,en)=>({id,numero:'OE-'+id,estado:'Cerrada',producto:'P',plan:1,creadoEn:'2026-01-01T12:00:00.000Z',o2:id,o2Registro:{por:'j',en}})
  m.ctx.plantaLeerRapido_=()=>[cerrada('1','2026-01-10T15:00:00.000Z'),cerrada('2','2026-03-01T03:00:00.000Z'),cerrada('3','2026-12-20T15:00:00.000Z'),{id:'4',estado:'Por O2'}]
  const c=m.como('g','gerencia'),ids=p=>json(c.ordHistorico(p)).ordenes.map(o=>o.id)
  assert.deepEqual(ids({}),['3','2','1'])
  assert.deepEqual(ids({desde:'2026-02-28',hasta:'2026-02-28'}),['2'],'a las 10 p. m. del 28 en Colombia')
  assert.deepEqual(ids({desde:'2026-02-01'}),['3','2']);assert.deepEqual(ids({hasta:'2026-02-27'}),['1'])
  assert.throws(()=>c.ordHistorico({desde:'1/2/2026'}),/fechas/)
  assert.throws(()=>m.como('a','aux_facturacion').ordHistorico({}),/permiso/)
  assert.ok(m.ctx.RPC_FUNCS_.ordHistorico)
})
