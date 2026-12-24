// Pestaña Órdenes del portal: etapas y cierre con O2, sobre la lógica real de PlantaServidor.gs.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path')
const leer=f=>fs.readFileSync(path.join(__dirname,'..','portal',f),'utf8')
const ctx={RPC_FUNCS_:{},RPC_MODULE_:{},Date,JSON,Math,Number,String,Array,Object,Error,isFinite}
vm.createContext(ctx);vm.runInContext(leer('PlantaServidor.gs'),ctx);vm.runInContext(leer('OrdenesServidor.gs'),ctx)
let ordenes=[],eventos=[]
Object.assign(ctx,{CURRENT_USER_:'',CURRENT_ROLE_:'',prodLock_:()=>({releaseLock(){}}),
  plantaLeer_:()=>ordenes.map((o,i)=>({...structuredClone(o),_fila:i+2})),plantaGuardar_:o=>{const x=structuredClone(o);delete x._fila;ordenes[o._fila-2]=x},
  plantaEvento_:(o,a,k,d)=>eventos.push([ctx.CURRENT_USER_,ctx.CURRENT_ROLE_,o.id,a,d])})
ctx.plantaLeerRapido_=ctx.plantaLeer_
const como=(u,r)=>{ctx.CURRENT_USER_=u;ctx.CURRENT_ROLE_=r}
const ahora=Date.now()
function orden(id,extra){return {id,numero:'OE-'+id,estado:'Programada',material:'Pendiente',producto:'P',codigo:'1',plan:10,creadoEn:new Date(ahora).toISOString(),actualizadoEn:new Date(ahora).toISOString(),...extra}}
function reset(){eventos=[];ordenes=[orden('1'),orden('2',{material:'Listo'}),orden('3',{estado:'En proceso'}),orden('4',{estado:'En calidad',hechas:10}),
  orden('5',{estado:'Por O2',hechas:10,aprobadas:8,rechazadas:2,dictamen:{por:'cal',en:new Date(ahora).toISOString()}}),orden('6',{estado:'Anulada'}),
  orden('7',{estado:'Cerrada',actualizadoEn:new Date(ahora-30*86400000).toISOString()})]}

test('cada orden cae en su etapa y no salen anuladas ni cerradas viejas',()=>{
  reset();como('desp','despachos');const r=ctx.ordInicio()
  assert.deepEqual(r.ordenes.map(o=>[o.id,o.etapa]),[['1','almacen'],['2','envasado'],['3','envasado'],['4','calidad'],['5','liberada']]);assert.equal(r.cierra,true)
})
test('el jefe de despachos cierra con la O2 solo lo que calidad liberó',()=>{
  reset();como('desp','despachos')
  for(const id of ['1','3','4'])assert.throws(()=>ctx.ordCerrarO2({id,o2:'99'}),/Calidad todavía/)
  assert.throws(()=>ctx.ordCerrarO2({id:'5',o2:'  '}),/O2/)
  const c=ctx.ordCerrarO2({id:'5',o2:' 4567 '});assert.equal(c.etapa,'cerrada');assert.equal(c.o2,'4567');assert.equal(c.o2Por,'desp')
  assert.equal(ordenes[4].estado,'Cerrada');assert.deepEqual(eventos.map(e=>e.slice(0,4)),[['desp','despachos','5','cerrar_o2']])
  assert.equal(ctx.ordCerrarO2({id:'5',o2:'4567'}).o2,'4567');assert.equal(eventos.length,1,'reintento sin duplicar')
  assert.throws(()=>ctx.ordCerrarO2({id:'5',o2:'111'}),/ya la cerró desp/)
})
test('gerencia consulta sin cerrar y otros roles no entran',()=>{
  reset();como('g','gerencia');assert.equal(ctx.ordInicio().cierra,false);assert.throws(()=>ctx.ordCerrarO2({id:'5',o2:'1'}),/consultar/)
  for(const rol of ['envasado','almacenista','calidad','conductor','aux_facturacion','analyst']){como('x',rol);assert.throws(()=>ctx.ordInicio(),/permiso/);assert.throws(()=>ctx.ordCerrarO2({id:'5',o2:'1'}),/permiso/)}
})
test('la pestaña se asigna por rol',()=>{
  const m=(role,mods)=>[...ctx.ordModulos_({role},mods)]
  assert.deepEqual(m('despachos',['despachos']),['despachos','ordenes']);assert.deepEqual(m('supervisor',['produccion']),['produccion','ordenes'])
  assert.deepEqual(m('envasado',['produccion']),['produccion']);assert.deepEqual(m('analyst',['cartera','ordenes']),['cartera'])
})
