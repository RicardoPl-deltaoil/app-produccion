// Pedidos y órdenes: etapas de la app y de ERP_PLANTA, enlace con los pedidos, permisos y cierre con O2.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path'),crypto=require('crypto')
const leer=f=>fs.readFileSync(path.join(__dirname,'..','portal',f),'utf8')

const CAB=['ID_Orden','Fecha','ID_Ref','Cantidad_Programada','Herramienta','Estatus','Hora_Inicio','Hora_Fin','Cantidad_Real','Observaciones','Prioridad','Lote/Fecha FP','Equipo_Envasado','Fecha_Fin','Fecha FF','Pesos_referencia','Material_Alistado','Ref_PP','Galones_Programados']
const fila=(id,fecha,estatus,x={})=>{const r=CAB.map(()=>'');Object.entries({ID_Orden:id,Fecha:fecha,ID_Ref:'PRODUCTO '+id,Cantidad_Programada:'10',Estatus:estatus,...x}).forEach(([k,v])=>r[CAB.indexOf(k)]=v);return r}
const PARADAS=[['ID_Parada','ID_Orden','Hora_Inicio_Parada','Hora_Fin_Parada','Motivo','Detalle'],['1','E3','8:00:00','','Falla de máquina',''],['2','E4','8:00:00','8:10:00','Otro','']]
const PROG=[CAB,fila('E1','24/12/2026','Programada'),fila('E2','23/12/2026','Programada',{Material_Alistado:'TRUE'}),
  fila('E3','23/12/2026','En Proceso',{Hora_Inicio:'7:13:02',Material_Alistado:'TRUE'}),fila('E4','1/12/2026','En Proceso'),
  fila('E5','24/12/2026','Finalizada',{Fecha_Fin:'24/12/2026',Cantidad_Real:'9'}),fila('E6','1/12/2026','Programada'),fila('E7','1/1/2026','Finalizada'),fila('','24/12/2026','Programada')]

function mundo(filasExtra=[]){
  const ahora=Date.now(),eventos=[],registro={}
  // Caché como la de Apps Script (con vencimiento) y un reloj que las pruebas adelantan.
  const cache=new Map();let reloj=0,aperturas=0
  const script={get:k=>{const e=cache.get(k);return e&&e.hasta>reloj?e.v:null},put:(k,v,s=600)=>{cache.set(k,{v:String(v),hasta:reloj+s})},remove:k=>{cache.delete(k)}}
  const app=(id,extra)=>({id,numero:'OE-'+id,estado:'Programada',material:'Pendiente',producto:'P '+id,codigo:'1',plan:10,creadoEn:new Date(ahora).toISOString(),actualizadoEn:new Date(ahora).toISOString(),...extra})
  let ordenes=[app('1'),app('2',{material:'Listo'}),app('3',{estado:'En proceso'}),app('4',{estado:'En calidad',hechas:10}),
    app('5',{estado:'Por O2',hechas:10,aprobadas:8,rechazadas:2,dictamen:{por:'cal',en:new Date(ahora).toISOString()}}),app('6',{estado:'Anulada'}),
    app('7',{estado:'Cerrada',actualizadoEn:new Date(ahora-40*86400000).toISOString()})]
  const hoja=filas=>({filas,getLastRow:()=>filas.length,getLastColumn:()=>filas[0].length,getMaxRows:()=>1000,setFrozenRows(){},
    getRange(f,c,nf=1,nc=1){const r={getDisplayValues:()=>Array.from({length:nf},(_,i)=>Array.from({length:nc},(_,j)=>String((filas[f-1+i]||[])[c-1+j]??''))),
      setValues(v){v.forEach((x,i)=>x.forEach((y,j)=>{(filas[f-1+i]=filas[f-1+i]||[])[c-1+j]=y}));return r},setNumberFormat:()=>r};return r}})
  const erp={PROGRAMACION:hoja(PROG.concat(filasExtra).map(r=>r.slice())),PARADAS:hoja(PARADAS),REFERENCIAS:hoja([['ID_Ref','Nombre_Producto'],['300','ACEITE A']])}
  const ctx={RPC_FUNCS_:{},RPC_MODULE_:{},CURRENT_USER_:'',CURRENT_ROLE_:'',CURRENT_MODULES_:[],PROD_ERP_ID_:'erp',PLANTA_HERRAMIENTAS_:['FILTRO'],
    prodRegistro_:()=>(aperturas++,{getSheetByName:k=>registro[k],insertSheet:k=>(registro[k]=hoja([[]]),registro[k])}),prodLock_:()=>({releaseLock(){}}),prodLog_(){},
    prodCacheGet_:k=>{const v=script.get(k);return v?JSON.parse(v):null},prodCachePut_:(k,o,s)=>script.put(k,JSON.stringify(o),s),
    SpreadsheetApp:{flush(){},openById:()=>(aperturas++,{getSheetByName:k=>erp[k]})},CacheService:{getScriptCache:()=>script},
    Utilities:{formatDate:()=>'2026-12-24',getUuid:()=>'u',DigestAlgorithm:{MD5:'md5'},Charset:{UTF_8:'utf8'},
      computeDigest:(_,t)=>[...crypto.createHash('md5').update(t,'utf8').digest()],base64Encode:b=>Buffer.from(b).toString('base64')}}
  vm.createContext(ctx)
  for(const f of ['PlantaServidor.gs','SolicitudesServidor.gs','OrdenesServidor.gs'])vm.runInContext(leer(f),ctx,{filename:f})
  Object.assign(ctx,{plantaLeer_:()=>ordenes.map((o,i)=>({...structuredClone(o),_fila:i+2})),plantaGuardar_:o=>{const x=structuredClone(o);delete x._fila;ordenes[o._fila-2]=x;ctx.plantaMarcar_()},
    plantaLeerRapido_:()=>structuredClone(ordenes),plantaEvento_:(o,a,k,d)=>eventos.push([ctx.CURRENT_USER_,ctx.CURRENT_ROLE_,o.id,a])})
  const como=(usuario,rol,modulos=['produccion'])=>{ctx.CURRENT_USER_=usuario;ctx.CURRENT_ROLE_=rol;ctx.CURRENT_MODULES_=modulos;return ctx}
  // Los datos que vuelven de vm se normalizan para compararlos.
  const inicio=()=>JSON.parse(JSON.stringify(ctx.ordInicio()))
  return {ctx,como,inicio,eventos,ordenes:()=>ordenes,registro,erp,aperturas:()=>aperturas,avanzar:s=>{reloj+=s},sesion:t=>script.put('sess_'+t,'{}',21600)}
}
function pedir(m,id,producto='300'){m.como('aux','aux_facturacion');return m.ctx.solCrear({id,codigo:producto,cantidad:5,fechaRequerida:'2026-12-28',cliente:'Cliente '+id})}
// Deja un pedido programado apuntando a una orden dada.
function enlazar(m,numero,ordenId){const f=m.registro.APP_SOLICITUDES.getRange(1,1,20,18).getDisplayValues(),i=f.findIndex(r=>r[1]===numero),cols=f[0]
  m.registro.APP_SOLICITUDES.getRange(i+1,cols.indexOf('estado')+1).setValues([['Programada']]);m.registro.APP_SOLICITUDES.getRange(i+1,cols.indexOf('ordenId')+1).setValues([[ordenId]]);m.ctx.solMarcar_()}

test('cada orden de la app y de ERP_PLANTA cae en su etapa',()=>{
  const m=mundo();m.como('desp','despachos',['despachos']);const r=m.inicio()
  const etapa=Object.fromEntries(r.ordenes.map(o=>[o.id,o.etapa]))
  assert.deepEqual(etapa,{1:'almacen',2:'envasado',3:'envasado',4:'calidad',5:'liberada',E1:'almacen',E2:'envasado',E3:'envasado',E4:'envasado'})
  const e3=r.ordenes.find(o=>o.id==='E3');assert.equal(e3.estado,'Pausada');assert.equal(e3.pausa,'Falla de máquina')
  assert.equal(r.ordenes.find(o=>o.id==='E4').pausa,'') // su parada ya terminó
  assert.equal(r.solicitudes,null);assert.equal(r.cierra,true);assert.equal(r.aviso,'')
})
test('el pedido muestra la etapa de su orden, venga de ERP_PLANTA o de la app',()=>{
  const m=mundo();['a','b','c','d'].forEach(id=>pedir(m,id));enlazar(m,'SP-0001','E5');enlazar(m,'SP-0002','OE-4');enlazar(m,'SP-0003','NOEXISTE')
  m.como('aux','aux_facturacion');const r=m.inicio(),p=Object.fromEntries(r.solicitudes.map(s=>[s.numero,s]))
  assert.equal(r.ordenes,null,'el auxiliar no ve las órdenes de otros')
  assert.equal(p['SP-0001'].orden.etapa,'terminada');assert.equal(p['SP-0001'].orden.hechas,'9')
  assert.equal(p['SP-0002'].orden.etapa,'calidad');assert.equal(p['SP-0003'].orden,null);assert.equal(p['SP-0004'].orden,null)
  m.como('jefe','jefe_produccion');const j=m.inicio()
  assert.equal(j.decide,true);assert.equal(j.ordenes.find(o=>o.id==='4').pedido,'SP-0002 · Cliente b (5 und)');assert.equal(j.solicitudes.length,4)
  m.como('desp','despachos',['despachos']);assert.equal(m.inicio().ordenes.find(o=>o.id==='4').pedido,'SP-0002 · Cliente b (5 und)')
})
test('si ERP_PLANTA cambia de columnas, las órdenes de la app se siguen viendo',()=>{
  const m=mundo();m.ctx.ordErp_=()=>{throw new Error('En ERP_PLANTA falta la columna Estatus.')};m.como('j','jefe_produccion');const r=m.inicio()
  assert.match(r.aviso,/falta la columna/);assert.equal(r.ordenes.length,5)
})
test('cierran con la O2 solo lo que calidad liberó',()=>{
  const m=mundo(),c=m.como('desp','despachos',['despachos'])
  for(const id of ['1','3','4'])assert.throws(()=>c.ordCerrarO2({id,o2:'99'}),/Calidad todavía/)
  assert.throws(()=>c.ordCerrarO2({id:'5',o2:'  '}),/O2/);assert.throws(()=>c.ordCerrarO2({id:'E5',o2:'1'}),/No existe/)
  const r=c.ordCerrarO2({id:'5',o2:' 4567 '});assert.equal(r.etapa,'cerrada');assert.equal(r.o2,'4567');assert.equal(r.o2Por,'desp')
  assert.equal(m.ordenes()[4].estado,'Cerrada');assert.deepEqual(m.eventos,[['desp','despachos','5','cerrar_o2']])
  assert.equal(c.ordCerrarO2({id:'5',o2:'4567'}).o2,'4567');assert.equal(m.eventos.length,1,'reintento sin duplicar')
  assert.throws(()=>c.ordCerrarO2({id:'5',o2:'111'}),/ya la cerró desp/)
})
test('quién entra y quién cierra',()=>{
  const m=mundo()
  assert.throws(()=>m.como('g','gerencia',['cartera']).ordInicio(),/permiso/)
  const g=m.como('g','gerencia');assert.equal(m.inicio().cierra,false);assert.throws(()=>g.ordCerrarO2({id:'5',o2:'1'}),/consultar/)
  assert.throws(()=>m.como('a','aux_facturacion').ordCerrarO2({id:'5',o2:'1'}),/consultar/)
  const an=m.como('an','analyst');assert.equal(m.inicio().cierra,false);assert.throws(()=>an.ordCerrarO2({id:'5',o2:'1'}),/consultar/) // ve Producción: consulta
  for(const rol of ['envasado','almacenista','calidad','conductor','viewer']){const c=m.como('x',rol);assert.throws(()=>c.ordInicio(),/permiso/);assert.throws(()=>c.ordCerrarO2({id:'5',o2:'1'}),/permiso/)}
})
test('menú: despachos y auxiliar entran a Producción solo a Pedidos y órdenes',()=>{
  const {ctx}=mundo(),cat=[{id:'cartera'},{id:'despachos'},{id:'produccion'}]
  const info=(rol,mods)=>JSON.parse(JSON.stringify(ctx.ordPortalInfo_(rol,mods,{modulos:cat.filter(m=>mods.includes(m.id))},cat)))
  assert.deepEqual(info('despachos',['despachos']),{modulos:[{id:'despachos'},{id:'produccion'}],soloPedidos:true,cierraO2:true,verOrdenes:true,avisaOrdenes:true})
  assert.equal(info('despachos',['despachos','produccion']).soloPedidos,false) // ya la tenía: la ve completa
  assert.equal(info('aux_facturacion',['produccion']).soloPedidos,true)
  assert.deepEqual(info('gerencia',['cartera']),{modulos:[{id:'cartera'}],soloPedidos:false,cierraO2:false,verOrdenes:false,avisaOrdenes:false})
  assert.equal(info('gerencia',['produccion']).avisaOrdenes,false,'solo consulta: no se le pregunta si no está mirando')
  assert.equal(info('aux_facturacion',['produccion']).avisaOrdenes,true)
  assert.equal(info('jefe_produccion',['produccion']).soloPedidos,false);assert.equal(info('jefe_produccion',['produccion']).cierraO2,true)
  assert.equal(ctx.RPC_MODULE_.ordInicio,undefined);assert.equal(ctx.RPC_MODULE_.solCrear,'produccion')
})

// Órdenes activas del mismo producto que el pedido ('ACEITE A'), una terminada y una de otro producto.
const DEL_PRODUCTO=[fila('A1','24/12/2026','Programada',{ID_Ref:'ACEITE A',Cantidad_Programada:'30'}),
  fila('A2','24/12/2026','En Proceso',{ID_Ref:'aceite  a ',Cantidad_Programada:'3'}),
  fila('A3','24/12/2026','Finalizada',{ID_Ref:'ACEITE A',Fecha_Fin:'24/12/2026'})]
test('el jefe cruza pedidos con una orden que ya existe, con más o menos cantidad, sin tocar ERP_PLANTA',()=>{
  const m=mundo(DEL_PRODUCTO),a=pedir(m,'a'),b=pedir(m,'b'),filas=m.erp.PROGRAMACION.getLastRow()
  const c=m.como('jefe','jefe_produccion')
  const r=c.solCruzar({id:a.id,ordenId:'A1'});assert.equal(r.estado,'Programada');assert.equal(r.ordenId,'A1');assert.equal(r.cruce,'si');assert.equal(r.decididoPor,'jefe')
  c.solCruzar({id:b.id,ordenId:'A1'}) // la misma orden cubre dos pedidos
  const orden=m.inicio().ordenes.find(o=>o.id==='A1');assert.equal(orden.pedidas,10);assert.equal(orden.npedidos,2)
  assert.equal(orden.pedido,'SP-0001 · Cliente a (5 und), SP-0002 · Cliente b (5 und)')
  assert.equal(m.erp.PROGRAMACION.getLastRow(),filas);assert.equal(m.erp.PROGRAMACION.getRange(filas,1).getDisplayValues()[0][0],'A3')
  m.como('aux','aux_facturacion');const suyo=m.inicio().solicitudes.find(x=>x.numero==='SP-0001')
  assert.equal(suyo.orden.etapa,'almacen');assert.equal(suyo.orden.plan,'30');assert.equal(suyo.orden.pedidas,10)
})
test('el cruce pide una orden activa del mismo producto y es solo del jefe de producción',()=>{
  const m=mundo(DEL_PRODUCTO),a=pedir(m,'a')
  for(const [usuario,rol] of [['aux','aux_facturacion'],['desp','despachos'],['sup','supervisor']])assert.throws(()=>m.como(usuario,rol).solCruzar({id:a.id,ordenId:'A1'}),/permiso/)
  const c=m.como('jefe','jefe_produccion')
  for(const ordenId of ['E1','A3','no-existe','',undefined])assert.throws(()=>c.solCruzar({id:a.id,ordenId}),/ya no está activa o es de otro producto/,'orden '+ordenId)
  c.solCruzar({id:a.id,ordenId:'A2'}) // el nombre coincide aunque cambien espacios o mayúsculas
  assert.throws(()=>c.solCruzar({id:a.id,ordenId:'A1'}),/ya fue atendida/)
})
test('un pedido se cruza con una orden de la app por el código del producto',()=>{
  const m=mundo(),a=pedir(m,'a');m.ordenes()[2].codigo='300'
  const c=m.como('jefe','jefe_produccion');assert.equal(c.solCruzar({id:a.id,ordenId:'3'}).ordenId,'3')
  assert.equal(m.inicio().solicitudes[0].orden.numero,'OE-3')
})
test('quitar un cruce devuelve el pedido a Por programar; una orden creada por el pedido no se suelta',()=>{
  const m=mundo(DEL_PRODUCTO),a=pedir(m,'a'),b=pedir(m,'b');const c=m.como('jefe','jefe_produccion')
  c.solCruzar({id:a.id,ordenId:'A1'})
  assert.throws(()=>m.como('aux','aux_facturacion').solDescruzar({id:a.id}),/permiso/)
  const r=m.como('jefe','jefe_produccion').solDescruzar({id:a.id})
  assert.equal(r.estado,'Pendiente');assert.equal(r.ordenId,'');assert.equal(r.cruce,'');assert.equal(r.fechaProgramada,'');assert.equal(r.decididoPor,'')
  assert.equal(m.inicio().ordenes.find(o=>o.id==='A1').pedido,'')
  enlazar(m,'SP-0002','A1') // como queda un pedido que sí creó su orden: sin marca de cruce
  assert.throws(()=>c.solDescruzar({id:b.id}),/no está cruzado/)
})
test('el auxiliar solo recibe sus pedidos; quien decide los recibe todos',()=>{
  const m=mundo();pedir(m,'a');m.como('otra','aux_facturacion');m.ctx.solCrear({id:'b',codigo:'300',cantidad:2,fechaRequerida:'2026-12-28',cliente:'Otro'})
  m.como('aux','aux_facturacion');assert.deepEqual(m.inicio().solicitudes.map(x=>x.creadoPor),['aux'])
  m.como('jefe','jefe_produccion');assert.equal(m.inicio().solicitudes.length,2)
})
test('avisos: cada quien recibe lo que espera por él',()=>{
  const m=mundo();pedir(m,'a');pedir(m,'b')
  const avisos=(u,rol,mods)=>{m.como(u,rol,mods);return JSON.parse(JSON.stringify(m.ctx.ordAlertas()))}
  let a=avisos('jefe','jefe_produccion')
  assert.deepEqual(a.programar.map(x=>x.id),['a','b']);assert.match(a.programar[0].texto,/^SP-0001 · ACEITE A · 5 und, pidió aux$/)
  assert.deepEqual(a.cerrar,[{id:'5',texto:'OE-5 · P 5'}]);assert.deepEqual(a.mios,[])
  a=avisos('desp','despachos',['despachos']);assert.deepEqual(a.programar,[]);assert.equal(a.cerrar.length,1)
  a=avisos('g','gerencia');assert.deepEqual([a.cerrar,a.programar,a.mios],[[],[],[]])
  a=avisos('aux','aux_facturacion');assert.deepEqual([a.cerrar,a.programar],[[],[]])
  assert.deepEqual(a.mios.map(x=>[x.numero,x.estado,x.etapa]),[['SP-0001','Pendiente',''],['SP-0002','Pendiente','']])
  enlazar(m,'SP-0001','OE-4');a=avisos('aux','aux_facturacion')
  assert.deepEqual([a.mios[0].estado,a.mios[0].etapa],['Programada','calidad'])
  assert.equal(a.sello,m.inicio().sello,'los avisos y la pantalla hablan del mismo sello')
  assert.throws(()=>avisos('x','viewer'),/permiso/)
})
// ---------- consulta liviana de cambios ----------
const TOKEN='a'.repeat(64)
test('la consulta de cambios pide sesión y no abre hojas si nada cambió',()=>{
  const m=mundo();m.sesion(TOKEN)
  for(const t of ['',undefined,'x','b'.repeat(64),'sess_'+TOKEN])assert.throws(()=>m.ctx.ordVer(t),/SESION_EXPIRADA/,String(t))
  const v=m.ctx.ordVer(TOKEN),antes=m.aperturas()
  m.avanzar(3);assert.equal(m.ctx.ordVer(TOKEN),v);assert.equal(m.aperturas(),antes,'dentro de la ventana no se abre ninguna hoja')
  assert.ok(!m.ctx.RPC_FUNCS_.ordVer,'recibe el token: no va por rpc')
})
test('el sello cambia con un pedido, con una orden y con lo que escriban directo en ERP_PLANTA',()=>{
  const m=mundo();m.sesion(TOKEN);let v=m.ctx.ordVer(TOKEN)
  const cambia=que=>{const w=m.ctx.ordVer(TOKEN);assert.notEqual(w,v,que);v=w}
  pedir(m,'a');cambia('pedido nuevo')
  m.como('jefe','jefe_produccion');m.ctx.solRechazar({id:'a',motivo:'sin material'});cambia('pedido rechazado')
  m.como('desp','despachos',['despachos']);m.ctx.ordCerrarO2({id:'5',o2:'9'});cambia('orden cerrada con O2')
  m.erp.PROGRAMACION.filas.push(fila('E9','24/12/2026','Programada'))
  assert.equal(m.ctx.ordVer(TOKEN),v,'dentro de la ventana no se relee ERP_PLANTA')
  m.avanzar(11);cambia('cambio directo en ERP_PLANTA')
  m.como('jefe','jefe_produccion');assert.ok(m.inicio().ordenes.some(o=>o.id==='E9'))
  m.avanzar(11);assert.equal(m.ctx.ordVer(TOKEN),v,'releer sin cambios no mueve el sello')
})
test('con la caché caliente, abrir la pantalla no abre ninguna hoja',()=>{
  const m=mundo();pedir(m,'a');m.como('jefe','jefe_produccion')
  const a=m.inicio(),antes=m.aperturas(),b=m.inicio()
  assert.equal(m.aperturas(),antes);assert.equal(b.sello,a.sello);assert.deepEqual(b.ordenes,a.ordenes);assert.deepEqual(b.solicitudes,a.solicitudes)
})
test('el auxiliar y los de planta pueden pedir los avisos y la copia diaria',()=>{
  const {ctx}=mundo()
  for(const f of ['ordAlertas','ordAlDia']){assert.ok(ctx.RPC_FUNCS_[f],f);assert.ok(ctx.SOL_AUX_FUNCS_[f],f);assert.ok(ctx.ORD_FUNCS_[f],f)}
  assert.ok(!ctx.ORD_FUNCS_.ordPorCerrar)
})
test('la pestaña de pedidos ya publicada recibe el título de la columna nueva',()=>{
  const m=mundo();pedir(m,'a');const hoja=m.registro.APP_SOLICITUDES
  hoja.getRange(1,19).setValues([['']]) // como la dejó la versión 94
  m.como('aux','aux_facturacion');pedir(m,'b')
  assert.equal(hoja.getRange(1,19).getDisplayValues()[0][0],'cruce')
})

test('cada paso de la orden queda con su hora y las pausas no se cuentan dos veces',()=>{
  const m=mundo(),h=x=>'2026-12-24T'+x+':00.000Z'
  Object.assign(m.ordenes()[4],{creadoEn:h('12:00'),material:'Listo',alistado:{por:'alm',en:h('12:25')},inicio:h('13:00'),fin:h('15:00'),
    pausas:[{inicio:h('13:30'),fin:h('13:50'),motivo:'x'}],agenda:[{inicio:h('13:40'),minutos:20,motivo:'y'},{inicio:h('16:00'),minutos:10,motivo:'fuera'}],
    dictamen:{por:'cal',en:h('15:40')}})
  const o=m.como('desp','despachos',['despachos']).ordCerrarO2({id:'5',o2:'1'})
  assert.deepEqual(JSON.parse(JSON.stringify(o.tiempos)),{programada:h('12:00'),alistado:h('12:25'),inicio:h('13:00'),fin:h('15:00'),pausaMin:30,calidad:h('15:40'),o2:m.ordenes()[4].o2Registro.en})
})
test('empaque devuelto no cuenta como alistado',()=>{
  const {ctx}=mundo(),o={alistado:{en:'2026-12-24T12:00:00.000Z'},material:'Pendiente'}
  assert.equal(ctx.ordTiempos_(o).alistado,'')
  assert.equal(ctx.ordTiempos_({...o,material:'Por aprobar'}).alistado,'2026-12-24T12:00:00.000Z')
})
test('de ERP_PLANTA solo salen las horas de envasado de las terminadas',()=>{
  const {ctx}=mundo()
  const t=ctx.ordDeErp_([CAB,fila('F1','24/12/2026','Finalizada',{Fecha_Fin:'24/12/2026',Hora_Inicio:'7:13:02',Hora_Fin:'8:30:03'}),
    fila('F2','24/12/2026','Finalizada',{Fecha_Fin:'24/12/2026',Hora_Inicio:'13:00:00',Hora_Fin:'6:30:00'}),
    fila('P1','24/12/2026','Programada',{Hora_Inicio:'8:16:33',Hora_Fin:'8:16:33',Fecha_Fin:'24/12/2026'})],PARADAS)
  assert.equal(t.F1.tiempos.inicio,'2026-12-24T12:13:02.000Z');assert.equal(t.F1.tiempos.fin,'2026-12-24T13:30:03.000Z')
  assert.equal(t.F2.tiempos.inicio,'','empezó otro día: no se sabe cuándo');assert.equal(t.P1.tiempos.fin,'')
  assert.equal(t.F1.tiempos.calidad+t.F1.tiempos.o2+t.F1.tiempos.programada,'')
})

