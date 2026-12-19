// Prueba la lógica pura de portal/PlantaServidor.gs (sin Google).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path')
const ctx={RPC_FUNCS_:{},RPC_MODULE_:{},Date,JSON,Math,Number,String,Array,Object,Error,isFinite}
vm.createContext(ctx)
vm.runInContext(fs.readFileSync(path.join(__dirname,'..','portal','PlantaServidor.gs'),'utf8'),ctx)
const ap=(rol,u,o,acc,d,t)=>ctx.plantaAplicar_(rol,u,o,acc,d,t).orden
const T0=Date.parse('2026-12-18T13:00:00Z')

function nueva(){return ap('supervisor','sup',null,'crear',{id:'X1',numero:'OE-1',codigo:'0030003000001',producto:'MOTORVID 1/4',plan:10,asignados:['env1']},T0)}

test('registra funciones de la app',()=>{
  assert.equal(ctx.RPC_FUNCS_.plantaAccion,1);assert.equal(ctx.RPC_MODULE_.plantaInicio,'produccion')
})
test('solo jefe o supervisor crean órdenes',()=>{
  assert.throws(()=>ap('envasado','env1',null,'crear',{id:'a',numero:'1',codigo:'1',producto:'p',plan:1,asignados:['env1']}))
  assert.throws(()=>ap('almacenista','a',null,'crear',{id:'a',numero:'1',codigo:'1',producto:'p',plan:1,asignados:['env1']}))
  const o=nueva();assert.equal(o.estado,'Programada');assert.equal(o.material,'Pendiente')
  assert.throws(()=>ap('jefe_produccion','j',null,'crear',{id:'a',numero:'1',codigo:'1',producto:'p',plan:1,asignados:[]}),/envasador/)
})
test('flujo completo con aprobación parcial',()=>{
  let o=nueva()
  assert.throws(()=>ap('envasado','otro',o,'iniciar',{},T0),'no asignado')
  o=ap('envasado','env1',o,'iniciar',{},T0+1000) // sin material: se puede
  assert.equal(o.inicioSinMaterial,true)
  assert.throws(()=>ap('supervisor','sup',o,'aceptar_material',{},T0),'aún no lo envía almacén')
  o=ap('almacenista','alm',o,'enviar_aprobacion',{items:[{codigo:'0010004000001',entregado:10}]},T0+2000)
  assert.equal(o.material,'Por aprobar')
  assert.throws(()=>ap('almacenista','alm',o,'aceptar_material',{},T0))
  o=ap('jefe_produccion','jefe',o,'aceptar_material',{},T0+3000);assert.equal(o.material,'Listo')
  o=ap('supervisor','sup',o,'programar_pausa',{inicio:T0+3600000,minutos:15,motivo:'Almuerzo'},T0+4000)
  assert.equal(o.agenda.length,1)
  o=ap('envasado','env1',o,'pausar',{motivo:'Falla de máquina'},T0+5000);assert.equal(o.estado,'Pausada')
  o=ap('envasado','env1',o,'reanudar',{},T0+65000);assert.equal(o.pausas.length,1);assert.equal(o.estado,'En proceso')
  assert.throws(()=>ap('envasado','env1',o,'cerrar',{hechas:8},T0),/incompleta/)
  o=ap('envasado','env1',o,'cerrar',{hechas:8,nota:'Se acabó la tapa'},T0+70000)
  assert.equal(o.estado,'En calidad');assert.equal(o.incompleta,true)
  assert.throws(()=>ap('supervisor','sup',o,'dictamen',{aprobadas:8},T0))
  assert.throws(()=>ap('calidad','cal',o,'dictamen',{aprobadas:9},T0),/superar/)
  assert.throws(()=>ap('calidad','cal',o,'dictamen',{aprobadas:6},T0),/motivo/)
  o=ap('calidad','cal',o,'dictamen',{aprobadas:6,motivo:'Etiqueta torcida'},T0+80000)
  assert.deepEqual([o.estado,o.hechas,o.aprobadas,o.rechazadas,o.liberadaDespachos],['Cerrada',8,6,2,true])
  assert.throws(()=>ap('calidad','cal',o,'dictamen',{aprobadas:6},T0))
})
test('cerrar estando en pausa cierra la pausa',()=>{
  let o=ap('envasado','env1',nueva(),'iniciar',{},T0)
  o=ap('envasado','env1',o,'pausar',{motivo:'Sin etiqueta'},T0+1000)
  o=ap('envasado','env1',o,'cerrar',{hechas:10},T0+2000)
  assert.equal(o.pausa,undefined);assert.equal(o.pausas.length,1);assert.equal(o.incompleta,false)
})
test('devolver material y anular',()=>{
  let o=ap('almacenista','a',nueva(),'enviar_aprobacion',{},T0)
  o=ap('supervisor','s',o,'devolver_material',{motivo:'Faltan cajas'},T0);assert.equal(o.material,'Pendiente')
  o=ap('jefe_produccion','j',o,'anular',{motivo:'Cambio de plan'},T0);assert.equal(o.estado,'Anulada')
  assert.throws(()=>ap('almacenista','a',o,'enviar_aprobacion',{},T0))
})
test('qué ve cada rol',()=>{
  const o=nueva(),cal=Object.assign({},o,{estado:'En calidad'})
  assert.ok(ctx.plantaVisible_('supervisor','s',o,T0))
  assert.ok(ctx.plantaVisible_('envasado','env1',o,T0));assert.ok(!ctx.plantaVisible_('envasado','env2',o,T0))
  assert.ok(ctx.plantaVisible_('almacenista','a',o,T0));assert.ok(!ctx.plantaVisible_('calidad','c',o,T0))
  assert.ok(ctx.plantaVisible_('calidad','c',cal,T0))
  const r=ctx.plantaRecortar_('almacenista',o);assert.equal(r.asignados,undefined);assert.ok('empaque' in r)
})
test('empaque requerido solo cuenta envases, cajas, etiquetas y tapas',()=>{
  const comp=[['0010004000010','Envase 1/4','','UND',1],['0010007000002','Tapa','','UND',1],['0010006000003','Etiqueta','','UND',1],['0010005000001','Caja x24','','UND',1/24],['0020010000001','PP motor','','GL',0.25],['0010002000001','Aditivo','','GL',0.01]]
  const e=ctx.plantaCalcEmpaque_(comp,48,{'0010004000010':30})
  assert.deepEqual(e.map(x=>x.codigo),['0010004000010','0010007000002','0010006000003','0010005000001'])
  assert.equal(e[0].requerido,48);assert.equal(e[0].saldo,30);assert.equal(e[3].requerido,2);assert.equal(e[1].saldo,null)
})
