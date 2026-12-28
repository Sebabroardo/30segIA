// Prueba el programador con Google, YouTube e Instagram simulados. No publica nada.
// Uso: node programador/pruebas/probar.js
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const { createHash } = require('crypto');
const codigo = fs.readFileSync(path.join(__dirname, '../Codigo.gs'), 'utf8');
const MIN = 60000, HORA = 60 * MIN, BASE = Date.parse('2027-01-04T22:00:00Z');

function mundo(filas) {
  const m = { ahora: BASE - 48 * HORA, celdas: [[], ...filas], p: {}, subidas: [], cajas: 0, publicados: 0,
    privacidad: 'public', estadoCaja: 'FINISHED', agenda: [], mp4: Buffer.from('0000ftypmp42') };
  class Fecha extends Date { constructor(...a) { a.length ? super(...a) : super(m.ahora); } static now() { return m.ahora; } }
  const rango = (f, c, nf = 1, nc = 1) => ({
    getValues: () => Array.from({ length: nf }, (_, i) => Array.from({ length: nc }, (_, j) => (m.celdas[f - 1 + i] || [])[c - 1 + j] ?? '')),
    getValue() { return this.getValues()[0][0]; },
    setValue(v) { this.setValues([[v]]); },
    setValues(vs) { vs.forEach((r, i) => r.forEach((v, j) => { (m.celdas[f - 1 + i] ??= [])[c - 1 + j] = v; })); },
    insertCheckboxes() {},
  });
  const hoja = { getLastRow: () => m.celdas.length, getRange: rango };
  const resp = (codigo, cuerpo) => ({ getResponseCode: () => codigo, getContentText: () => cuerpo.toString(),
    getBlob: () => ({ getBytes: () => [...cuerpo], setContentType() { return this; } }) });
  const ctx = { console: { warn() {} }, Date: Fecha,
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => hoja }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => m.p[k] ?? null, setProperty: (k, v) => { m.p[k] = v; },
      setProperties: o => Object.assign(m.p, o), deleteProperty: k => { delete m.p[k]; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: { getUuid: () => 'uuid' + Math.random(), newBlob: s => ({ getBytes: () => [...Buffer.from(s)] }),
      DigestAlgorithm: {}, Charset: {}, computeDigest: (_, s) => createHash('md5').update(s).digest(), base64Encode: b => b.toString('base64') },
    YouTube: { Videos: {
      insert: r => { m.subidas.push(r); if (m.fallaYt) throw new Error(m.fallaYt); return { id: 'YT' + m.subidas.length }; },
      list: () => ({ items: [{ status: { privacyStatus: m.privacidad } }] }) } },
    UrlFetchApp: { fetch(url, o) {
      if (url.includes('agenda.json')) return resp(200, JSON.stringify(m.agenda));
      if (!url.startsWith('https://graph.instagram.com')) return resp(m.codigoVideo || 200, m.mp4);
      if (m.fallaRed) throw new Error('Address unavailable: ' + url);
      const j = x => resp(200, JSON.stringify(x));
      if (url.includes('refresh_access_token')) return j({ access_token: 'NUEVA' });
      if (url.endsWith('/media')) { m.ultima = o.payload; return j({ id: 'C' + ++m.cajas }); }
      if (url.endsWith('/media_publish')) {
        if (m.fallaPublicar === 'antes') return j({ error: { message: 'error' } });
        m.publicados++; m.estadoCaja = 'PUBLISHED';
        if (m.fallaPublicar === 'despues') throw new Error('corte');
        return j({ id: 'M1' });
      }
      if (url.includes('/M1')) return j({ permalink: 'https://instagram.com/reel/x' });
      return j({ status_code: m.estadoCaja });
    } } };
  vm.createContext(ctx); vm.runInContext(codigo, ctx);
  m.en = (t) => { m.ahora = t; m.error = null; try { ctx.revisar(); } catch (e) { m.error = e.message; } };
  m.ctx = ctx; m.p.IG_CLAVE = 'SECRETA'; m.p.IG_USUARIO = '1';
  // las fechas de la planilla tienen que ser de la misma clase que ve el script
  m.celdas.slice(1).forEach(f => { if (typeof f[1] === 'number') f[1] = vm.runInContext('new Date(' + f[1] + ')', Object.assign(ctx)); });
  return m;
}
const fila = (o = {}) => [o.estado ?? 'Programado', o.fecha ?? BASE, 'https://x/v.mp4', o.titulo ?? 'Título #shorts', 'Texto', o.yt ?? true, o.ig ?? true, '', '', o.id ?? 'a'];
const T = {
  'recorrido normal: sale una sola vez en cada red'() {
    const m = mundo([fila()]);
    m.en(BASE - 30 * HORA); assert.equal(m.subidas.length, 0);
    for (let t = BASE - 25 * HORA; t < BASE + 3 * HORA; t += 5 * MIN) { m.en(t); if (t < BASE) assert.equal(m.publicados, 0); }
    assert.equal(m.subidas.length, 1); assert.equal(m.publicados, 1); assert.equal(m.cajas, 1);
    const s = m.subidas[0].status;
    assert.equal(s.publishAt, new Date(BASE).toISOString()); assert.equal(s.privacyStatus, 'private');
    assert.equal(s.containsSyntheticMedia, true); assert.equal(m.ultima.is_ai_generated, 'true');
    assert.match(m.celdas[1][7], /^Publicado/); assert.match(m.celdas[1][8], /^Publicado: https/);
  },
  'sin OK o pausado no publica'() {
    const m = mundo([fila({ estado: 'Falta tu OK' }), fila({ estado: 'Pausado', id: 'b' })]);
    m.en(BASE - HORA); m.en(BASE); assert.equal(m.subidas.length + m.cajas, 0);
  },
  'respeta las casillas'() {
    const m = mundo([fila({ ig: false })]); m.en(BASE - HORA); m.en(BASE + MIN); assert.equal(m.subidas.length, 1); assert.equal(m.cajas, 0);
  },
  'si pasó la hora, no publica'() {
    const m = mundo([fila()]); m.en(BASE + 3 * HORA); assert.equal(m.subidas.length + m.cajas, 0); assert.match(m.celdas[1][7], /Venció/); assert(m.error);
  },
  'error de YouTube: avisa y no repite la subida'() {
    const m = mundo([fila({ ig: false })]); m.fallaYt = 'uploadLimitExceeded'; m.en(BASE - HORA); assert.match(m.error, /uploadLimit/);
    m.en(BASE - HORA + 5 * MIN); assert.equal(m.subidas.length, 1); assert.equal(m.error, null);
  },
  'corte a mitad de la subida: no repite'() {
    const m = mundo([fila({ ig: false })]); m.p['yt:a'] = '{"paso":"subiendo"}'; m.en(BASE - HORA); assert.equal(m.subidas.length, 0); assert.match(m.celdas[1][7], /REVISAR/);
  },
  'YouTube lo deja en privado: avisa'() {
    const m = mundo([fila({ ig: false })]); m.privacidad = 'private'; m.en(BASE - HORA); m.en(BASE + 15 * MIN); assert.equal(m.error, null);
    m.en(BASE + 65 * MIN); assert.match(m.celdas[1][7], /privado/); assert(m.error);
  },
  'Instagram publicó pero se cortó la respuesta: no repite'() {
    const m = mundo([fila({ yt: false })]); m.en(BASE - 15 * MIN); m.fallaPublicar = 'despues'; m.en(BASE); m.en(BASE + 5 * MIN); m.en(BASE + 10 * MIN);
    assert.equal(m.publicados, 1); assert.equal(m.celdas[1][8], 'Publicado');
  },
  'Instagram no publicó: reintenta hasta 3 veces y avisa'() {
    const m = mundo([fila({ yt: false })]); m.en(BASE - 15 * MIN); m.fallaPublicar = 'antes';
    for (let i = 0; i < 6; i++) m.en(BASE + i * 5 * MIN); assert.match(m.celdas[1][8], /REVISAR/); assert.equal(m.publicados, 0);
  },
  'link caído o que no es video: reintenta sin subir'() {
    const m = mundo([fila({ ig: false })]); m.codigoVideo = 404; m.en(BASE - HORA); m.codigoVideo = 200;
    const bueno = m.mp4; m.mp4 = Buffer.from('<html>error</html>'); m.en(BASE - HORA + 5 * MIN); assert.equal(m.subidas.length, 0);
    m.mp4 = bueno; m.en(BASE - HORA + 10 * MIN); assert.equal(m.subidas.length, 1);
  },
  'la clave nunca aparece en la planilla'() {
    const m = mundo([fila({ yt: false })]); m.fallaRed = true; m.en(BASE - 5 * MIN); assert(m.celdas[1][8]); assert(!JSON.stringify(m.celdas).includes('SECRETA'));
  },
  'cambio de texto antes de salir: usa el nuevo'() {
    const m = mundo([fila({ yt: false })]); m.en(BASE - 15 * MIN); m.celdas[1][4] = 'Otro'; m.en(BASE - 10 * MIN); assert.equal(m.ultima.caption, 'Otro');
  },
  'fila copiada: publica una sola'() {
    const m = mundo([fila(), fila()]); m.en(BASE - HORA); assert.equal(m.subidas.length, 1);
  },
  'fecha mal escrita: lo dice'() {
    const m = mundo([fila({ fecha: 'mañana' })]); m.en(BASE); assert.match(m.celdas[1][7], /Corregir: la fecha/); assert.equal(m.subidas.length, 0);
  },
  'videos nuevos: entran una vez, esperando el OK'() {
    const m = mundo([]); m.agenda = [{ id: 'n1', fecha: '2027-01-04T19:00:00-03:00', video: 'https://x/v.mp4', titulo: 't', texto: 'x' }];
    m.en(BASE - HORA); m.celdas.pop(); m.en(BASE); assert.equal(m.celdas.length, 1);
    m.agenda[0].id = 'n2'; m.en(BASE); assert.equal(m.celdas[1][0], 'Falta tu OK'); assert.equal(m.subidas.length, 0);
  },
  'renueva la clave de Instagram'() {
    const m = mundo([]); m.p.IG_RENOVADA = String(m.ahora - 8 * 24 * HORA); m.ctx.mantenimiento(); assert.equal(m.p.IG_CLAVE, 'NUEVA');
  },
};
let mal = 0;
for (const [n, f] of Object.entries(T)) { try { f(); console.log('ok   ' + n); } catch (e) { mal++; console.log('MAL  ' + n + '\n' + e.stack); } }
process.exit(mal ? 1 : 0);
