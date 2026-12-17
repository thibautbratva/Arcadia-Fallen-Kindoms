import { test } from 'node:test';
import assert from 'node:assert/strict';
import { embedStatut, embedResultat, embedPartie, parisOffset, dateDiscord, duree, euros } from '../src/texte.ts';
import { dateFr, requeteFk } from '../src/interactions.ts';
import { COMMANDES } from '../src/commandes.ts';

test('heure de Paris : hiver et été', () => {
  assert.equal(parisOffset('2026-12-24 21:00:00'), '+01:00');
  assert.equal(parisOffset('2026-07-14 21:00:00'), '+02:00');
  assert.equal(dateDiscord('2026-12-24 21:00:00'), `<t:${Date.parse('2026-12-24T20:00:00Z') / 1000}:F>`);
});

test('durées et montants', () => {
  assert.equal(duree(3650), '1 h 00');
  assert.equal(duree(600), '10 min');
  assert.match(euros(1000), /10,00\s€/);
});

test('saisie de date pour /fk programmer', () => {
  const ref = new Date(2026, 11, 16, 18, 0);
  assert.equal(dateFr('24/12/2026 21:00', ref), '2026-12-24 21:00');
  assert.equal(dateFr('24/12 21h', ref), '2026-12-24 21:00');
  assert.equal(dateFr('2/1 20h30', ref), '2027-01-02 20:30', 'sans année : prochaine occurrence');
  assert.equal(dateFr('2026-12-24 21:00', ref), '2026-12-24 21:00');
  assert.equal(dateFr('31/02/2027 20:00', ref), null);
  assert.equal(dateFr('demain soir', ref), null);
  assert.equal(dateFr('24/12/2026 25:00', ref), null);
});

test('sous-commandes simples → opérations du site', () => {
  const o = (s: Record<string, string>, u: Record<string, string> = {}) => ({ str: (n: string) => s[n] ?? null, user: (n: string) => (u[n] ? ({ id: u[n] } as any) : null) });
  assert.deepEqual(requeteFk('rejoindre', o({ code: ' ab12cd ' })), { op: 'rejoindre', extra: { code: 'AB12CD' } });
  assert.deepEqual(requeteFk('equipe', o({ equipe: 'bleu' }, { joueur: '700000000000000002' })), { op: 'equipe', extra: { team: 'bleu', target_discord_id: '700000000000000002' } });
  assert.deepEqual(requeteFk('lier', o({ code: 'abcde23456' })), { op: 'lier', extra: { code: 'ABCDE23456' } });
  assert.equal(requeteFk('statut', o({})), null);
});

test('définition des commandes valide pour Discord', () => {
  assert.equal(COMMANDES.length, 2);
  const fk: any = COMMANDES[0];
  const subs = fk.options.map((s: any) => s.name);
  for (const s of ['creer', 'rejoindre', 'equipe', 'lancer', 'pause', 'reprendre', 'statut', 'annuler', 'file', 'lier', 'profil', 'classement', 'programmer', 'tickets', 'code']) {
    assert.ok(subs.includes(s), `/fk ${s}`);
  }
  const admin: any = COMMANDES[1];
  assert.deepEqual(admin.options.map((s: any) => s.name), ['offrir', 'code', 'slots-gratuits', 'stop']);
  for (const c of COMMANDES as any[]) for (const s of c.options) {
    assert.match(s.name, /^[a-z0-9-]{1,32}$/);
    assert.ok(s.description.length >= 1 && s.description.length <= 100, s.name);
  }
});

test('message de statut : hors ligne puis en ligne, sans code de partie', () => {
  const hors = embedStatut({ live: null, adresse: 'play.arcadialife.shop', slots_gratuits: 2 }).toJSON();
  assert.match(hors.description!, /hors ligne/);
  const l = { adresse: 'play.arcadialife.shop', slots_gratuits: 1, live: { ram_ok: true,
    slots: [{ id: 'fk-1', state: 'RUNNING', code: 'SECRET', version: '1.8.9', paid: true, players: 6 }, { id: 'fk-2', state: 'FREE', players: 0 }],
    queue: [{ code: 'SECRET2', paid: false, version: 'latest' }] } };
  const j = JSON.stringify(embedStatut(l).toJSON());
  assert.ok(j.includes('Partie en cours') && j.includes('payante') && j.includes('Libre'));
  assert.ok(!j.includes('SECRET'), 'les codes de partie (servent à rejoindre) ne sont pas affichés publiquement');
});

test('résultat de fin de partie et vue de partie', () => {
  const r = embedResultat({ code: 'ABC234', version_label: 'FK 1.8.9', paid: false, winner_team: 'rouge', play_seconds: 3700, url: 'https://exemple.fr/p',
    mvp: { name: 'Alpha_*', kills: 7, deaths: 1, assaults: 2 }, top_kills: [{ name: 'Alpha_*', kills: 7 }], total_kills: 12, teams: { rouge: ['Alpha_*'], bleu: ['B'] } }).toJSON();
  assert.match(r.title!, /Rouge/);
  assert.ok(JSON.stringify(r).includes('Alpha\\\\_\\\\*'), 'markdown échappé dans les pseudos');
  const p = embedPartie({ code: 'ABC234', statut: 'demande', statut_label: 'En préparation', version_label: 'FK 1.8.9', paid: true, map: 'lisiere',
    options: { teams: 2, team_size: 2, day_minutes: 20, pvp_day: 2, nether_day: 3, assault_day: 4, end_day: 6, max_minutes: 120 },
    teams: ['rouge', 'bleu'], players: [{ name: 'Hote', team: 'rouge', host: true }, { name: 'Ami', team: null, host: false }], is_host: true }).toJSON();
  assert.equal(p.fields!.filter(f => f.name.includes('Rouge')).length, 1);
  assert.ok(p.fields!.some(f => f.name === 'Sans équipe'));
});
