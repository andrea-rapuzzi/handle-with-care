// Test senza dipendenze: `npm test`. Avvia il server locale su un archivio temporaneo e prova l'intero giro.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diario-'));
process.env.DIARIO_FILE = path.join(tmp, 'eventi.json');
process.env.DIARIO_PASSWORD = 'prova-123';
delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON; delete process.env.GOOGLE_SHEET_ID; delete process.env.DIARIO_ONLINE;

const Calcs = require('../public/calcs.js');
const E = require('../lib/events');
const P = require('../lib/pesi');
const TM = require('../lib/tummy');
const crypto = require('crypto');
const { sheetsStore, pesiStore, tummyStore, impostazioniStore, trofeiStore } = require('../lib/sheets');
const { fakeGoogle } = require('./fake-google');
const { start } = require('../dev-server');
const seed = fs.readFileSync(path.join(__dirname, '..', 'data', 'log-iniziale.csv'), 'utf8');

let n = 0;
const pad2 = v => String(v).padStart(2, '0');
const ok = (name) => { n++; console.log('  ok  ' + name); };

(async () => {
  // --- calcoli: il passaggio CSV -> eventi salvati -> calcoli non cambia i numeri ---
  const a = Calcs.all(seed);
  const evs = E.fromCSV(seed);
  const b = Calcs.allFromLog(Calcs.fromEvents(evs));
  assert.strictEqual(evs.length, a.log.length);
  assert.deepStrictEqual(b.medie, a.medie);
  assert.deepStrictEqual(b.giornaliero, a.giornaliero);
  assert.deepStrictEqual(b.poppate, a.poppate);
  ok(`import CSV: ${evs.length} eventi, stessi numeri del calcolo originale`);
  assert.deepStrictEqual(E.fromCSV(E.toCSV(evs)).map(e => e.id), evs.map(e => e.id));
  ok('export e reimport CSV: giro completo senza perdite');
  const ext = Calcs.allFromLog(Calcs.fromEvents(evs), '2026-11-12');
  assert.strictEqual(ext.ultimo.data, '2026-11-12'); assert.strictEqual(ext.ultimo.poppate, 0);
  assert.strictEqual(a.medie.giorni, 5); assert.strictEqual(ext.medie.giorni, 6); // 6 giorni con dati, i giorni vuoti non entrano nelle medie
  ok('oggi senza eventi: giornata a zero, giorni vuoti fuori dalle medie');

  // --- controlli sui dati ---
  assert.ok(E.clean({ data: '2026-02-30', ora: '10:00', evento: 'Pannolino' }).error);
  assert.ok(E.clean({ data: '2026-11-15', ora: '25:00', evento: 'Pannolino' }).error);
  assert.ok(E.clean({ data: '2026-11-15', ora: '10:00', evento: 'Poppata' }).error);
  assert.ok(E.clean({ data: '2026-11-15', ora: '10:00', evento: 'Poppata', latte: 'Artificiale', ml: 9999 }).error);
  assert.strictEqual(E.clean({ data: '2026-11-15', ora: '10:00', evento: 'Poppata', latte: 'Coccola', ml: 50 }).ev.ml, 0);
  ok('validazione eventi');

  // --- obiettivi dal peso ---
  Calcs.TABELLA.forEach(([k, a, b, c, d]) => assert.deepStrictEqual(Calcs.obiettivi(k * 1000), { kg: k, ml_min: a, ml_max: b, poppata_min: c, poppata_max: d, pipi_min: 6, fuori_tabella: false }));
  const o32 = Calcs.obiettivi(3250);
  assert.deepStrictEqual([o32.ml_min, o32.ml_max, o32.poppata_min, o32.poppata_max], [490, 650, 60, 85]); // a metà tra 3 e 3,5 kg, arrotondato a 5 ml
  const o55 = Calcs.obiettivi(5500);
  assert.ok(o55.fuori_tabella && o55.ml_min === 825 && o55.ml_max === 1100);
  assert.strictEqual(Calcs.obiettivi(0), null); assert.strictEqual(Calcs.obiettivi(''), null);
  assert.ok(P.clean({ data: '2026-11-15', ora: '10:00', grammi: 3.45 }).error);
  assert.ok(P.clean({ data: '2026-11-15', ora: '10:00', grammi: 30000 }).error);
  assert.ok(P.clean({ data: '2026-11-31', ora: '10:00', grammi: 3450 }).error);
  assert.deepStrictEqual(P.clean({ data: '2026-11-15', ora: '10:00', grammi: '3450', nota: ' nudo ' }).p, { data: '2026-11-15', ora: '10:00', grammi: 3450, nota: 'nudo' });
  ok('obiettivi: identici alla tabella sulle righe, interpolati in mezzo; validazione del peso');
  // --- latte cumulato nella giornata ---
  const lg = [{ data: '2026-11-20', ora: '10:00', evento: 'Poppata', latte: 'Artificiale', ml: 90 }, { data: '2026-11-20', ora: '13:32', evento: 'Poppata', latte: 'Artificiale', ml: 60 },
    { data: '2026-11-20', ora: '14:00', evento: 'Poppata', latte: 'Coccola', ml: 0 }, { data: '2026-11-21', ora: '08:00', evento: 'Poppata', latte: 'Artificiale', ml: 120 },
    { data: '2026-11-22', ora: '09:00', evento: 'Poppata', latte: 'Materno', ml: 0 }, { data: '2026-11-23', ora: '07:00', evento: 'Poppata', latte: 'Artificiale', ml: 70 }];
  const lgA = Calcs.allFromLog(Calcs.fromEvents(lg), '2026-11-23'), L = lgA.latte;
  assert.strictEqual(L.oggi.length, 1440 / L.passo + 1);
  const cu = Calcs.cumulato(lgA.log, '2026-11-20');
  assert.strictEqual(cu[600 / 5], 90); assert.strictEqual(cu[595 / 5], 0); assert.strictEqual(cu[810 / 5], 90); assert.strictEqual(cu[815 / 5], 150); assert.strictEqual(cu[288], 150);
  assert.strictEqual(L.oggi[288], 70); assert.strictEqual(L.ieri[288], 0); // ieri solo seno: nessun ml
  assert.strictEqual(L.giorni_media, 2); assert.strictEqual(L.media[288], lgA.medie.ml); assert.strictEqual(L.media[288], 135);
  ok('latte cumulato: oggi, ieri e media, che finisce sulla media del giorno');

  // --- tendenza del peso ---
  assert.strictEqual(Calcs.trendPeso([{ data: '2026-11-01', ora: '08:00', grammi: 3000 }]), null);
  assert.strictEqual(Calcs.trendPeso([{ data: '2026-11-01', ora: '08:00', grammi: 3000 }, { data: '2026-11-01', ora: '20:00', grammi: 3050 }]), null); // meno di un giorno
  const tp = Calcs.trendPeso([{ data: '2026-10-01', ora: '08:00', grammi: 2000 }, { data: '2026-11-01', ora: '08:00', grammi: 3000 }, { data: '2026-11-03', ora: '08:00', grammi: 3060 }, { data: '2026-11-05', ora: '08:00', grammi: 3120 }]);
  assert.strictEqual(tp.n, 3); assert.ok(Math.abs(tp.g_giorno - 30) < 1e-9); assert.strictEqual(tp.da.data, '2026-11-01'); // la pesata di ottobre è fuori dai 14 giorni
  ok('peso: tendenza in grammi al giorno sulle pesate degli ultimi 14 giorni');

  // --- trofei ---
  assert.strictEqual(Calcs.TROFEI.length, 58); assert.strictEqual(new Set(Calcs.TROFEI.map(t => t.id)).size, 58);
  Calcs.TROFEI.forEach(t => assert.ok(t.nome && t.desc && t.n > 0 && Calcs.CATEGORIE.some(c => c.id === t.cat), t.id));
  const tro = (log, pesi) => Object.fromEntries(Calcs.trofei(Calcs.fromEvents(log), pesi).map(t => [t.id, t]));
  assert.ok(Object.values(tro([], [])).every(t => !t.ok && t.v === 0));
  const pp = (data, ora, latte, ml) => ({ data, ora, evento: 'Poppata', latte, ml: ml || 0 });
  const pn = (data, ora, pipi, cacca) => ({ data, ora, evento: 'Pannolino', pipi, cacca });
  const t1 = tro([pp('2026-11-01', '22:00', 'Materno'), pp('2026-11-01', '22:40', 'Artificiale', 120), pp('2026-11-02', '04:30', 'Artificiale', 900),
    pn('2026-11-02', '05:00', 1, 1), pn('2026-11-02', '06:00', 0, 0), pp('2026-11-02', '06:00', 'Coccola')],
  [{ data: '2026-11-01', ora: '09:00', grammi: 3200 }, { data: '2026-11-04', ora: '09:00', grammi: 3700 }]);
  assert.ok(t1.pop1.ok && t1.misto.ok && t1.bot100.ok && t1.l1.ok && t1.notte1.ok && t1.dopp.ok && t1.vuoto.ok && t1.gain500.ok);
  assert.strictEqual(t1.pop50.v, 2); // 22:00 e 22:40 sono una poppata sola; la coccola non conta
  assert.strictEqual(t1.l1.data, '2026-11-02'); assert.strictEqual(t1.gain500.data, '2026-11-04');
  assert.ok(t1.gap5.ok); assert.strictEqual(t1.gap6.v, 350); // dalle 22:40 alle 04:30
  assert.ok(!t1.kg4.ok && t1.kg4.v === 3700);
  const sette = Array.from({ length: 7 }, (_, d) => Array.from({ length: 6 }, (_, h) => pn(`2026-11-${pad2(d + 1)}`, `0${h}:00`, 1, 0))).flat();
  assert.ok(tro(sette, []).idrat.ok && tro(sette, []).g7.ok);
  assert.ok(!tro(sette.filter(e => !(e.data === '2026-11-04' && e.ora === '00:00')), []).idrat.ok); // un giorno con 5 pipì interrompe la serie
  assert.strictEqual(tro([pp('2026-11-01', '20:00', 'Materno'), pp('2026-11-02', '20:00', 'Materno')], []).gap5.v, 0); // oltre 12 ore non è una nottata
  const tm = (data, ora, secondi, reazione) => ({ data, ora, secondi, reazione: reazione || '' });
  const t2 = Object.fromEntries(Calcs.trofei([], [], [tm('2026-11-01', '10:00', 200), tm('2026-11-01', '15:00', 410, 'sereno'), tm('2026-11-02', '09:00', 60)]).map(t => [t.id, t]));
  assert.ok(t2.tt1.ok && t2.ttFila5.ok && t2.ttDay10.ok && !t2.ttDay30.ok);
  assert.strictEqual(t2.tt1.data, '2026-11-01'); assert.strictEqual(t2.ttDay10.v, 10); assert.strictEqual(t2.ttDay30.v, 10); // 610 s = 10 minuti interi
  assert.strictEqual(t2.ttSet.v, 2); assert.strictEqual(t2.ttZen.v, 1); assert.strictEqual(t2.ttOre10.v, 11);
  assert.strictEqual(t2.g7.v, 2); // i giorni con solo tummy time contano come giorni di diario
  const sett = Array.from({ length: 7 }, (_, d) => tm(`2026-11-${pad2(d + 1)}`, '10:00', 60));
  assert.ok(tro([], []).ttSet.v === 0 && Calcs.trofei([], [], sett).find(t => t.id === 'ttSet').ok);
  assert.ok(!Calcs.trofei([], [], sett.filter((_, i) => i !== 3)).find(t => t.id === 'ttSet').ok);
  ok('trofei: 58 definiti, contatori e date di sblocco, anche del tummy time');

  // --- età, fase e tummy time ---
  assert.strictEqual(Calcs.mesi('2026-10-15', '2026-11-14'), 0); assert.strictEqual(Calcs.mesi('2026-10-15', '2026-11-15'), 1);
  assert.strictEqual(Calcs.mesi('2026-01-31', '2026-02-27'), 0); assert.strictEqual(Calcs.mesi('2026-01-31', '2026-02-28'), 1); // mese corto
  assert.strictEqual(Calcs.mesi('2026-12-05', '2026-12-02'), null); assert.strictEqual(Calcs.mesi('', '2026-12-02'), null);
  assert.strictEqual(Calcs.compie('2026-01-31', 1), '2026-02-28'); assert.strictEqual(Calcs.compie('2026-11-30', 3), '2027-02-28');
  assert.strictEqual(Calcs.fase({ nascita: '2026-11-10' }, '2026-12-02'), 1); assert.strictEqual(Calcs.fase({ nascita: '2026-11-02' }, '2026-12-02'), 2);
  assert.strictEqual(Calcs.fase({ nascita: '2026-08-01', fase: '1' }, '2026-12-02'), 1); assert.strictEqual(Calcs.fase({ nascita: '', fase: '2' }, '2026-12-02'), 2);
  assert.strictEqual(Calcs.fase(null, '2026-12-02'), 1);
  assert.deepStrictEqual([0, 1, 2, 3, 4, 5, 6, 9].map(Calcs.targetTummy), [10, 10, 20, 30, 40, 50, 60, 60]); assert.strictEqual(Calcs.targetTummy(null), null);
  const tg = Calcs.tummyGiorni([tm('2026-11-28', '10:00', 600), tm('2026-11-30', '10:00', 300), tm('2026-11-30', '18:00', 300), tm('2026-12-02', '09:00', 90)], '2026-12-02', 7);
  assert.strictEqual(tg.giorni.length, 7); assert.strictEqual(tg.giorni[0].data, '2026-11-26'); assert.strictEqual(tg.oggi, 1.5);
  assert.strictEqual(tg.giorni_media, 4); assert.strictEqual(tg.media, 5); // dal 28/11 al 1/12: 10 + 0 + 10 + 0, oggi escluso
  assert.strictEqual(Calcs.tummyGiorni([], '2026-12-02').media, null);
  assert.ok(TM.clean({ data: '2026-12-02', ora: '10:00', secondi: 0 }).error); assert.ok(TM.clean({ data: '2026-12-02', ora: '10:00', secondi: 7201 }).error);
  assert.ok(TM.clean({ data: '2026-12-02', ora: '10:00', secondi: 60, reazione: 'felice' }).error);
  assert.deepStrictEqual(TM.clean({ data: '2026-12-02', ora: '10:00', secondi: '95', reazione: 'stanco', nota: ' testa a destra ' }).t, { data: '2026-12-02', ora: '10:00', secondi: 95, reazione: 'stanco', nota: 'testa a destra' });
  assert.ok(TM.cleanImpostazioni({ nascita: '2027-01-01' }, '2026-12-03').error); assert.ok(TM.cleanImpostazioni({ fase: '3' }).error); assert.ok(TM.cleanImpostazioni({}).error);
  assert.deepStrictEqual(TM.cleanImpostazioni({ nascita: '', fase: 2 }).s, { nascita: '', fase: '2' });
  ok('età in mesi compiuti, fase automatica o scelta, target e media del tummy time, validazione');

  // --- totali e record ---
  const rl = Calcs.fromEvents([pp('2026-11-01', '22:00', 'Materno'), pp('2026-11-01', '22:40', 'Artificiale', 120), pp('2026-11-02', '04:30', 'Artificiale', 90),
    pp('2026-11-02', '10:00', 'Artificiale', 150), pp('2026-11-02', '13:00', 'Coccola', 500), pn('2026-11-01', '23:00', 1, 0), pn('2026-11-02', '05:00', 1, 1), pn('2026-11-02', '08:00', 1, 0),
    pn('2026-11-04', '08:00', 0, 0)]);
  const tt = Calcs.totali(rl);
  assert.deepStrictEqual(tt, { poppate: 3, ml: 360, pannolini: 4, dal: '2026-11-01' });
  const rr = Calcs.record(rl, [{ data: '2026-11-01', ora: '09:00', grammi: 3200 }, { data: '2026-11-03', ora: '09:00', grammi: 3300 }]);
  assert.deepStrictEqual(rr.poppate, { v: 2, data: '2026-11-02' }); // a parità vale il primo, ma l'1/11 ha una poppata sola (le due unite)
  assert.deepStrictEqual(rr.biberon, { v: 150, data: '2026-11-02', ora: '10:00' }); // la coccola non conta
  assert.deepStrictEqual(rr.notte, { v: 350, data: '2026-11-01', da: '22:40', a: '04:30' });
  assert.strictEqual(rr.pipi.v, 2); assert.strictEqual(rr.pipi.data, '2026-11-02'); assert.strictEqual(rr.cacca.v, 1);
  assert.deepStrictEqual(rr.peso, { v: 3300, data: '2026-11-03' });
  assert.deepStrictEqual(rr.serie, { v: 4, data: '2026-11-04', dal: '2026-11-01' }); // la pesata del 3 tiene viva la serie
  assert.ok(Object.values(Calcs.record([], [])).every(v => v === null));
  ok('totali e record: poppate unite, litri dai biberon, il giorno migliore di ogni categoria');

  // --- API ---
  const srv = await start(0); const base = 'http://localhost:' + srv.address().port;
  let cookie = '';
  const req = async (p, method, body, ip) => {
    const r = await fetch(base + p, { method: method || 'GET', headers: Object.assign({ cookie }, body ? { 'Content-Type': 'application/json' } : {}, ip ? { 'x-forwarded-for': ip } : {}), body: body ? JSON.stringify(body) : undefined });
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; }
    return { s: r.status, j, h: r.headers };
  };
  assert.strictEqual((await req('/api/events')).s, 401);
  assert.strictEqual((await req('/api/import', 'POST', { csv: seed })).s, 401);
  assert.strictEqual((await req('/api/events', 'POST', { data: '2026-11-15', ora: '10:00', evento: 'Pannolino' })).s, 401);
  assert.strictEqual((await req('/api/pesi')).s, 401);
  assert.strictEqual((await req('/api/tummy')).s, 401); assert.strictEqual((await req('/api/impostazioni')).s, 401);
  assert.strictEqual((await req('/api/pesi', 'POST', { data: '2026-11-15', ora: '10:00', grammi: 3450 })).s, 401);
  assert.strictEqual((await req('/data/log-iniziale.csv')).s, 404);
  assert.strictEqual((await req('/../lib/auth.js')).s, 404);
  ok('senza login: niente dati, niente scritture, file privati non serviti');

  assert.strictEqual((await req('/api/session', 'POST', { password: 'sbagliata' })).s, 401);
  cookie = 'diario_s=9999999999.firmafalsa';
  assert.strictEqual((await req('/api/events')).s, 401);
  cookie = '';
  const li = await req('/api/session', 'POST', { password: ' prova-123 ' });
  assert.strictEqual(li.s, 200);
  const sc = li.h.get('set-cookie'); assert.ok(/HttpOnly/.test(sc) && /SameSite=Lax/.test(sc));
  cookie = sc.split(';')[0];
  assert.strictEqual((await req('/api/session')).j.ok, true);
  ok('login: password sbagliata e cookie falso respinti, password giusta accettata');

  const p1 = await req('/api/events', 'POST', { data: '2026-11-15', ora: '03:10', evento: 'Pannolino', pipi: 1, cacca: 2, nota: ' anche addosso ' });
  assert.strictEqual(p1.s, 201); assert.strictEqual(p1.j.cacca, 2); assert.strictEqual(p1.j.nota, 'anche addosso');
  const p2 = await req('/api/events', 'POST', { data: '2026-11-15', ora: '03:20', evento: 'Poppata', latte: 'Artificiale', ml: 60, fine: '03:45' });
  assert.strictEqual(p2.s, 201);
  assert.strictEqual((await req('/api/events', 'POST', { data: '2026-11-15', ora: '03:20', evento: 'Boh' })).s, 400);
  const up = await req('/api/events?id=' + p2.j.id, 'PUT', { data: '2026-11-15', ora: '03:25', evento: 'Poppata', latte: 'Artificiale', ml: 90 });
  assert.strictEqual(up.s, 200); assert.strictEqual(up.j.ml, 90); assert.strictEqual(up.j.creato, p2.j.creato);
  assert.strictEqual((await req('/api/events?id=non-esiste', 'PUT', { data: '2026-11-15', ora: '03:25', evento: 'Vomito' })).s, 404);
  let all = (await req('/api/events')).j; assert.strictEqual(all.length, 2); assert.strictEqual(all[1].ora, '03:25');
  assert.strictEqual((await req('/api/events?id=' + p1.j.id, 'DELETE')).s, 200);
  assert.strictEqual((await req('/api/events?id=' + p1.j.id, 'DELETE')).s, 404);
  ok('crea, modifica, elimina');

  const w1 = await req('/api/pesi', 'POST', { data: '2026-11-14', ora: '18:00', grammi: 3450 });
  assert.strictEqual(w1.s, 201); assert.strictEqual(w1.j.grammi, 3450);
  const wv = await req('/api/pesi', 'POST', { data: '2026-11-10', ora: '09:00', grammi: 3300 });
  assert.strictEqual((await req('/api/pesi', 'POST', { data: '2026-11-14', ora: '18:00', grammi: 3.45 })).s, 400);
  let pw = (await req('/api/pesi')).j; assert.deepStrictEqual(pw.map(x => x.grammi), [3300, 3450]);
  const wu = await req('/api/pesi?id=' + w1.j.id, 'PUT', { data: '2026-11-14', ora: '18:00', grammi: 3480 });
  assert.strictEqual(wu.s, 200); assert.strictEqual(wu.j.creato, w1.j.creato);
  assert.strictEqual((await req('/api/pesi?id=' + wv.j.id, 'DELETE')).s, 200);
  pw = (await req('/api/pesi')).j; assert.deepStrictEqual(pw.map(x => x.grammi), [3480]);
  assert.strictEqual((await req('/api/events')).j.length, 1); // le pesate non finiscono tra gli eventi
  ok('pesate: crea, modifica, elimina, separate dagli eventi');

  assert.strictEqual((await req('/api/trofei')).s, 200); assert.deepStrictEqual((await req('/api/trofei')).j, []);
  const tr1 = await req('/api/trofei', 'POST', { trofei: [{ id: 'pop1', data: '2026-11-02' }, { id: 'pop1', data: '2026-11-03' }, { id: 'camb1', data: '2026-11-02' }] });
  assert.strictEqual(tr1.s, 200); assert.strictEqual(tr1.j.aggiunti, 2);
  const tr2 = await req('/api/trofei', 'POST', { trofei: [{ id: 'pop1', data: '2026-11-09' }] });
  assert.strictEqual(tr2.j.aggiunti, 0); assert.strictEqual(tr2.j.trofei.find(t => t.id === 'pop1').data, '2026-11-02'); // il primo resta
  assert.strictEqual((await req('/api/trofei', 'POST', { trofei: [{ id: 'inventato', data: '2026-11-02' }] })).s, 400);
  assert.strictEqual((await req('/api/trofei', 'POST', { trofei: [{ id: 'l1', data: '2026-02-30' }] })).s, 400);
  assert.strictEqual((await req('/api/trofei', 'POST', {})).s, 400);
  ok('trofei: registrati una volta sola, id e date controllati');

  assert.strictEqual((await req('/api/tummy')).s, 200); assert.deepStrictEqual((await req('/api/tummy')).j, []);
  const s1 = await req('/api/tummy', 'POST', { data: '2026-12-02', ora: '10:00', secondi: 250 });
  assert.strictEqual(s1.s, 201); assert.strictEqual(s1.j.reazione, '');
  assert.strictEqual((await req('/api/tummy', 'POST', { data: '2026-12-02', ora: '10:00', secondi: 9000 })).s, 400);
  const s2 = await req('/api/tummy?id=' + s1.j.id, 'PUT', { data: '2026-12-02', ora: '10:00', secondi: 240, reazione: 'protesta', nota: 'testa a destra' });
  assert.strictEqual(s2.s, 200); assert.strictEqual(s2.j.creato, s1.j.creato);
  assert.deepStrictEqual((await req('/api/tummy')).j.map(t => [t.secondi, t.reazione]), [[240, 'protesta']]);
  assert.strictEqual((await req('/api/tummy?id=nessuno', 'PUT', { data: '2026-12-02', ora: '10:00', secondi: 60 })).s, 404);
  assert.strictEqual((await req('/api/tummy?id=' + s1.j.id, 'DELETE')).s, 200); assert.deepStrictEqual((await req('/api/tummy')).j, []);
  assert.deepStrictEqual((await req('/api/impostazioni')).j, { nascita: '', fase: '' });
  assert.deepStrictEqual((await req('/api/impostazioni', 'PUT', { nascita: '2026-10-20' })).j, { nascita: '2026-10-20', fase: '' });
  assert.deepStrictEqual((await req('/api/impostazioni', 'PUT', { fase: '1' })).j, { nascita: '2026-10-20', fase: '1' });
  assert.strictEqual((await req('/api/impostazioni', 'PUT', { nascita: '2099-01-01' })).s, 400);
  ok('tummy time e impostazioni: salvati, corretti, eliminati; date e durate controllate');

  const i1 = await req('/api/import', 'POST', { csv: seed });
  assert.strictEqual(i1.s, 200); assert.strictEqual(i1.j.totale, evs.length + 1);
  const i2 = await req('/api/import', 'POST', { csv: seed });
  assert.strictEqual(i2.j.totale, evs.length + 1); assert.strictEqual(i2.j.nuovi, 0);
  const i3 = await req('/api/import', 'POST', { csv: seed, modo: 'sostituisci' });
  assert.strictEqual(i3.j.totale, evs.length);
  assert.strictEqual((await req('/api/import', 'POST', { csv: 'ciao' })).s, 400);
  const csv = await req('/api/events?format=csv');
  assert.ok(/text\/csv/.test(csv.h.get('content-type'))); assert.strictEqual(E.fromCSV(csv.j).length, evs.length);
  ok('import: aggiunge senza doppioni, sostituisce su richiesta; export CSV');

  assert.strictEqual((await req('/api/session', 'DELETE')).s, 200);
  let last; for (let i = 0; i < 10; i++) last = await req('/api/session', 'POST', { password: 'no' + i }, '203.0.113.9');
  assert.strictEqual(last.s, 429);
  assert.strictEqual((await req('/api/session', 'POST', { password: 'prova-123' }, '203.0.113.9')).s, 429);
  assert.strictEqual((await req('/api/session', 'POST', { password: 'prova-123' }, '203.0.113.10')).s, 200);
  ok('dopo 10 password sbagliate quell\'indirizzo resta bloccato, gli altri no');
  srv.close();

  // --- archivio su Google Sheet, contro un finto Google ---
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const email = 'diario@progetto.iam.gserviceaccount.com';
  // Foglio come quello vero: date e ore come numeri, colonna I vuota, formule da J in poi.
  const ser = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000 + 25569;
  const frac = o => (+o.slice(0, 2) * 60 + +o.slice(3, 5)) / 1440;
  const foglio = [['Data', 'Ora', 'Evento', 'Pipì', 'Cacca', 'Latte', 'ml', 'Note', '', 'Data e ora']].concat(
    Calcs.parseCSV(seed).slice(1).filter(r => r[0]).map(r => [ser(r[0]), frac(r[1]), r[2], r[3] === '' ? '' : +r[3], r[4] === '' ? '' : +r[4], r[5], r[6] === '' ? '' : +r[6], r[7]]));
  const G = await fakeGoogle({ publicKey, email, seed: foglio, rowCount: 110 });
  const mk = (over) => sheetsStore(Object.assign({ creds: { client_email: email, private_key: privateKey }, sheetId: 'FOGLIO', apiBase: G.url, tokenUrl: G.url + '/token' }, over));
  const Sh = mk();

  let l1 = await Sh.list();
  assert.strictEqual(l1.length, evs.length);
  assert.deepStrictEqual(Calcs.allFromLog(Calcs.fromEvents(l1)).giornaliero, a.giornaliero);
  assert.strictEqual(G.state.grid[0][8], 'ID'); assert.ok(G.state.grid.slice(1, 105).every(r => r[8]));
  const writes = () => G.state.calls.filter(x => !x.startsWith('GET')).length, w0 = writes();
  const l2 = await Sh.list();
  assert.deepStrictEqual(l2.map(e => e.id), l1.map(e => e.id)); assert.strictEqual(writes(), w0);
  ok('foglio: legge date e ore numeriche, stessi numeri del CSV, assegna gli ID una volta sola');

  const nuovo = E.clean({ data: '2026-11-15', ora: '03:20', evento: 'Poppata', latte: 'Artificiale', ml: 60, fine: '03:45', nota: '=1+1 poi 1/2' }).ev; nuovo.id = 'n1';
  await Sh.add(nuovo);
  const r106 = G.state.grid[105];
  assert.strictEqual(r106[0], ser('2026-11-15')); assert.strictEqual(r106[1], frac('03:20')); assert.strictEqual(r106[2], 'Poppata'); assert.strictEqual(r106[6], 60);
  assert.strictEqual(r106[7], 'fino alle 03:45, =1+1 poi 1/2'); assert.strictEqual(r106[8], 'n1'); assert.strictEqual(r106[9], 'f');
  const back = (await Sh.list()).find(e => e.id === 'n1');
  assert.deepStrictEqual(back, nuovo);
  ok('foglio: una nuova riga torna identica, la nota resta testo, le formule non vengono toccate');

  await Sh.put(Object.assign({}, nuovo, { ml: 90, ora: '03:25' }));
  assert.strictEqual(G.state.grid[105][6], 90); assert.strictEqual((await Sh.list()).length, evs.length + 1);
  const terza = l1[2];
  assert.strictEqual(await Sh.del(terza.id), true); assert.strictEqual(await Sh.del(terza.id), false);
  const l3 = await Sh.list();
  assert.strictEqual(l3.length, evs.length); assert.ok(!l3.some(e => e.id === terza.id)); assert.strictEqual(l3[2].id, l1[3].id);
  ok('foglio: modifica ed elimina la riga giusta');

  // righe aggiunte a mano nel foglio: senza ID, con ID copiato da un'altra riga, e una riga vuota in mezzo
  const g = G.state.grid, n0 = g.length;
  G.state.rowCount = 200;
  const manuale = (i, vals) => { while (g.length < i) g.push(['', '', '', '', '', '', '', '', '', 'f', 'f', 'f']); vals.forEach((v, c) => { g[i - 1][c] = v; }); };
  manuale(n0 + 2, [ser('2026-11-15'), frac('04:00'), 'Pannolino', 1, 0, '', '', 'a mano']);
  manuale(n0 + 3, ['15/11/2026', '4:30:00', 'Pannolino', '0', '1', '', '', 'testo', l3[0].id]);
  const l4 = await Sh.list();
  assert.strictEqual(l4.length, evs.length + 2);
  const m1 = l4.find(e => e.nota === 'a mano'), m2 = l4.find(e => e.nota === 'testo');
  assert.ok(m1.id && m2.id && m2.id !== l3[0].id && m2.ora === '04:30' && m2.data === '2026-11-15' && m2.cacca === 1);
  assert.strictEqual(g[n0 + 1][8], m1.id);
  ok('foglio: le righe scritte a mano vengono lette e ricevono un ID, anche se copiate');

  const G2rows = G.state.rowCount = g.length; // griglia piena: l'import deve allargarla
  await Sh.putMany(E.fromCSV('Data,Ora,Evento,Pipi,Cacca,Latte,ml,Note\n2026-11-16,01:00,Vomito,,,,,\n2026-11-16,02:00,Pianto,,,,,gas\n'));
  assert.strictEqual(G.state.rowCount, G2rows + 2); assert.strictEqual((await Sh.list()).length, evs.length + 4);
  await Sh.clear();
  assert.strictEqual((await Sh.list()).length, 0); assert.strictEqual(g[0][0], 'Data'); assert.strictEqual(g[0][9], 'Data e ora'); assert.ok(g.slice(1).every(r => r[9] === 'f'));
  await Sh.add(nuovo); assert.strictEqual(g[1][8], 'n1');
  ok('foglio: import oltre la fine della griglia, svuotamento che conserva intestazione e formule');

  // scheda Peso: creata se manca, Log intatto
  const logPrima = JSON.stringify(G.state.grid);
  const Pe = pesiStore({ creds: { client_email: email, private_key: privateKey }, sheetId: 'FOGLIO', apiBase: G.url, tokenUrl: G.url + '/token' });
  assert.deepStrictEqual(await Pe.list(), []);
  const T = G.state.extra.Peso; assert.ok(T); assert.deepStrictEqual(T.grid[0].slice(0, 5), ['Data', 'Ora', 'Peso (g)', 'Note', 'ID']);
  const pz = Object.assign(P.clean({ data: '2026-11-14', ora: '18:00', grammi: 3450, nota: '=dopo il bagno' }).p, { id: 'p1' });
  await Pe.add(pz);
  assert.deepStrictEqual(T.grid[1].slice(0, 5), [ser('2026-11-14'), frac('18:00'), 3450, '=dopo il bagno', 'p1']);
  assert.deepStrictEqual((await Pe.list())[0], pz);
  T.grid.push(['14/11/2026', '7:05', '3,52', '', '', '', '', '', '', '', '', '']); // scritta a mano, in kg con la virgola
  let pl = await Pe.list();
  assert.strictEqual(pl.length, 2); assert.strictEqual(pl[1].grammi, 3520); assert.strictEqual(pl[1].ora, '07:05'); assert.ok(T.grid[2][4]);
  await Pe.put(Object.assign({}, pz, { grammi: 3460 })); assert.strictEqual(T.grid[1][2], 3460);
  assert.strictEqual(await Pe.del('p1'), true); pl = await Pe.list(); assert.strictEqual(pl.length, 1); assert.strictEqual(pl[0].grammi, 3520);
  assert.strictEqual(JSON.stringify(G.state.grid), logPrima);
  const Pe2 = pesiStore({ creds: { client_email: email, private_key: privateKey }, sheetId: 'FOGLIO', apiBase: G.url, tokenUrl: G.url + '/token' });
  assert.strictEqual((await Pe2.list()).length, 1); // seconda istanza: la scheda c'è già, non la ricrea
  ok('foglio: scheda Peso creata al primo uso, pesate scritte e rilette, anche a mano in kg; scheda Log intatta');

  const Tr = trofeiStore({ creds: { client_email: email, private_key: privateKey }, sheetId: 'FOGLIO', apiBase: G.url, tokenUrl: G.url + '/token' });
  assert.deepStrictEqual(await Tr.list(), []);
  const TT = G.state.extra.Trofei; assert.deepStrictEqual(TT.grid[0].slice(0, 5), ['ID', 'Trofeo', 'Descrizione', 'Sbloccato il', 'Registrato il']);
  await Tr.addMany([{ id: 'pop1', nome: 'Primo sorso', desc: 'x', data: '2026-11-02', registrato: '2026-11-15 10:00' }, { id: 'l1', nome: '=Il primo litro', desc: 'y', data: '2026-11-07', registrato: '2026-11-15 10:00' }]);
  assert.deepStrictEqual(TT.grid[1].slice(0, 5), ['pop1', 'Primo sorso', 'x', ser('2026-11-02'), '2026-11-15 10:00']);
  assert.strictEqual(TT.grid[2][1], '=Il primo litro'); // testo, non formula
  assert.deepStrictEqual(await Tr.list(), [{ id: 'pop1', data: '2026-11-02' }, { id: 'l1', data: '2026-11-07' }]);
  assert.strictEqual(JSON.stringify(G.state.grid), logPrima);
  ok('foglio: scheda Trofei creata al primo uso, righe aggiunte in un colpo e rilette');

  const opt = { creds: { client_email: email, private_key: privateKey }, sheetId: 'FOGLIO', apiBase: G.url, tokenUrl: G.url + '/token' };
  const Tu = tummyStore(opt);
  assert.deepStrictEqual(await Tu.list(), []);
  const TU = G.state.extra.Tummy; assert.deepStrictEqual(TU.grid[0].slice(0, 6), ['Data', 'Ora', 'Durata (min)', 'Reazione', 'Note', 'ID']);
  const ses = Object.assign(TM.clean({ data: '2026-12-02', ora: '10:05', secondi: 125, reazione: 'sereno', nota: '=testa a destra' }).t, { id: 's1' });
  await Tu.add(ses);
  assert.deepStrictEqual(TU.grid[1].slice(0, 6), [ser('2026-12-02'), frac('10:05'), 2.08, 'sereno', '=testa a destra', 's1']);
  assert.deepStrictEqual((await Tu.list())[0], ses); // 2,08 minuti tornano 125 secondi
  TU.grid.push(['2/12/2026', '18:30', '7,5', 'Stanco', '', '', '', '', '', '', '', '']); // scritta a mano
  let tl = await Tu.list(); assert.strictEqual(tl.length, 2); assert.deepStrictEqual([tl[1].secondi, tl[1].reazione, tl[1].ora], [450, 'stanco', '18:30']); assert.ok(TU.grid[2][5]);
  await Tu.put(Object.assign({}, ses, { secondi: 180 })); assert.strictEqual(TU.grid[1][2], 3);
  assert.strictEqual(await Tu.del('s1'), true); assert.strictEqual((await Tu.list()).length, 1);
  const Im = impostazioniStore(opt);
  assert.deepStrictEqual(await Im.get(), { nascita: '', fase: '' });
  await Im.set({ nascita: '2026-10-20' }); await Im.set({ fase: '2' }); await Im.set({ nascita: '2026-10-21' });
  const IM = G.state.extra.Impostazioni; assert.strictEqual(IM.grid.filter(r => r[0] === 'nascita').length, 1); assert.strictEqual(IM.grid[1][1], ser('2026-10-21'));
  assert.deepStrictEqual(await Im.get(), { nascita: '2026-10-21', fase: '2' });
  await Im.set({ fase: '' }); assert.deepStrictEqual(await Im.get(), { nascita: '2026-10-21', fase: '' });
  assert.strictEqual(JSON.stringify(G.state.grid), logPrima);
  ok('foglio: schede Tummy e Impostazioni create al primo uso, durate in minuti rilette in secondi, scheda Log intatta');

  G.state.writable = false; g[1][8] = '';
  await assert.rejects(Sh.list(), e => e.code === 'NO_STORE' && /Editor/.test(e.message));
  await assert.rejects(mk({ sheetId: 'ALTRO' }).list(), e => e.code === 'NO_STORE' && /GOOGLE_SHEET_ID/.test(e.message));
  await assert.rejects(mk({ tab: 'Manca' }).list(), e => e.code === 'NO_STORE' && /scheda/.test(e.message));
  const altra = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey;
  await assert.rejects(mk({ creds: { client_email: email, private_key: altra } }).list(), e => e.code === 'NO_STORE' && /service account/.test(e.message));
  ok('foglio: errori di configurazione spiegati in chiaro');
  G.srv.close();

  // --- adattatore Netlify: stessi handler, chiamati con l'evento della funzione ---
  const { handler } = require('../netlify/functions/diario');
  const SEC = require('../lib/headers');
  const ev = (p, method, body, extra) => handler(Object.assign({ path: p, httpMethod: method || 'GET', headers: { Cookie: nfCookie }, rawQuery: '', body: body ? JSON.stringify(body) : null, isBase64Encoded: false }, extra));
  let nfCookie = '';
  assert.strictEqual((await ev('/api/events')).statusCode, 401);
  assert.strictEqual((await ev('/.netlify/functions/diario')).statusCode, 404);
  assert.strictEqual((await ev('/api/constructor')).statusCode, 404);
  const nl = await ev('/api/session', 'POST', { password: 'prova-123' });
  assert.strictEqual(nl.statusCode, 200); assert.ok(/; Secure/.test(nl.headers['Set-Cookie']));
  nfCookie = nl.headers['Set-Cookie'].split(';')[0];
  const nb = { data: '2026-11-17', ora: '08:15', evento: 'Pannolino', pipi: 1 };
  const np = await ev('/api/events', 'POST', null, { body: Buffer.from(JSON.stringify(nb)).toString('base64'), isBase64Encoded: true });
  assert.strictEqual(np.statusCode, 201);
  const nid = JSON.parse(np.body).id;
  assert.ok(JSON.parse((await ev('/api/events')).body).some(e => e.id === nid));
  const nc = await ev('/api/events', 'GET', null, { rawQuery: 'format=csv' });
  assert.ok(/text\/csv/.test(nc.headers['Content-Type']) && nc.body.includes('2026-11-17'));
  assert.strictEqual((await ev('/api/events', 'DELETE', null, { rawQuery: undefined, queryStringParameters: { id: nid } })).statusCode, 200);
  const npz = await ev('/api/pesi', 'POST', { data: '2026-11-17', ora: '08:20', grammi: 3500 });
  assert.strictEqual(npz.statusCode, 201); assert.ok(JSON.parse((await ev('/api/pesi')).body).some(x => x.grammi === 3500));
  assert.strictEqual((await ev('/api/trofei')).statusCode, 200);
  assert.strictEqual((await ev('/api/tummy', 'POST', { data: '2026-11-17', ora: '09:00', secondi: 120 })).statusCode, 201);
  assert.strictEqual((await ev('/api/impostazioni')).statusCode, 200);
  Object.entries(SEC).forEach(([k, v]) => assert.strictEqual(np.headers[k], v));
  const toml = fs.readFileSync(path.join(__dirname, '..', 'netlify.toml'), 'utf8');
  Object.entries(SEC).forEach(([k, v]) => assert.ok(toml.includes(`${k} = "${v}"`), 'netlify.toml: manca ' + k));
  delete process.env.DIARIO_ONLINE;
  ok('Netlify: adattatore (login, query, corpo base64, percorsi sconosciuti) e header allineati a netlify.toml');

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${n} gruppi di test passati.`);
})().catch(e => { console.error('\nFALLITO:', e); process.exit(1); });
