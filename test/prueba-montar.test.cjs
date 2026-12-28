// La prueba de una sola orden que se corre en el editor contra ERP_PLANTA, ensayada antes sobre hojas simuladas.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), vm = require('vm'), path = require('path');
const { mundo, HOY } = require('./mundo-montar.cjs');

function conPrueba(dueno = true) {
  const m = mundo();
  m.ctx.requireOwnerEditor_ = () => { if (!dueno) throw new Error('Solo el propietario puede administrar usuarios.'); };
  m.ctx.ordUi = () => '<section>Montar órdenes</section>';
  m.ctx.Logger = { log() {} };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'portal', 'montar', 'PruebaMontar.gs'), 'utf8'), m.ctx, { filename: 'PruebaMontar.gs' });
  return m;
}
const foto = (m) => JSON.stringify(m.prog.filas.filter((f) => f.length).map((f) => f.map(String)));

test('poner monta una sola orden de prueba, al final, sin tocar las demás', () => {
  const m = conPrueba(), antes = foto(m);
  const r = m.ctx.adminPruebaMontarPoner();
  assert.deepStrictEqual([...r.problemas], []);
  assert.strictEqual(r.ok, true);
  const filas = m.prog.filas.filter((f) => f.length), nueva = filas[filas.length - 1];
  assert.strictEqual(JSON.stringify(filas.slice(0, -1).map((f) => f.map(String))), antes);
  assert.strictEqual(String(nueva[0]), r.orden);
  assert.strictEqual(String(nueva[2]), 'GRASA LITIO ROJA EP NLGI 2 PRES 15/1'); // el producto de la última orden de la hoja
  assert.strictEqual(String(nueva[3]), '1');
  assert.strictEqual(String(nueva[5]), 'Programada');
  assert.strictEqual(String(nueva[9]), 'PRUEBA DEL PORTAL - NO PRODUCIR');
  assert.strictEqual(String(nueva[10]), '99');
  assert.strictEqual(m.cargas()[0].fecha, HOY);
  assert.strictEqual(m.ctx.CURRENT_ROLE_, ''); // no deja el permiso puesto
});

test('quitar deja PROGRAMACION como estaba', () => {
  const m = conPrueba(), antes = foto(m);
  m.ctx.adminPruebaMontarPoner();
  const r = m.ctx.adminPruebaMontarQuitar();
  assert.deepStrictEqual([...r.problemas], []);
  assert.strictEqual(r.quitadas, 1);
  assert.strictEqual(foto(m), antes);
  assert.throws(() => m.ctx.adminPruebaMontarQuitar(), /No hay orden de prueba/);
});

test('no pone una segunda orden de prueba', () => {
  const m = conPrueba();
  m.ctx.adminPruebaMontarPoner();
  const antes = foto(m);
  assert.throws(() => m.ctx.adminPruebaMontarPoner(), /Ya hay una orden de prueba/);
  assert.strictEqual(foto(m), antes);
});

test('avisa si otra fila cambió mientras se escribía', () => {
  const m = conPrueba();
  m.alEscribirPrograma(() => { m.prog.filas[1][8] = '99'; });
  const r = m.ctx.adminPruebaMontarPoner();
  assert.strictEqual(r.ok, false);
  assert.match(r.problemas.join(' '), /aaaa0001/);
});

test('solo el dueño del editor la puede correr', () => {
  const m = conPrueba(false), antes = foto(m);
  assert.throws(() => m.ctx.adminPruebaMontarPoner(), /propietario/);
  assert.throws(() => m.ctx.adminPruebaMontarQuitar(), /propietario/);
  assert.strictEqual(foto(m), antes);
});
