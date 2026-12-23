const test=require('node:test'),assert=require('node:assert/strict'),L=require('../www/logica.js')
const o={id:'1',estado:'Programada',material:'Pendiente',asignados:['env1'],plan:10}
test('botones por rol',()=>{
  assert.deepEqual(L.acciones('supervisor','s',o),['programar_pausa','reasignar','anular'])
  assert.deepEqual(L.acciones('jefe_produccion','j',{...o,material:'Por aprobar',estado:'En proceso'}),['aceptar_material','devolver_material','programar_pausa','reasignar'])
  assert.deepEqual(L.acciones('almacenista','a',o),['enviar_aprobacion'])
  assert.deepEqual(L.acciones('almacenista','a',{...o,material:'Por aprobar'}),[])
  assert.deepEqual(L.acciones('envasado','env1',o),['iniciar'])
  assert.deepEqual(L.acciones('envasado','env2',o),[])
  assert.deepEqual(L.acciones('envasado','env2',{...o,asignados:[]}),['iniciar'])
  assert.deepEqual(L.acciones('envasado','env1',{...o,estado:'Pausada'}),['reanudar','cerrar'])
  assert.deepEqual(L.acciones('calidad','c',{...o,estado:'En calidad'}),['dictamen'])
  const po={...o,estado:'Por O2'}
  for(const r of ['jefe_produccion','supervisor'])assert.deepEqual(L.acciones(r,'j',po),['cerrar_o2'])
  for(const r of ['calidad','envasado','almacenista'])assert.deepEqual(L.acciones(r,'x',po),[])
  assert.equal(L.filtrar('supervisor','ordenes',[po]).length,1)
  assert.equal(L.filtrar('calidad','cerradas',[po]).length,1)
  assert.deepEqual(L.acciones('calidad','c',o),[])
})
test('pestañas y filtros',()=>{
  assert.equal(L.pestanas('supervisor').length,4);assert.equal(L.pestanas('envasado').length,1)
  const lista=[o,{...o,id:'2',material:'Listo'},{...o,id:'3',estado:'Cerrada'}]
  assert.deepEqual(L.filtrar('almacenista','ordenes',lista).map(x=>x.id),['1','3'])
  assert.deepEqual(L.filtrar('almacenista','enviadas',lista).map(x=>x.id),['2'])
  assert.deepEqual(L.filtrar('supervisor','cerradas',lista).map(x=>x.id),['3'])
})
test('buscador sin tildes y versión',()=>{
  assert.deepEqual(L.buscar([['01','Aceité azul'],['02','Aceite']],'AZUL aceite 01'),[['01','Aceité azul']])
  assert.ok(L.vnum('0.10.0')>L.vnum('0.9.9'))
})
