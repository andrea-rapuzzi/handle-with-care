// Impostazioni condivise da tutti i telefoni: data di nascita e fase (vuota = automatica, dall'età).
// GET: { nascita, fase }.  PUT { nascita?, fase? }: salva solo i campi passati.
const { send, body, wrap } = require('../lib/http');
const { requireAuth } = require('../lib/auth');
const { impostazioni } = require('../lib/store');
const T = require('../lib/tummy');

module.exports = wrap(async (req, res) => {
  if (!requireAuth(req, res)) return;
  const s = impostazioni();
  if (req.method === 'GET') return send(res, 200, await s.get());
  if (req.method === 'PUT') {
    // un giorno di margine: il server può essere in un altro fuso rispetto a casa
    const domani = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const c = T.cleanImpostazioni(await body(req), domani);
    if (c.error) return send(res, 400, { error: c.error });
    await s.set(c.s);
    return send(res, 200, await s.get());
  }
  send(res, 405, { error: 'Metodo non permesso' });
});
