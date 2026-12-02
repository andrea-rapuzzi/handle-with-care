// Sessioni di tummy time. GET: tutte.  POST: nuova.  PUT ?id=: modifica.  DELETE ?id=: elimina.
const crypto = require('crypto');
const { send, body, query, wrap } = require('../lib/http');
const { requireAuth } = require('../lib/auth');
const { tummy } = require('../lib/store');
const T = require('../lib/tummy');

module.exports = wrap(async (req, res) => {
  if (!requireAuth(req, res)) return;
  const q = query(req), s = tummy();

  if (req.method === 'GET') return send(res, 200, T.sortT(await s.list()));
  if (req.method === 'POST' || req.method === 'PUT') {
    const c = T.clean(await body(req));
    if (c.error) return send(res, 400, { error: c.error });
    const now = new Date().toISOString();
    if (req.method === 'POST') {
      c.t.id = crypto.randomUUID(); c.t.creato = now;
    } else {
      const old = (await s.list()).find(t => t.id === q.id);
      if (!old) return send(res, 404, { error: 'Sessione non trovata (forse è stata eliminata)' });
      c.t.id = old.id; c.t.creato = old.creato; c.t.modificato = now;
    }
    await (req.method === 'POST' ? s.add(c.t) : s.put(c.t));
    return send(res, req.method === 'POST' ? 201 : 200, c.t);
  }
  if (req.method === 'DELETE') {
    if (!q.id) return send(res, 400, { error: 'Manca l\'id' });
    return (await s.del(q.id)) ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Sessione non trovata' });
  }
  send(res, 405, { error: 'Metodo non permesso' });
});
