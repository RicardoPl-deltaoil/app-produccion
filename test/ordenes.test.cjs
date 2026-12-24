// Pedidos y órdenes: etapas de la app y de ERP_PLANTA, enlace con los pedidos, permisos y cierre con O2.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path')
const leer=f=>fs.readFileSync(path.join(__dirname,'..','portal',f),'utf8')

const CAB=['ID_Orden','Fecha','ID_Ref','Cantidad_Programada','Herramienta','Estatus','Hora_Inicio','Hora_Fin','Cantidad_Real','Observaciones','Prioridad','Lote/Fecha FP','Equipo_Envasado','Fecha_Fin','Fecha FF','Pesos_referencia','Material_Alistado','Ref_PP','Galones_Programados']
const fila=(id,fecha,estatus,x={})=>{const r=CAB.map(()=>'');Object.entries({ID_Orden:id,Fecha:fecha,ID_Ref:'PRODUCTO '+id,Cantidad_Programada:'10',Estatus:estatus,...x}).forEach(([k,v])=>r[CAB.indexOf(k)]=v);return r}
const PARADAS=[['ID_Parada','ID_Orden','Hora_Inicio_Parada','Hora_Fin_Parada','Motivo','Detalle'],['1','E3','8:00:00','','Falla de máquina',''],['2','E4','8:00:00','8:10:00','Otro','']]
const PROG=[CAB,fila('E1','24/12/2026','Programada'),fila('E2','23/12/2026','Programada',{Material_Alistado:'TRUE'}),
  fila('E3','23/12/2026','En Proceso',{Hora_Inicio:'7:13:02',Material_Alistado:'TRUE'}),fila('E4','1/12/2026','En Proceso'),
  fila('E5','24/12/2026','Finalizada',{Fecha_Fin:'24/12/2026',Cantidad_Real:'9'}),fila('E6','1/12/2026','Programada'),fila('E7','1/1/2026','Finalizada'),fila('','24/12/2026','Programada')]

function mundo(){
  const ahora=Date.now(),eventos=[],registro={}
  const app=(id,extra)=>({id,numero:'OE-'+id,estado:'Programada',material:'Pendiente',producto:'P '+id,codigo:'1',plan:10,creadoEn:new Date(ahora).toISOString(),actualizadoEn:new Date(ahora).toISOString(),...extra})
  let ordenes=[app('1'),app('2',{material:'Listo'}),app('3',{estado:'En proceso'}),app('4',{estado:'En calidad',hechas:10}),
    app('5',{estado:'Por O2',hechas:10,aprobadas:8,rechazadas:2,dictamen:{por:'cal',en:new Date(ahora).toISOString()}}),app('6',{estado:'Anulada'}),
    app('7',{estado:'Cerrada',actualizadoEn:new Date(ahora-30*86400000).toISOString()})]
  const hoja=filas=>({getLastRow:()=>filas.length,getLastColumn:()=>filas[0].length,getMaxRows:()=>1000,setFrozenRows(){},
    getRange(f,c,nf=1,nc=1){const r={getDisplayValues:()=>Array.from({length:nf},(_,i)=>Array.from({length:nc},(_,j)=>String((filas[f-1+i]||[])[c-1+j]??''))),
      setValues(v){v.forEach((x,i)=>x.forEach((y,j)=>{(filas[f-1+i]=filas[f-1+i]||[])[c-1+j]=y}));return r},setNumberFormat:()=>r};return r}})
  const erp={PROGRAMACION:hoja(PROG),PARADAS:hoja(PARADAS),REFERENCIAS:hoja([['ID_Ref','Nombre_Producto'],['300','ACEITE A']])}
  const ctx={RPC_FUNCS_:{},RPC_MODULE_:{},CURRENT_USER_:'',CURRENT_ROLE_:'',CURRENT_MODULES_:[],PROD_ERP_ID_:'erp',PLANTA_HERRAMIENTAS_:['FILTRO'],
    prodRegistro_:()=>({getSheetByName:k=>registro[k],insertSheet:k=>(registro[k]=hoja([[]]),registro[k])}),prodLock_:()=>({releaseLock(){}}),prodCacheGet_:()=>null,prodCachePut_(){},prodLog_(){},
    SpreadsheetApp:{flush(){},openById:()=>({getSheetByName:k=>erp[k]})},Utilities:{formatDate:()=>'2026-12-24',getUuid:()=>'u'},CacheService:{getScriptCache:()=>({remove(){}})}}
  vm.createContext(ctx)
  for(const f of ['PlantaServidor.gs','SolicitudesServidor.gs','OrdenesServidor.gs'])vm.runInContext(leer(f),ctx,{filename:f})
  Object.assign(ctx,{plantaLeer_:()=>ordenes.map((o,i)=>({...structuredClone(o),_fila:i+2})),plantaGuardar_:o=>{const x=structuredClone(o);delete x._fila;ordenes[o._fila-2]=x},
    plantaLeerRapido_:()=>structuredClone(ordenes),plantaEvento_:(o,a,k,d)=>eventos.push([ctx.CURRENT_USER_,ctx.CURRENT_ROLE_,o.id,a])})
  const como=(usuario,rol,modulos=['produccion'])=>{ctx.CURRENT_USER_=usuario;ctx.CURRENT_ROLE_=rol;ctx.CURRENT_MODULES_=modulos;return ctx}
  // Los datos que vuelven de vm se normalizan para compararlos.
  const inicio=()=>JSON.parse(JSON.stringify(ctx.ordInicio()))
  return {ctx,como,inicio,eventos,ordenes:()=>ordenes,registro}
}
function pedir(m,id,producto='300'){m.como('aux','aux_facturacion');return m.ctx.solCrear({id,codigo:producto,cantidad:5,fechaRequerida:'2026-12-28',cliente:'Cliente '+id})}
// Deja un pedido programado apuntando a una orden dada.
function enlazar(m,numero,ordenId){const f=m.registro.APP_SOLICITUDES.getRange(1,1,20,18).getDisplayValues(),i=f.findIndex(r=>r[1]===numero),cols=f[0]
  m.registro.APP_SOLICITUDES.getRange(i+1,cols.indexOf('estado')+1).setValues([['Programada']]);m.registro.APP_SOLICITUDES.getRange(i+1,cols.indexOf('ordenId')+1).setValues([[ordenId]])}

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
  assert.equal(j.decide,true);assert.equal(j.ordenes.find(o=>o.id==='4').pedido,'SP-0002 · Cliente b');assert.equal(j.solicitudes.length,4)
  m.como('desp','despachos',['despachos']);assert.equal(m.inicio().ordenes.find(o=>o.id==='4').pedido,'SP-0002 · Cliente b')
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
  for(const rol of ['envasado','almacenista','calidad','conductor','analyst','viewer']){const c=m.como('x',rol);assert.throws(()=>c.ordInicio(),/permiso/);assert.throws(()=>c.ordCerrarO2({id:'5',o2:'1'}),/permiso/)}
})
test('menú: despachos y auxiliar entran a Producción solo a Pedidos y órdenes',()=>{
  const {ctx}=mundo(),cat=[{id:'cartera'},{id:'despachos'},{id:'produccion'}]
  const info=(rol,mods)=>JSON.parse(JSON.stringify(ctx.ordPortalInfo_(rol,mods,{modulos:cat.filter(m=>mods.includes(m.id))},cat)))
  assert.deepEqual(info('despachos',['despachos']),{modulos:[{id:'despachos'},{id:'produccion'}],soloPedidos:true})
  assert.equal(info('despachos',['despachos','produccion']).soloPedidos,false) // ya la tenía: la ve completa
  assert.equal(info('aux_facturacion',['produccion']).soloPedidos,true)
  assert.deepEqual(info('gerencia',['cartera']),{modulos:[{id:'cartera'}],soloPedidos:false})
  assert.equal(info('jefe_produccion',['produccion']).soloPedidos,false)
  assert.equal(ctx.RPC_MODULE_.ordInicio,undefined);assert.equal(ctx.RPC_MODULE_.solCrear,'produccion')
})
