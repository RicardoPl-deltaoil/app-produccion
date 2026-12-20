const test=require('node:test');
const assert=require('node:assert/strict');
const L=require('../www/logica.js');
test('Bodega 21 normaliza al indexar y conserva todas las coincidencias',()=>{
  const filas=Array.from({length:800},(_,i)=>[String(i).padStart(13,'0'),'LUBRICÁNTE AZUL '+i]);
  let lecturas=0;
  const buscar=L.indice(filas,r=>{lecturas++;return r.join(' ');});
  assert.equal(buscar('azul lubricante').length,800);
  assert.equal(buscar('lubricante',25).length,25);
  assert.deepEqual(buscar('0000000000761 azul'),[filas[761]]);
  assert.equal(lecturas,800);
  assert.equal(L.saldo('0.00'),0);
  assert.equal(L.saldo(''),null);
  assert.equal(L.saldo('12,5'),12.5);
});
test('tiempo neto excluye pausas, en pausa se muestra solo el intervalo actual',()=>{
  const o={estado:'En proceso',inicio:'2026-12-20T10:00:00Z',
    pausas:[{inicio:'2026-12-20T10:10:00Z',fin:'2026-12-20T10:30:00Z'}]};
  const ahora=Date.parse('2026-12-20T11:30:00Z');
  assert.equal(L.transcurrido(o,ahora),'1 h 10 min');
  assert.equal(L.transcurrido({...o,estado:'Pausada',pausa:{inicio:'2026-12-20T11:25:00Z'}},ahora),'0 h 05 min');
  assert.equal(L.transcurrido({},ahora),'');
});
test('los pendientes quedan vinculados a la cuenta y al rol',()=>{
  const s={user:'A',role:'envasado'};
  assert.notEqual(L.claveBandeja(s),L.claveBandeja({...s,user:'B'}));
  assert.notEqual(L.claveBandeja(s),L.claveBandeja({...s,role:'supervisor'}));
  assert.equal(L.claveBandeja(s),L.claveBandeja({...s,token:'renovado'}));
});
test('sincronización con respuesta rápida tras cambios y espera progresiva ante fallos',()=>{
  assert.ok(L.intervalo(0,0,false)<1000);
  assert.ok(L.intervalo(12,0,false)>L.intervalo(0,0,false));
  assert.ok(L.intervalo(12,0,true)>L.intervalo(12,0,false));
  assert.ok(L.intervalo(0,3,false)>L.intervalo(0,1,false));
  assert.ok(L.intervalo(0,10,false)<=30000);
});
