// Montar órdenes desde el portal: archivo plano, escritura en PROGRAMACION, quitar y deshacer, con hojas simuladas.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), vm = require('vm'), path = require('path'), crypto = require('crypto');
const { mundo, CAB, HOY } = require('./mundo-montar.cjs');

const plano = (x) => JSON.parse(JSON.stringify(x)); // lo que vuelve del vm
const col = (n) => CAB.indexOf(n);
const porId = (m, id) => m.prog.filas.find((r) => r[0] === id);

// ---------- el archivo ----------
test('lee un CSV de Excel: BOM, punto y coma, CRLF, encabezados con tilde y filas vacías', () => {
  const m = mundo(), r = plano(m.ctx.monLeerArchivo_('\ufeffCódigo;Cantidad ;Fecha;Observaciones;;\r\n30010000001;12;28/12/2026;"Cliente; urgente";;\r\n;;;;;\r\n30010000002;3;;;;\r\n'));
  assert.equal(r.error, '');
  assert.deepEqual(r.filas.map((f) => [f.linea, f.producto, f.cantidad, f.fecha, f.observaciones]),
    [[2, '30010000001', '12', '28/12/2026', 'Cliente; urgente'], [4, '30010000002', '3', '', '']]);
});
test('también separado por coma o por tabulador, y la columna código gana sobre el nombre', () => {
  const m = mundo();
  assert.equal(plano(m.ctx.monLeerArchivo_('producto,cantidad\n30010000001,5')).filas[0].cantidad, '5');
  assert.equal(plano(m.ctx.monLeerArchivo_('producto\tcodigo\tcantidad\nOTRO NOMBRE\t30010000002\t5')).filas[0].producto, '30010000002');
});
test('archivo sin las columnas obligatorias, vacío o con más de 200 filas: no entra ninguna', () => {
  const m = mundo(), e = (t) => m.ctx.monLeerArchivo_(t).error;
  assert.match(e('producto;fecha\n30010000001;'), /cantidad/);
  assert.match(e('cantidad\n3'), /producto/);
  assert.match(e(''), /vacío/);
  assert.match(e('producto;cantidad\n'), /no tiene filas/);
  assert.match(e('producto;cantidad\n' + '30010000001;1\n'.repeat(201)), /200/);
});

// ---------- cada fila ----------
const revisar = (m, filas, fecha = '2026-12-28') => plano(m.como('jefe_produccion').monRevisar({ filas, fecha })).filas;
const una = (m, x) => revisar(m, [{ linea: 2, producto: '30010000001', cantidad: '5', sug: true, ...x }])[0];
const errores = (f) => f.errores.map((e) => e.campo);

test('el producto se reconoce por código (con o sin ceros) o por nombre', () => {
  const m = mundo();
  for (const p of ['30010000001', '0030010000001', '  aceite   a pres 1/4 ', 'ACEITE A PRES 1/4']) assert.equal(una(m, { producto: p }).codigo, '30010000001', p);
});
test('producto desconocido: error y el más parecido; código dañado por Excel: se explica', () => {
  const m = mundo();
  const f = una(m, { producto: 'GRASA LITIO ROJA 15/1' });
  assert.deepEqual(errores(f), ['producto']);
  assert.equal(f.parecido.nombre, 'GRASA LITIO ROJA EP NLGI 2 PRES 15/1');
  assert.match(una(m, { producto: '3,001E+10' }).errores[0].texto, /Excel/);
  assert.equal(una(m, { producto: 'XYZ' }).parecido, null);
});
test('cantidades: 1.200 es mil doscientos, 12,00 es 12; decimales, cero y vacío son error', () => {
  const m = mundo();
  assert.equal(una(m, { cantidad: '1.200' }).cantidad, 1200);
  assert.equal(una(m, { cantidad: '12,00' }).cantidad, 12);
  for (const c of ['12,5', '0', '', '-3', 'doce', '1000000']) assert.deepEqual(errores(una(m, { cantidad: c })), ['cantidad'], c);
});
test('fecha: vacía toma la de pantalla; acepta dd/mm/aaaa y aaaa-mm-dd; pasada o inexistente es error', () => {
  const m = mundo();
  assert.equal(una(m, {}).fecha, '2026-12-28');
  assert.equal(una(m, {}).sinFecha, true); // la pantalla la vuelve a tomar si cambian la fecha por defecto
  assert.equal(una(m, { fecha: '30/12/2026' }).sinFecha, false);
  assert.equal(una(m, { fecha: '30/12/2026' }).fecha, '2026-12-30');
  assert.equal(una(m, { fecha: '2026-12-24' }).fecha, HOY);
  assert.equal(una(m, { fecha: '5-1-27' }).fecha, '2027-01-05');
  for (const f of ['23/12/2026', '31/02/2027', 'mañana']) assert.deepEqual(errores(una(m, { fecha: f })), ['fecha'], f);
});
test('prioridad y herramienta: valores por defecto, sugerencia del historial y errores', () => {
  const m = mundo();
  const f = una(m, {});
  assert.deepEqual([f.prioridad, f.herramienta, f.sugerida], [1, 'PRENSA', true]); // la última usada con ACEITE A
  assert.deepEqual([una(m, { herramienta: 'filtro' }).herramienta, una(m, { herramienta: 'filtro' }).sugerida], ['FILTRO', false]);
  assert.equal(una(m, { herramienta: '', sug: false }).herramienta, ''); // la dejó sin definir
  assert.equal(una(m, { producto: '30010000002' }).herramienta, ''); // sin historial
  assert.deepEqual(errores(una(m, { herramienta: 'MARTILLO' })), ['herramienta']);
  assert.deepEqual(errores(una(m, { prioridad: '100' })), ['prioridad']);
  assert.equal(una(m, { prioridad: '3' }).prioridad, 3);
});
test('las filas de ejemplo de la plantilla no se montan tal cual', () => {
  const m = mundo();
  assert.deepEqual(errores(una(m, { observaciones: 'Ejemplo: borra esta fila' })), ['observaciones']);
  assert.match(una(m, { observaciones: 'EJEMPLO: BORRA ESTA FILA' }).errores[0].texto, /plantilla/);
  assert.deepEqual(errores(una(m, { observaciones: 'Cliente de ejemplo' })), []);
});
test('una fila que ya se cargó desde archivo queda marcada, para no repetirla al volver a subirlo corregido', () => {
  const m = mundo(), filas = [{ linea: 2, producto: '30010000001', cantidad: '5' }, { linea: 3, producto: '30010000002', cantidad: '3' }];
  m.como('jefe_produccion').monMontar({ id: 'C1', origen: 'archivo', archivo: 'plan.csv', fecha: '2026-12-28', filas: [filas[0]] });
  const r = revisar(m, filas);
  assert.deepEqual([r[0].yaCargada, r[1].yaCargada], [true, false]);
  assert.deepEqual(r[0].avisos, ['Ya se cargó el 24/12 desde plan.csv.']);
  m.como('jefe_produccion').monDeshacer({ carga: 'C1' }); // lo quitado ya no cuenta
  assert.equal(revisar(m, filas)[0].yaCargada, false);
});
test('avisos: repetida dentro del archivo y orden ya abierta ese día (las terminadas no cuentan)', () => {
  const m = mundo();
  const r = revisar(m, [{ linea: 2, producto: '30010000001', cantidad: '5' }, { linea: 3, producto: '30010000001', cantidad: '5' },
    { linea: 4, producto: '30010000002', cantidad: '7', fecha: '24/12/2026' }, { linea: 5, producto: '30008000803', cantidad: '7', fecha: '24/12/2026' }]);
  assert.match(r[0].avisos.join(), /repetida.*fila 3/);
  assert.match(r[1].avisos.join(), /repetida.*fila 2/);
  assert.match(r[2].avisos.join(), /orden abierta.*bbbb0002/); // En Proceso
  assert.deepEqual(r[3].avisos, []); // la de grasa de hoy ya está Finalizada
});

// ---------- montar ----------
const pedir = (m, filas, extra = {}) => plano(m.como('jefe_produccion').monMontar({ id: 'carga-1', origen: 'archivo', archivo: 'plan.csv', fecha: '2026-12-28', filas, ...extra }));
const DOS = [{ linea: 2, producto: '30010000001', cantidad: '12', herramienta: 'filtro', prioridad: '2', lote: '2725 22/12/2026', observaciones: '=1+1' },
  { linea: 3, producto: '30008000803', cantidad: '4' }];

test('monta después de la última orden, en A:Q, sin tocar las fórmulas y deja el registro', () => {
  const m = mundo(), antes = m.prog.filas.map((r) => r.slice()), r = pedir(m, DOS);
  assert.equal(r.ordenes.length, 2);
  assert.equal(r.galones, 30.32); // 12 × 1,0 + 4 × 4,58
  const [a, b] = r.ordenes.map((o) => porId(m, o.id));
  assert.deepEqual(a.slice(0, 17), [r.ordenes[0].id, '28/12/2026', 'ACEITE A PRES 1/4', 12, 'FILTRO', 'Programada', '', '', '', '=1+1', 2, '2725 22/12/2026', '', '', '', '', '']);
  assert.deepEqual([b[col('ID_Ref')], b[col('Cantidad_Programada')], b[col('Prioridad')]], ['GRASA LITIO ROJA EP NLGI 2 PRES 15/1', 4, 1]);
  assert.match(a[0], /^[0-9a-f]{8}$/);
  assert.notEqual(a[0], b[0]);
  assert.equal(m.prog.filas.indexOf(a), 4); // justo después de la última con orden
  assert.equal(m.prog.filas.indexOf(b), 5);
  assert.deepEqual(m.prog.filas.slice(0, 4), antes.slice(0, 4));
  assert.equal(a[col('Ref_PP')] ?? '', ''); // R y S las calcula la hoja
  assert.deepEqual(m.cargas().map((x) => [x.carga, x.estado, x.orden]), [['carga-1', 'lista', a[0]], ['carga-1', 'lista', b[0]]]);
});
test('con un error en una fila no se escribe nada', () => {
  const m = mundo(), n = m.prog.filas.length;
  assert.throws(() => pedir(m, [DOS[0], { linea: 3, producto: 'NADA', cantidad: '1' }]), /fila 3/);
  assert.throws(() => pedir(m, []), /No hay/);
  assert.equal(m.prog.filas.length, n);
  assert.equal(m.cargas().length, 0);
});
test('doble clic o reintento con la misma carga no repite órdenes', () => {
  const m = mundo(), a = pedir(m, DOS), n = m.prog.filas.length, b = pedir(m, DOS);
  assert.deepEqual(b.ordenes.map((o) => o.id), a.ordenes.map((o) => o.id));
  assert.equal(b.repetida, true);
  assert.equal(m.prog.filas.length, n);
});
test('las mismas filas no se cargan dos veces desde un archivo, salvo que se haya deshecho', () => {
  const m = mundo(); pedir(m, DOS);
  assert.match(plano(m.como('jefe_produccion').monRevisar({ filas: DOS, fecha: '2026-12-28' })).yaCargado.texto, /ya se cargaron/);
  assert.throws(() => pedir(m, DOS, { id: 'carga-2' }), /ya se cargaron/);
  assert.equal(plano(m.como('jefe_produccion').monRevisar({ filas: DOS, fecha: '2026-12-29' })).yaCargado, null); // otra fecha
  m.como('jefe_produccion').monDeshacer({ carga: 'carga-1' });
  assert.equal(pedir(m, DOS, { id: 'carga-3' }).ordenes.length, 2);
});
test('si las órdenes de una carga se borraron a mano de la hoja, el archivo se puede volver a cargar', () => {
  const m = mundo(), r = pedir(m, DOS);
  const ids = r.ordenes.map((o) => o.id);
  for (let i = m.prog.filas.length - 1; i >= 0; i--) if (ids.includes(m.prog.filas[i][0])) m.prog.filas.splice(i, 1);
  const rev = plano(m.como('jefe_produccion').monRevisar({ filas: DOS, fecha: '2026-12-28' }));
  assert.equal(rev.yaCargado, null);
  assert.deepEqual(rev.filas.map((f) => f.yaCargada), [false, false]);
  assert.equal(pedir(m, DOS, { id: 'carga-2' }).ordenes.length, 2);
});
test('una orden suelta se puede repetir a propósito', () => {
  const m = mundo(), f = [{ linea: 1, producto: '30010000001', cantidad: '5' }];
  const a = pedir(m, f, { id: 'u1', origen: 'una' }), b = pedir(m, f, { id: 'u2', origen: 'una' });
  assert.notEqual(a.ordenes[0].id, b.ordenes[0].id);
});
test('si se cortó a la mitad, al reintentar solo escribe lo que falta', () => {
  const m = mundo();
  m.alEscribirPrograma(() => { throw new Error('se cortó'); });
  assert.throws(() => pedir(m, DOS), /se cortó/);
  assert.deepEqual(m.cargas().map((x) => x.estado), ['escribiendo', 'escribiendo']);
  // Una de las dos alcanzó a quedar en la hoja.
  const [x] = m.cargas();
  m.prog.filas.splice(4, 0, [x.orden, '28/12/2026', x.producto, 12, 'FILTRO', 'Programada']);
  const r = pedir(m, DOS, { id: 'carga-otra' }); // otra pestaña: mismas filas
  assert.equal(m.prog.filas.filter((f) => f[0] === x.orden).length, 1);
  assert.equal(r.ordenes.length, 2);
  assert.ok(porId(m, r.ordenes[1].id));
  assert.deepEqual(m.cargas().map((f) => [f.carga, f.estado]), [['carga-1', 'lista'], ['carga-1', 'lista']]);
});
test('si la app de planta escribe al mismo tiempo, no se pierde ninguna fila', () => {
  const m = mundo(), planta = ['cccc0001', '24/12/2026', 'ACEITE A PRES 1/4', 1, 'FILTRO', 'Programada'];
  m.alInsertar(() => m.prog.filas.splice(4, 0, planta.slice())); // escribe justo antes de insertar
  const r = pedir(m, DOS);
  assert.ok(porId(m, 'cccc0001'));
  r.ordenes.forEach((o) => assert.ok(porId(m, o.id)));
  const m2 = mundo();
  m2.alEscribirPrograma(() => {}, () => { m2.prog.filas[4] = planta.slice(); }); // y si pisa una recién escrita, se vuelve a poner
  const r2 = pedir(m2, DOS);
  assert.ok(porId(m2, 'cccc0001'));
  r2.ordenes.forEach((o) => assert.ok(porId(m2, o.id)));
});
test('si cambiaron las columnas de PROGRAMACION no escribe', () => {
  const m = mundo(); m.prog.filas[0][11] = 'Otra';
  assert.throws(() => pedir(m, DOS), /columnas/);
  assert.equal(m.cargas().length, 0);
});

// ---------- quitar y deshacer ----------
test('deshacer borra solo las que nadie inició, guarda copia y devuelve el pedido cruzado a por programar', () => {
  const m = mundo(), r = pedir(m, [...DOS, { linea: 4, producto: '30010000002', cantidad: '9' }]);
  const [a, b, c] = r.ordenes.map((o) => o.id);
  porId(m, b)[col('Estatus')] = 'En Proceso';
  m.registro('APP_SOLICITUDES', [['id', 'numero', 'estado', 'codigo', 'producto', 'cantidad', 'fechaRequerida', 'cliente', 'nota', 'creadoPor', 'creadoEn', 'decididoPor', 'decididoEn', 'motivo', 'fechaProgramada', 'prioridad', 'herramienta', 'ordenId', 'cruce'],
    ['s1', 'SP-0001', 'Programada', '30010000001', 'ACEITE A', '12', '2026-12-28', 'C', '', 'aux', 'x', 'jefe', 'y', '', '2026-12-28', '', '', a, 'si']]);
  const d = plano(m.como('jefe_produccion').monDeshacer({ carga: 'carga-1' }));
  assert.equal(d.quitadas, 2);
  assert.deepEqual(d.quedan.map((q) => q.producto), ['GRASA LITIO ROJA EP NLGI 2 PRES 15/1']);
  assert.equal(porId(m, a), undefined);
  assert.equal(porId(m, c), undefined);
  assert.ok(porId(m, b));
  assert.ok(porId(m, 'aaaa0001') && porId(m, 'bbbb0002'), 'las órdenes que ya estaban siguen');
  const q = m.cargas().find((x) => x.orden === a);
  assert.deepEqual([q.estado, q.quitadaPor], ['quitada', 'jefe_produccion']);
  assert.match(q.copia, /ACEITE A PRES 1\/4/);
  const s = m.ctx.solLeer_()[0];
  assert.deepEqual([s.estado, s.ordenId, s.cruce], ['Pendiente', '', '']);
});
test('una orden con parada, operario, cantidad real o almacén alistado ya no se quita', () => {
  for (const tocar of [(m, id) => m.paradas.filas.push(['p', id, '8:00:00', '', 'Otro', '']), (m, id) => m.operarios.filas.push(['r', id, '126', '8:00:00', '']),
    (m, id) => { porId(m, id)[col('Cantidad_Real')] = '3'; }, (m, id) => { porId(m, id)[col('Hora_Inicio')] = '8:00:00'; }, (m, id) => m.seguimiento([id, 'Programada', 'Listo'])]) {
    const m = mundo(), id = pedir(m, [DOS[0]]).ordenes[0].id;
    tocar(m, id);
    assert.throws(() => m.como('jefe_produccion').monQuitar({ id }), /ya empezó/);
    assert.ok(porId(m, id));
  }
});
test('hora de relleno (inicio igual a fin) no cuenta como iniciada; una que no montó el portal no se quita', () => {
  const m = mundo(), id = pedir(m, [DOS[0]]).ordenes[0].id;
  Object.assign(porId(m, id), { 6: '13:22:54', 7: '13:22:54' });
  assert.equal(m.como('jefe_produccion').monQuitar({ id }).quitadas, 1);
  assert.equal(porId(m, id), undefined);
  assert.throws(() => m.como('jefe_produccion').monQuitar({ id: 'aaaa0001' }), /no la montó el portal/);
  assert.ok(porId(m, 'aaaa0001'));
});

// ---------- pantalla y permisos ----------
test('solo el jefe de producción y el admin pueden montar, quitar o mirar', () => {
  const m = mundo();
  for (const rol of ['supervisor', 'aux_facturacion', 'despachos', 'analyst', 'control', 'almacenista'])
    for (const f of ['monInicio', 'monRevisar', 'monMontar', 'monQuitar', 'monDeshacer']) assert.throws(() => m.como(rol)[f]({}), /permiso/, rol + ' ' + f);
  assert.ok(m.como('admin').monInicio());
});
test('las funciones quedan publicadas para el portal y el jefe de planta las puede llamar', () => {
  const m = mundo();
  for (const f of ['monInicio', 'monRevisar', 'monMontar', 'monQuitar', 'monDeshacer']) {
    assert.equal(m.ctx.RPC_FUNCS_[f], 1, f);
    assert.equal(m.ctx.RPC_MODULE_[f], 'produccion', f);
    assert.equal(m.ctx.SOL_FUNCS_[f], 1, f); // Código.gs deja pasar así a jefe_produccion
    assert.equal(m.ctx.SOL_AUX_FUNCS_[f], undefined, f);
  }
});
test('la pantalla recibe productos, herramienta sugerida, órdenes abiertas, las de hoy y las cargas con su estado', () => {
  const m = mundo(), r = pedir(m, DOS);
  const suelta = pedir(m, [{ linea: 1, producto: '30010000002', cantidad: '3' }], { id: 'u1', origen: 'una' }).ordenes[0].id;
  porId(m, r.ordenes[1].id)[col('Estatus')] = 'Finalizada';
  const i = plano(m.como('jefe_produccion').monInicio());
  assert.equal(i.hoy, HOY);
  assert.deepEqual(i.productos[0], ['30010000001', 'ACEITE A PRES 1/4', 'PP ACEITE A', 1]);
  assert.equal(i.ultima['ACEITE A PRES 1/4'], 'FILTRO'); // ya cuenta la recién montada
  assert.ok(i.abiertas.some((x) => x[0] === 'ACEITE B PRES 1/6' && x[1] === '2026-12-24' && x[3] === 'bbbb0002'));
  assert.deepEqual(i.hoyUna.map((o) => [o.id, o.estado, o.quitable]), [[suelta, 'por iniciar', true]]);
  assert.equal(i.cargas.length, 1);
  assert.deepEqual([i.cargas[0].archivo, i.cargas[0].por, i.cargas[0].quitables], ['plan.csv', 'jefe_produccion', 1]);
  assert.deepEqual(i.cargas[0].ordenes.map((o) => o.estado), ['por iniciar', 'finalizada']);
});
test('la pantalla de quien decide incluye Montar.html; la del auxiliar no', () => {
  const codigo = fs.readFileSync(path.join(__dirname, '..', 'portal', 'OrdenesServidor.gs'), 'utf8');
  const ctx = { RPC_FUNCS_: {}, RPC_MODULE_: {}, SOL_DECIDEN_: { jefe_produccion: 1, admin: 1 }, SOL_PIDEN_: {}, CURRENT_ROLE_: '', CURRENT_MODULES_: ['produccion'],
    HtmlService: { createHtmlOutputFromFile: (n) => ({ getContent: () => '<' + n + '>' }) } };
  vm.createContext(ctx); vm.runInContext(codigo, ctx);
  const ui = (rol) => { ctx.CURRENT_ROLE_ = rol; return ctx.ordUi(); };
  assert.equal(ui('jefe_produccion'), '<ProduccionMenu><Ordenes><Montar>');
  assert.equal(ui('aux_facturacion'), '<ProduccionMenu><Ordenes>');
  assert.equal(ui('supervisor'), '<ProduccionMenu><Ordenes>');
});
