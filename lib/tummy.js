// Forma di una sessione di tummy time e controlli sui dati in ingresso.
// Sessione: { id, data: 'YYYY-MM-DD', ora: 'HH:MM', secondi, reazione, nota }. Data e ora di inizio, orologio di casa.
// Impostazioni: { nascita: 'YYYY-MM-DD' | '', fase: '' (automatica) | '1' | '2' }.
const ORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX = 7200; // due ore: oltre, è un timer dimenticato acceso
const REAZIONI = ['', 'sereno', 'protesta', 'stanco'];
const FASI = ['', '1', '2'];

function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

// Dati grezzi dal timer o dal modulo -> sessione pulita, oppure { error }.
function clean(b) {
  if (!b || typeof b !== 'object') return { error: 'Dati mancanti' };
  const data = String(b.data || ''), ora = String(b.ora || ''), reazione = String(b.reazione || '');
  if (!validDate(data)) return { error: 'Data non valida' };
  if (!ORA.test(ora)) return { error: 'Ora non valida' };
  const secondi = Number(b.secondi);
  if (!Number.isInteger(secondi) || secondi < 1 || secondi > MAX) return { error: 'La durata va da qualche secondo a 120 minuti' };
  if (!REAZIONI.includes(reazione)) return { error: 'Reazione non valida' };
  return { t: { data, ora, secondi, reazione, nota: String(b.nota || '').trim().slice(0, 300) } };
}

// Solo i campi passati vengono controllati e restituiti.
function cleanImpostazioni(b, oggi) {
  if (!b || typeof b !== 'object') return { error: 'Dati mancanti' };
  const out = {};
  if ('nascita' in b) {
    const n = String(b.nascita || '');
    if (n && (!validDate(n) || (oggi && n > oggi))) return { error: 'Data di nascita non valida' };
    out.nascita = n;
  }
  if ('fase' in b) {
    const f = String(b.fase == null ? '' : b.fase);
    if (!FASI.includes(f)) return { error: 'Fase non valida' };
    out.fase = f;
  }
  if (!Object.keys(out).length) return { error: 'Niente da salvare' };
  return { s: out };
}

const sortT = ts => ts.sort((a, b) => (a.data + a.ora).localeCompare(b.data + b.ora) || String(a.creato).localeCompare(String(b.creato)));

module.exports = { clean, cleanImpostazioni, sortT, validDate, MAX, REAZIONI, FASI };
