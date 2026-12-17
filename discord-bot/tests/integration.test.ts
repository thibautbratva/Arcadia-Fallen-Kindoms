// Intégration : le code du bot contre le VRAI site en local (serveur PHP de test 127.0.0.1:8099,
// base MariaDB de test). Discord est simulé. Ignoré si le site de test n'est pas lancé.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { Site, ErreurSite } from '../src/site.ts';
import { Releveur, type ActionsDiscord, type Contenu } from '../src/notifications.ts';
import { requeteFk } from '../src/interactions.ts';
import * as A from '../src/assistant.ts';

const URL_TEST = 'http://127.0.0.1:8099/minecraft';
const PHP = 'C:/MinecraftFK/tools/php/php.exe';
const OUTIL = 'C:/MinecraftFK/tests/site/outil_bot.php';
const outil = (...args: string[]) => JSON.parse(execFileSync(PHP, [OUTIL, ...args], { encoding: 'utf8' }));

let disponible = false;
try { disponible = (await fetch(URL_TEST + '/api/public.php?action=statut', { signal: AbortSignal.timeout(3000) })).ok; } catch { /* hors ligne */ }

class FauxDiscord implements ActionsDiscord {
  mps: { id: string; c: Contenu }[] = [];
  vocaux: Record<string, Record<string, string[]>> = {};
  deplaces: string[] = [];
  supprimes: string[] = [];
  resultats: Contenu[] = [];
  mpEnPanne = false;
  async mp(id: string, c: Contenu) { if (this.mpEnPanne) throw new Error('Discord indisponible'); this.mps.push({ id, c }); return true; }
  async creerVocaux(code: string, e: Record<string, string[]>) { this.vocaux[code] = e; }
  async deplacerJoueurs(code: string) { this.deplaces.push(code); return 1; }
  async supprimerVocaux(code: string) { this.supprimes.push(code); }
  async publierResultat(c: Contenu) { this.resultats.push(c); }
}

const ctx = { site: null as unknown as Site, ids: [] as string[], code: '' };
const j = (i: number) => ({ id: ctx.ids[i], nom: ['Hote', 'Ami1', 'Ami2'][i] });

before(() => {
  if (!disponible) return;
  const p = outil('preparer');
  ctx.site = new Site(URL_TEST, p.jeton);
  ctx.ids = p.joueurs;
});

test('jeton machine refusé : erreur 401 claire', { skip: !disponible && 'site de test non lancé' }, async () => {
  const pirate = new Site(URL_TEST, 'bot_' + 'x'.repeat(48));
  await assert.rejects(pirate.appel({ op: 'live' }), (e: unknown) => e instanceof ErreurSite && e.status === 401);
});

test('parcours complet : /fk creer, rejoindre, lancer, notifications, résultat', { skip: !disponible && 'site de test non lancé' }, async () => {
  const site = ctx.site;
  // Assistant de création, avec les vraies réponses du site
  const infos = await site.joueur('creation_infos', j(0));
  assert.equal(infos.compte.linked, true);
  assert.equal(infos.partie, null);
  const e = A.nouvelEtat({ ticketsDispo: infos.compte.tickets_dispo, slotsGratuits: infos.slots_gratuits, limites: infos.limites, urlAchat: infos.achat_url });
  A.appliquer(e, 'v:1.8.9');
  assert.equal(A.appliquer(e, 't:1'), 'vue', 'payante impossible sans ticket');
  assert.equal(A.appliquer(e, 't:0'), 'charger_maps');
  e.maps = (await site.joueur('maps', j(0), { version: e.version, paid: e.paid })).maps;
  A.normaliser(e);
  assert.ok(e.maps.every(m => m.gratuite), 'gratuite : seulement les maps gratuites');
  A.appliquer(e, 'suivant');
  assert.equal(A.appliquer(e, 'creer'), 'creer');
  const cree = await site.joueur('creer', j(0), { options: A.optionsCreation(e) });
  ctx.code = cree.partie.code;
  assert.match(ctx.code, /^[2-9A-HJ-NP-Z]{6}$/);

  // Les amis rejoignent (même traduction que la commande /fk rejoindre)
  for (const i of [1, 2]) {
    const r = requeteFk('rejoindre', { str: () => ctx.code.toLowerCase(), user: () => null })!;
    const rep = await site.joueur(r.op, j(i), r.extra);
    assert.match(rep.message, /rejoint/);
  }
  await assert.rejects(site.joueur('lancer', j(1)), /Seul l'hôte/);
  const lance = await site.joueur('lancer', j(0));
  assert.equal(lance.partie.statut, 'file');

  // Le serveur est prêt : MP à chacun + vocaux
  outil('etat', ctx.code, 'READY');
  const d = new FauxDiscord();
  const rel = new Releveur(site, d);
  let r = await rel.releve();
  assert.equal(r.erreurs, 0);
  assert.equal(d.mps.length, 3, 'un MP « partie prête » par joueur');
  assert.deepEqual(new Set(d.mps.map(m => m.id)), new Set(ctx.ids));
  assert.match(JSON.stringify(d.mps[0].c.embeds![0].toJSON()), /play\.arcadialife\.shop/);
  const equipes = d.vocaux[ctx.code];
  assert.ok(equipes, 'vocaux créés');
  assert.equal(Object.values(equipes).flat().length, 3, 'les 3 joueurs répartis dans les vocaux d\'équipe');

  // Démarrage : déplacement dans les vocaux
  outil('etat', ctx.code, 'RUNNING');
  await rel.releve();
  assert.deepEqual(d.deplaces, [ctx.code]);

  // Fin : résultat publié + vocaux supprimés
  outil('resultat', ctx.code);
  await rel.releve();
  assert.equal(d.resultats.length, 1);
  const embed: any = d.resultats[0].embeds![0].toJSON();
  assert.match(embed.title, /Victoire/);
  assert.ok(embed.fields.some((f: any) => /MVP/.test(f.name) && /Hote/.test(f.value)), 'MVP = l\'hôte (6 kills, capture)');
  assert.ok(d.supprimes.includes(ctx.code), 'vocaux supprimés à la fin');
  r = await rel.releve();
  assert.equal(r.traitees, 0, 'notifications acquittées : rien n\'est retraité');

  const profil = await site.joueur('profil', j(0));
  assert.equal(profil.stats.victoires, 1);
  const cl = await site.joueur('classement', j(1), { periode: 'mois', limit: 10 });
  assert.equal(cl.classement[0].name, 'Hote');
});

test('commandes staff et codes promo', { skip: !disponible && 'site de test non lancé' }, async () => {
  const site = ctx.site;
  await assert.rejects(site.appel({ op: 'staff_offrir', discord_id: ctx.ids[0], target_discord_id: ctx.ids[1], n: 1, motif: 'x' }), /staff/i, 'sans staff:true : refusé');
  const off = await site.staff('staff_offrir', j(0), { target_discord_id: ctx.ids[1], n: 2, motif: 'Gagnant du tournoi' });
  assert.match(off.message, /2 ticket/);
  assert.equal((await site.joueur('tickets', j(1))).compte.tickets_dispo, 2);
  const code = await site.staff('staff_code', j(0), { type: 'tickets', tickets: 1, max_uses: 1 });
  assert.match(code.code, /^FK-/);
  const q = requeteFk('code', { str: () => code.code, user: () => null })!;
  const util = await site.joueur(q.op, j(2), q.extra);
  assert.equal(util.type, 'tickets');
  await assert.rejects(site.joueur('code', j(1), { code: code.code }), /déjà|utilis/i, 'code à usage unique');
  const slots = await site.staff('staff_slots', j(0), { n: 1 });
  assert.match(slots.message, /Slots gratuits : 1/);
  await assert.rejects(site.staff('staff_slots', j(0), { n: 3 }), /0, 1 ou 2/);

  // Notifications « tickets offerts » ; Discord en panne : retentées puis abandonnées après 5 essais
  const d = new FauxDiscord();
  d.mpEnPanne = true;
  const rel = new Releveur(site, d);
  for (let k = 0; k < 4; k++) assert.ok((await rel.releve()).erreurs >= 1, 'échec : retenté');
  await rel.releve();
  d.mpEnPanne = false;
  assert.equal((await rel.releve()).traitees, 0, 'après 5 échecs, la notification est abandonnée (pas de boucle infinie)');
});
