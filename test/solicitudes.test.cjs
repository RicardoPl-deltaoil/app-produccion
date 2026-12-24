// Solicitudes de pedidos: permisos, validaciones y escritura en PROGRAMACION con hojas simuladas.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), vm = require('vm');
const codigo = fs.readFileSync(__dirname + '/../portal/SolicitudesServidor.gs', 'utf8');

function hoja(filas, cols) {
  const h = {
    filas, getLastRow: () => h.filas.length, getMaxRows: () => 1000, insertRowsAfter() {}, setFrozenRows() {},
    getRange(f, c, nf = 1, nc = 1) {
      const r = {
        getDisplayValues: () => Array.from({ length: nf }, (_, i) => Array.from({ length: nc }, (_, j) => String((h.filas[f - 1 + i] || [])[c - 1 + j] ?? ''))),
        setValues(v) { v.forEach((fila, i) => { const d = (h.filas[f - 1 + i] = h.filas[f - 1 + i] || []); fila.forEach((x, j) => { d[c - 1 + j] = typeof x === 'string' && x[0] === "'" ? x.slice(1) : x; /* Sheets oculta el apóstrofo */ }); }); return r; },
        setNumberFormat: () => r,
      };
      return r;
    },
  };
  return h;
}
const CABECERA = ['ID_Orden', 'Fecha', 'ID_Ref', 'Cantidad_Programada', 'Herramienta', 'Estatus', 'Hora_Inicio', 'Hora_Fin', 'Cantidad_Real', 'Observaciones', 'Prioridad', 'Lote/Fecha FP', 'Equipo_Envasado', 'Fecha_Fin', 'Fecha FF', 'Pesos_referencia', 'Material_Alistado', 'Ref_PP', 'Galones_Programados'];

function mundo() {
  const registro = {}, prog = hoja([CABECERA.slice(), ['aaaaaaaa', '1/1/2026', 'X', 1], ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'formula']]);
  const refs = hoja([['ID_Ref', 'Nombre_Producto'], ['30010000001', 'ACEITE A'], ['30010000002', 'ACEITE B']]);
  let n = 0;
  const ctx = {
    RPC_FUNCS_: {}, RPC_MODULE_: {}, PROD_ERP_ID_: 'erp', PLANTA_HERRAMIENTAS_: ['FILTRO'], CURRENT_ROLE_: '', CURRENT_USER_: '',
    prodRegistro_: () => ({ getSheetByName: (k) => registro[k], insertSheet: (k) => (registro[k] = hoja([])) }),
    prodLock_: () => ({ releaseLock() {} }), prodCacheGet_: () => null, prodCachePut_() {}, prodLog_() {},
    CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) },
    SpreadsheetApp: { flush() {}, openById: () => ({ getSheetByName: (k) => (k === 'PROGRAMACION' ? prog : refs), getSpreadsheetTimeZone: () => 'America/Bogota' }) },
    Utilities: {
      getUuid: () => (++n).toString(16).padStart(8, '0') + '-0000-0000-0000-000000000000',
      formatDate: (d, tz, f) => (f === 'yyyy-MM-dd' ? '2026-12-23' : '2026-12-23 10:00:00'),
      parseDate: (s) => 'FECHA ' + s,
    },
  };
  vm.createContext(ctx);
  vm.runInContext(codigo, ctx);
  const como = (rol, usuario = rol) => { ctx.CURRENT_ROLE_ = rol; ctx.CURRENT_USER_ = usuario; return ctx; };
  return { como, prog, registro };
}
const pedido = { id: 'abc1', codigo: '30010000001', cantidad: 12, fechaRequerida: '2026-12-28', cliente: 'Cliente 1', nota: '=1+1' };

test('el auxiliar pide y el jefe programa: una sola fila en PROGRAMACION, sin tocar R y S', () => {
  const m = mundo(), s = m.como('aux_facturacion').solCrear(pedido);
  assert.equal(s.numero, 'SP-0001');
  assert.equal(s.estado, 'Pendiente');
  assert.equal(m.como('aux_facturacion').solCrear(pedido).numero, 'SP-0001'); // doble envío
  const r = m.como('jefe_produccion').solProgramar({ id: 'abc1', fechaProgramada: '2026-12-24', prioridad: '2', herramienta: 'FILTRO' });
  assert.equal(r.estado, 'Programada');
  const fila = m.prog.filas[2]; // justo después de la última con ID_Orden
  assert.equal(fila[0], r.ordenId);
  assert.match(fila[0], /^[0-9a-f]{8}$/);
  assert.deepEqual(fila.slice(1, 6), ['FECHA 2026-12-24', 'ACEITE A', 12, 'FILTRO', 'Programada']);
  assert.equal(fila[9], 'Solicitud SP-0001 · Cliente 1 · =1+1');
  assert.equal(fila[10], 2);
  assert.equal(fila[17], 'formula');
  assert.throws(() => m.como('jefe_produccion').solProgramar({ id: 'abc1', fechaProgramada: '2026-12-24' }), /ya fue atendida/);
  assert.equal(m.prog.filas.length, 3);
});

test('reintento después de escribir en ERP_PLANTA no duplica la orden', () => {
  const m = mundo();
  m.como('aux_facturacion').solCrear(pedido);
  m.prog.filas[2] = ['bbbbbbbb', '', '', '', '', '', '', '', '', 'Solicitud SP-0001 · Cliente 1'];
  const r = m.como('jefe_produccion').solProgramar({ id: 'abc1', fechaProgramada: '2026-12-24' });
  assert.equal(r.ordenId, 'bbbbbbbb');
  assert.equal(m.prog.filas.length, 3);
});

test('si cambian las columnas no escribe y la solicitud sigue pendiente', () => {
  const m = mundo();
  m.como('aux_facturacion').solCrear(pedido);
  m.prog.filas[0][2] = 'Otra';
  assert.throws(() => m.como('jefe_produccion').solProgramar({ id: 'abc1', fechaProgramada: '2026-12-24' }), /columnas/);
  assert.equal(m.como('jefe_produccion').solInicio().solicitudes[0].estado, 'Pendiente');
});

test('permisos y validaciones', () => {
  const m = mundo();
  m.como('aux_facturacion').solCrear(pedido);
  assert.throws(() => m.como('aux_facturacion').solProgramar({ id: 'abc1', fechaProgramada: '2026-12-24' }), /permiso/);
  assert.throws(() => m.como('jefe_produccion').solCrear({ ...pedido, id: 'x' }), /permiso/);
  assert.throws(() => m.como('supervisor').solInicio(), /permiso/);
  assert.throws(() => m.como('jefe_produccion').solRechazar({ id: 'abc1', motivo: '' }), /campos/);
  assert.throws(() => m.como('aux_facturacion', 'otro').solAnular({ id: 'abc1' }), /permiso/);
  assert.throws(() => m.como('aux_facturacion').solCrear({ ...pedido, id: 'y', cantidad: 1.5 }), /entero/);
  assert.throws(() => m.como('aux_facturacion').solCrear({ ...pedido, id: 'y', fechaRequerida: '2026-12-01' }), /anterior/);
  assert.throws(() => m.como('aux_facturacion').solCrear({ ...pedido, id: 'y', codigo: '999' }), /lista/);
  assert.equal(m.como('jefe_produccion').solRechazar({ id: 'abc1', motivo: 'Sin envase' }).motivo, 'Sin envase');
  assert.equal(m.prog.filas.length, 3);
});
