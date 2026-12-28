/**
 * Programador de 30 Segundos de IA.
 * Vive dentro de una planilla de Google: cada fila es un video. Publica solo
 * lo que está en "Programado". Las claves se guardan en las propiedades del
 * script, nunca en la planilla ni en el repositorio.
 */
const HOJA = 'Calendario';
const ZONA = 'America/Argentina/Buenos_Aires';
const AGENDA_URL = 'https://raw.githubusercontent.com/Sebabroardo/30segIA/main/programador/agenda.json';
const IG = 'https://graph.instagram.com';

const MIN = 60 * 1000;
const HORA = 60 * MIN;
const ANTICIPO_YT = 24 * HORA;    // YouTube recibe el video antes y lo publica a la hora exacta
const ANTICIPO_IG = 20 * MIN;     // Instagram necesita unos minutos para procesarlo
const TOLERANCIA = 2 * HORA;      // más tarde que esto, no se publica
const TIEMPO_MAXIMO = 4 * MIN;    // Google corta cada corrida a los 6 minutos
const TAMANO_MAXIMO = 50 * 1024 * 1024;

const COL = { estado: 1, fecha: 2, video: 3, titulo: 4, texto: 5, yt: 6, ig: 7, resYt: 8, resIg: 9, id: 10 };
const TITULOS = ['Estado', 'Fecha y hora', 'Video (link)', 'Título para YouTube', 'Texto', 'YouTube', 'Instagram',
  'Cómo va YouTube', 'Cómo va Instagram', 'Código (no tocar)'];
const FALTA_OK = 'Falta tu OK';
const PROGRAMADO = 'Programado';
const PAUSADO = 'Pausado';

// ---------- Menú ----------

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Programador')
    .addItem('1. Preparar la planilla', 'preparar')
    .addItem('2. Probar YouTube', 'probarYouTube')
    .addItem('3. Conectar Instagram', 'conectarInstagram')
    .addSeparator()
    .addItem('Traer videos nuevos', 'traerVideosNuevos')
    .addItem('Reintentar la fila elegida', 'reintentarFila')
    .addToUi();
}

function preparar() {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  libro.setSpreadsheetTimeZone(ZONA);
  let hoja = libro.getSheetByName(HOJA);
  if (!hoja) {
    hoja = libro.insertSheet(HOJA, 0);
    hoja.getRange(1, 1, 1, TITULOS.length).setValues([TITULOS]).setFontWeight('bold');
    hoja.setFrozenRows(1);
    const filas = hoja.getMaxRows() - 1;
    hoja.getRange(2, COL.estado, filas).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList([FALTA_OK, PROGRAMADO, PAUSADO], true).build());
    hoja.getRange(2, COL.fecha, filas).setNumberFormat('dd/mm/yyyy hh:mm');
    [110, 130, 200, 240, 320, 75, 80, 230, 230, 130].forEach((ancho, i) => hoja.setColumnWidth(i + 1, ancho));
  }
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('revisar').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('mantenimiento').timeBased().everyDays(1).atHour(9).create();
  aviso_('Listo. La planilla quedó preparada y se revisa sola cada 5 minutos.');
}

function probarYouTube() {
  const canal = (YouTube.Channels.list('snippet', { mine: true }).items || [])[0];
  aviso_(canal
    ? 'YouTube conectado. Los videos se van a subir al canal: ' + canal.snippet.title
    : 'Esta cuenta de Google no tiene un canal de YouTube. Hay que instalar esto desde la cuenta del canal.');
}

function conectarInstagram() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('Conectar Instagram', 'Pegá la clave que generaste en Meta:', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const clave = r.getResponseText().trim();
  let yo;
  try {
    yo = pedirIg_('get', '/me', { fields: 'user_id,username' }, clave);
  } catch (e) {
    aviso_('Instagram no aceptó la clave. ' + e.message);
    return;
  }
  props_().setProperties({ IG_CLAVE: clave, IG_USUARIO: String(yo.user_id), IG_RENOVADA: String(Date.now()) });
  aviso_('Instagram conectado: @' + yo.username);
}

function reintentarFila() {
  const hoja = SpreadsheetApp.getActiveSheet();
  const fila = hoja.getActiveRange().getRow();
  if (hoja.getName() !== HOJA || fila < 2) return aviso_('Primero hacé clic en la fila del video.');
  const id = String(hoja.getRange(fila, COL.id).getValue());
  const ui = SpreadsheetApp.getUi();
  const r = ui.alert('Reintentar', 'Antes fijate que el video no esté ya en YouTube o Instagram, porque podría salir ' +
    'repetido. Solo se reintenta lo que dice REVISAR o Venció. ¿Seguimos?', ui.ButtonSet.YES_NO);
  if (r !== ui.Button.YES) return;
  const candado = LockService.getScriptLock();
  if (!candado.tryLock(30000)) return aviso_('Justo se está publicando algo. Probá de nuevo en unos minutos.');
  try {
    [['yt', COL.resYt], ['ig', COL.resIg]].forEach(([red, col]) => {
      if (leer_(red, id).paso !== 'revisar') return;
      props_().deleteProperty(red + ':' + id);
      hoja.getRange(fila, col).setValue('');
    });
  } finally {
    candado.releaseLock();
  }
}

// ---------- Tareas automáticas ----------

/** Corre cada 5 minutos. */
function revisar() {
  const candado = LockService.getScriptLock();
  if (!candado.tryLock(1000)) return;
  const problemas = [];
  try {
    const inicio = Date.now();
    if (new Date().getMinutes() < 5) {
      try { importar_(); } catch (e) { console.warn('No se pudo leer la agenda: ' + e.message); }
    }
    const hoja = hoja_();
    const vistos = {};
    for (const v of filas_(hoja)) {
      if (Date.now() - inicio > TIEMPO_MAXIMO) break;
      const repetido = vistos[v.id];
      vistos[v.id] = true;
      if (v.estado !== PROGRAMADO) continue;
      if (repetido) {
        hoja.getRange(v.fila, COL.resYt).setValue('Fila copiada: borrá el código de la última columna');
        continue;
      }
      if (v.yt) atender_(hoja, v, 'yt', COL.resYt, pasoYouTube_, problemas);
      if (v.ig) atender_(hoja, v, 'ig', COL.resIg, pasoInstagram_, problemas);
    }
  } finally {
    candado.releaseLock();
  }
  // Un error al final hace que Google mande un mail avisando.
  if (problemas.length) throw new Error('Hay videos para revisar: ' + problemas.join(' | '));
}

/** Corre una vez por día: la clave de Instagram vence a los 60 días y se renueva sola. */
function mantenimiento() {
  const p = props_();
  const clave = p.getProperty('IG_CLAVE');
  if (!clave || Date.now() - Number(p.getProperty('IG_RENOVADA')) < 7 * 24 * HORA) return;
  const r = pedirIg_('get', '/refresh_access_token', { grant_type: 'ig_refresh_token' }, clave);
  p.setProperties({ IG_CLAVE: r.access_token, IG_RENOVADA: String(Date.now()) });
}

function traerVideosNuevos() {
  const n = importar_();
  aviso_(n ? 'Se agregaron ' + n + ' videos. Cuando te gusten, cambiá su estado a "' + PROGRAMADO + '".'
    : 'No hay videos nuevos.');
}

// ---------- Planilla ----------

/** Agrega los videos nuevos del repositorio, siempre a la espera del OK. */
function importar_() {
  const r = UrlFetchApp.fetch(AGENDA_URL, { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('código ' + r.getResponseCode());
  const hoja = hoja_();
  const p = props_();
  const importados = JSON.parse(p.getProperty('IMPORTADOS') || '[]');
  const nuevos = JSON.parse(r.getContentText()).filter(v => !importados.includes(v.id));
  nuevos.forEach(v => {
    const fila = hoja.getLastRow() + 1;
    hoja.getRange(fila, 1, 1, TITULOS.length).setValues([[FALTA_OK, new Date(v.fecha), v.video, v.titulo, v.texto,
      v.youtube !== false, v.instagram !== false, '', '', v.id]]);
    hoja.getRange(fila, COL.yt, 1, 2).insertCheckboxes();
    importados.push(v.id);
    p.setProperty('IMPORTADOS', JSON.stringify(importados.slice(-300)));
  });
  return nuevos.length;
}

function filas_(hoja) {
  const cantidad = hoja.getLastRow() - 1;
  if (cantidad < 1) return [];
  return hoja.getRange(2, 1, cantidad, TITULOS.length).getValues().map((c, i) => {
    const v = {
      fila: i + 2, estado: c[COL.estado - 1], fecha: c[COL.fecha - 1], video: String(c[COL.video - 1]).trim(),
      titulo: String(c[COL.titulo - 1]).trim(), texto: String(c[COL.texto - 1]).trim(),
      yt: c[COL.yt - 1] === true, ig: c[COL.ig - 1] === true, id: String(c[COL.id - 1]),
    };
    if (!v.id && v.video) {
      v.id = Utilities.getUuid();
      hoja.getRange(v.fila, COL.id).setValue(v.id);
    }
    return v;
  }).filter(v => v.id);
}

/** Avanza un video en una red y anota cómo quedó. */
function atender_(hoja, v, red, columna, paso, problemas) {
  const e = leer_(red, v.id);
  if (e.paso === 'listo' || e.paso === 'revisar') return;
  let texto;
  try {
    const falla = validar_(v, red);
    texto = falla ? 'Corregir: ' + falla : paso(v, e);
  } catch (err) {
    // Antes de mandar nada a la red se puede volver a probar sin riesgo.
    texto = 'Reintentando: ' + limpiar_(err.message);
  }
  if (!texto) return;
  hoja.getRange(v.fila, columna).setValue(texto);
  if (leer_(red, v.id).paso === 'revisar') problemas.push((v.titulo || v.id) + ': ' + texto);
}

function validar_(v, red) {
  if (!(v.fecha instanceof Date) || isNaN(v.fecha)) return 'la fecha no se entiende. Ejemplo: 04/01/2027 19:00';
  if (!/^https:\/\//.test(v.video)) return 'falta el link del video';
  if (red === 'yt') {
    if (!v.titulo) return 'falta el título';
    if (v.titulo.length > 100) return 'el título tiene más de 100 letras';
    if (/[<>]/.test(v.titulo + v.texto)) return 'YouTube no acepta los signos < y >';
    if (Utilities.newBlob(v.texto).getBytes().length > 5000) return 'el texto es demasiado largo';
  } else {
    if (v.texto.length > 2200) return 'el texto tiene más de 2200 letras';
    if (!props_().getProperty('IG_CLAVE')) return 'falta conectar Instagram en el menú Programador';
  }
  return '';
}

// ---------- YouTube ----------

function pasoYouTube_(v, e) {
  const ahora = Date.now();
  const hora = v.fecha.getTime();

  // Quedó cortado a mitad de una subida: no se sabe si llegó, así que no se repite.
  if (e.paso === 'subiendo') return aRevisar_('yt', v.id, e, 'se cortó la subida. Mirá en YouTube Studio si el video está');

  if (e.paso === 'subido') {
    if (ahora < e.hora + 10 * MIN) return '';
    const video = (YouTube.Videos.list('status', { id: e.video }).items || [])[0];
    if (!video) return aRevisar_('yt', v.id, e, 'el video ya no está en YouTube');
    if (video.status.privacyStatus === 'public') {
      guardar_('yt', v.id, { paso: 'listo', video: e.video });
      return 'Publicado: https://youtube.com/shorts/' + e.video;
    }
    if (ahora < e.hora + HORA) return '';
    return aRevisar_('yt', v.id, e, 'YouTube lo dejó en privado. https://studio.youtube.com/video/' + e.video);
  }

  if (ahora > hora + TOLERANCIA) return vencido_('yt', v.id);
  if (ahora < hora - ANTICIPO_YT) return 'En espera';

  const archivo = bajar_(v.video);
  const status = { privacyStatus: 'public', selfDeclaredMadeForKids: false, containsSyntheticMedia: true };
  const programado = hora > Date.now() + 5 * MIN;
  if (programado) {
    status.privacyStatus = 'private';
    status.publishAt = v.fecha.toISOString();
  }
  guardar_('yt', v.id, { paso: 'subiendo' });
  let subido;
  try {
    subido = YouTube.Videos.insert({
      snippet: { title: v.titulo, description: v.texto, categoryId: '26', defaultLanguage: 'es', defaultAudioLanguage: 'es' },
      status: status,
    }, 'snippet,status', archivo);
  } catch (err) {
    return aRevisar_('yt', v.id, {}, limpiar_(err.message));
  }
  guardar_('yt', v.id, { paso: 'subido', video: subido.id, hora: programado ? hora : Date.now() });
  return programado
    ? 'Ya está en YouTube y sale a su hora. Para cambiarlo: https://studio.youtube.com/video/' + subido.id
    : 'Subido: https://youtube.com/shorts/' + subido.id;
}

function bajar_(url) {
  const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('no se pudo abrir el video (código ' + r.getResponseCode() + ')');
  const archivo = r.getBlob();
  const bytes = archivo.getBytes();
  if (bytes.length >= TAMANO_MAXIMO) throw new Error('el video pesa más de 50 MB');
  // Un MP4 lleva "ftyp" en los bytes 4 a 7. Evita subir una página de error.
  if (String.fromCharCode.apply(null, bytes.slice(4, 8)) !== 'ftyp') throw new Error('el link no es un video MP4');
  return archivo.setContentType('video/mp4');
}

// ---------- Instagram ----------

function pasoInstagram_(v, e) {
  const ahora = Date.now();
  const hora = v.fecha.getTime();
  const usuario = props_().getProperty('IG_USUARIO');
  const huella = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, v.video + '\n' + v.texto,
    Utilities.Charset.UTF_8));

  // Si se cortó mientras publicaba, Instagram dice si llegó a salir.
  if (e.paso === 'publicando') {
    const estado = pedirIg_('get', '/' + e.caja, { fields: 'status_code' }).status_code;
    if (estado === 'PUBLISHED') return publicadoIg_(v, null);
    if (estado !== 'FINISHED' || e.intentos >= 3) {
      return aRevisar_('ig', v.id, e, 'no se pudo publicar. ' + (e.error || 'Mirá en Instagram si salió'));
    }
  }

  if (ahora > hora + TOLERANCIA) return vencido_('ig', v.id);
  if (ahora < hora - ANTICIPO_IG) return 'En espera';

  if (!e.caja || e.huella !== huella) {
    const caja = pedirIg_('post', '/' + usuario + '/media', {
      media_type: 'REELS', video_url: v.video, caption: v.texto, share_to_feed: 'true', is_ai_generated: 'true',
    });
    guardar_('ig', v.id, { paso: 'preparando', caja: caja.id, huella: huella, intentos: 0 });
    return 'Preparando el video';
  }

  if (ahora < hora) return '';
  const estado = pedirIg_('get', '/' + e.caja, { fields: 'status_code,status' });
  if (estado.status_code === 'IN_PROGRESS') return 'Instagram lo está procesando';
  if (estado.status_code === 'EXPIRED') {
    guardar_('ig', v.id, {});
    return 'Preparando de nuevo';
  }
  if (estado.status_code !== 'FINISHED') {
    return aRevisar_('ig', v.id, e, 'Instagram rechazó el video. ' + (estado.status || estado.status_code));
  }

  const intento = Object.assign({}, e, { paso: 'publicando', intentos: (e.intentos || 0) + 1, error: '' });
  guardar_('ig', v.id, intento);
  let publicado;
  try {
    publicado = pedirIg_('post', '/' + usuario + '/media_publish', { creation_id: e.caja });
  } catch (err) {
    intento.error = limpiar_(err.message);
    guardar_('ig', v.id, intento);
    return 'Confirmando con Instagram';
  }
  return publicadoIg_(v, publicado.id);
}

function publicadoIg_(v, media) {
  guardar_('ig', v.id, { paso: 'listo', media: media });
  try {
    if (media) return 'Publicado: ' + pedirIg_('get', '/' + media, { fields: 'permalink' }).permalink;
  } catch (e) {
    console.warn(limpiar_(e.message));
  }
  return 'Publicado';
}

function pedirIg_(metodo, ruta, datos, clave) {
  const todo = Object.assign({}, datos, { access_token: clave || props_().getProperty('IG_CLAVE') });
  const opciones = { method: metodo, muteHttpExceptions: true };
  let url = IG + ruta;
  if (metodo === 'get') {
    url += '?' + Object.keys(todo).map(k => k + '=' + encodeURIComponent(todo[k])).join('&');
  } else {
    opciones.payload = todo;
  }
  let cuerpo;
  try {
    cuerpo = JSON.parse(UrlFetchApp.fetch(url, opciones).getContentText());
  } catch (e) {
    throw new Error('Instagram no respondió bien');  // el error original puede traer la clave en la dirección
  }
  if (cuerpo.error) throw new Error(limpiar_(cuerpo.error.error_user_msg || cuerpo.error.message));
  return cuerpo;
}

// ---------- Ayudas ----------

function props_() { return PropertiesService.getScriptProperties(); }

function hoja_() {
  const hoja = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(HOJA);
  if (!hoja) throw new Error('Falta preparar la planilla: menú Programador, opción 1.');
  return hoja;
}

function leer_(red, id) { return JSON.parse(props_().getProperty(red + ':' + id) || '{}'); }

function guardar_(red, id, e) { props_().setProperty(red + ':' + id, JSON.stringify(e)); }

function aRevisar_(red, id, e, motivo) {
  guardar_(red, id, Object.assign({}, e, { paso: 'revisar' }));
  return 'REVISAR: ' + motivo;
}

function vencido_(red, id) {
  guardar_(red, id, { paso: 'revisar' });
  return 'Venció: pasó la hora y no se publicó. Cambiá la fecha y usá "Reintentar la fila elegida"';
}

function limpiar_(mensaje) {
  const clave = props_().getProperty('IG_CLAVE');
  const texto = clave ? String(mensaje).split(clave).join('[clave]') : String(mensaje);
  return texto.replace(/access_token=[^&\s]+/g, 'access_token=[clave]').slice(0, 300);
}

function aviso_(texto) { SpreadsheetApp.getUi().alert(texto); }
