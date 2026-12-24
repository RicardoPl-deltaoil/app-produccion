// Prueba la lógica pura de portal/PlantaServidor.gs (sin Google).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path')
const ctx={RPC_FUNCS_:{},RPC_MODULE_:{},Date,JSON,Math,Number,String,Array,Object,Error,isFinite}
vm.createContext(ctx)
vm.runInContext(fs.readFileSync(path.join(__dirname,'..','portal','PlantaServidor.gs'),'utf8'),ctx)
const ap=(rol,u,o,acc,d,t)=>ctx.plantaAplicar_(rol,u,o,acc,d,t).orden
const T0=Date.parse('2026-12-18T13:00:00Z')

function nueva(){return ap('supervisor','sup',null,'crear',{id:'X1',numero:'OE-1',codigo:'0030003000001',producto:'MOTORVID 1/4',plan:10,asignados:['env1'],operarios:['123','126'],herramienta:'FILTRO',prioridad:2,lote:'2710 15/12/2026',pesos:{min:100,optimo:102,max:104},refNombre:'MOTORVID PRES 1/4',refPP:'PP MOTORVID',factorGalones:0.25},T0)}

test('registra funciones de la app',()=>{
  assert.equal(ctx.RPC_FUNCS_.plantaAccion,1);assert.equal(ctx.RPC_MODULE_.plantaInicio,'produccion')
})
test('solo jefe o supervisor crean órdenes',()=>{
  assert.throws(()=>ap('envasado','env1',null,'crear',{id:'a',numero:'1',codigo:'1',producto:'p',plan:1,asignados:['env1']}))
  assert.throws(()=>ap('almacenista','a',null,'crear',{id:'a',numero:'1',codigo:'1',producto:'p',plan:1,asignados:['env1']}))
  const o=nueva();assert.equal(o.estado,'Programada');assert.equal(o.material,'Pendiente')
  assert.throws(()=>ap('jefe_produccion','j',null,'crear',{id:'a',numero:'1',codigo:'1',producto:'p',plan:1,asignados:[]}),/operarios/)
  const solo=ap('jefe_produccion','j',null,'crear',{id:'b',numero:'2',codigo:'1',producto:'p',plan:1,operarios:['98']});
  assert.ok(ctx.plantaVisible_('envasado','cualquiera',solo,T0),'sin envasador asignado la ve cualquier envasador')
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
  assert.deepEqual([o.estado,o.hechas,o.aprobadas,o.rechazadas,o.liberadaDespachos],['Por O2',8,6,2,true])
  assert.throws(()=>ap('jefe_produccion','j',o,'cerrar_o2',{},T0),/O2/)
  assert.throws(()=>ap('supervisor','s',o,'cerrar_o2',{o2:'   '},T0),/O2/)
  for(const rol of ['calidad','envasado','almacenista'])assert.throws(()=>ap(rol,'u',o,'cerrar_o2',{o2:'1'},T0))
  assert.ok(ctx.plantaVisible_('jefe_produccion','j',o,T0+30*86400000),'no desaparece hasta tener O2')
  const c=ap('supervisor','sup',o,'cerrar_o2',{o2:' 4521 '},T0+90000)
  assert.deepEqual([c.estado,c.o2,c.o2Registro.por],['Cerrada','4521','sup'])
  assert.throws(()=>ap('supervisor','sup',c,'cerrar_o2',{o2:'9'},T0))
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

const eq=(a,b,m)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),b,m)
test('operarios entran y salen, y la orden sale con la forma de ERP_PLANTA',()=>{
  let o=nueva()
  o=ap('envasado','env1',o,'iniciar',{},T0+0)
  eq(o.registroOperarios.map(r=>r.codigo),['123','126'])
  o=ap('supervisor','sup',o,'reasignar',{asignados:['env1'],operarios:['123','131']},T0+600000) // sale 126, entra 131
  assert.equal(o.registroOperarios.find(r=>r.codigo==='126').fin,new Date(T0+600000).toISOString())
  o=ap('supervisor','sup',o,'programar_pausa',{inicio:T0+900000,minutos:10,motivo:'Descanso Programado'},T0+600001)
  o=ap('envasado','env1',o,'pausar',{motivo:'Falta de material · tapas'},T0+1800000)
  o=ap('envasado','env1',o,'reanudar',{},T0+2100000)
  o=ap('envasado','env1',o,'cerrar',{hechas:10},T0+3600000)
  o=ap('calidad','c',o,'dictamen',{aprobadas:9,motivo:'Golpe'},T0+3700000)
  const fF=v=>{const d=new Date(Date.parse(v)-5*3600000);return String(d.getUTCDate()).padStart(2,'0')+'/'+String(d.getUTCMonth()+1).padStart(2,'0')+'/'+d.getUTCFullYear()}
  const fH=v=>{const d=new Date(Date.parse(v)-5*3600000);return d.getUTCHours()+':'+String(d.getUTCMinutes()).padStart(2,'0')+':'+String(d.getUTCSeconds()).padStart(2,'0')}
  const anul=ap('jefe_produccion','j',null,'crear',{id:'Z',numero:'OE-9',codigo:'1',producto:'x',plan:1,operarios:['1']},T0)
  const e=ctx.plantaFilasErp_([o,ap('jefe_produccion','j',anul,'anular',{motivo:'no'},T0)],fF,fH,T0+4000000)
  assert.equal(e.PROGRAMACION.length,2,'la anulada no sale')
  const h=e.PROGRAMACION[0],f=e.PROGRAMACION[1],c=n=>f[h.indexOf(n)]
  eq([c('ID_Orden'),c('ID_Ref'),c('Cantidad_Programada'),c('Herramienta'),c('Estatus'),c('Hora_Inicio'),c('Hora_Fin'),c('Cantidad_Real'),c('Prioridad'),c('Lote/Fecha FP'),c('Equipo_Envasado'),c('Fecha_Fin'),c('Material_Alistado'),c('Ref_PP'),c('Galones_Programados')],
    ['OE-1','MOTORVID PRES 1/4','10','FILTRO','Finalizada','8:00:00','9:00:00','10','2','2710 15/12/2026','123 , 131','18/12/2026','','PP MOTORVID','2.5'])
  const enMarcha=ctx.plantaFilasErp_([ap('envasado','env1',nueva(),'iniciar',{},T0)],fF,fH,T0+60000).PROGRAMACION[1]
  assert.equal(enMarcha[h.indexOf('Estatus')],'En Proceso','la orden iniciada sale En Proceso (si no, el portal borra sus horas)')
  assert.equal(enMarcha[h.indexOf('Hora_Inicio')],'8:00:00')
  assert.match(c('Pesos_referencia'),/PESO MÌNIMO 100 PESO ÒPTIMO 102 PESO MÀXIMO 104/)
  assert.match(c('Observaciones'),/9 aprobadas, 1 rechazadas/)
  eq(e.PARADAS.slice(1).map(r=>r.slice(2,6)),[['8:30:00','8:35:00','Falta de material','tapas'],['8:15:00','8:25:00','Descanso Programado','']])
  eq(e.REGISTRO_OPERARIOS.slice(1).map(r=>r.slice(2,5)),[['123','8:00:00','9:00:00'],['126','8:00:00','8:10:00'],['131','8:10:00','9:00:00']])
})
