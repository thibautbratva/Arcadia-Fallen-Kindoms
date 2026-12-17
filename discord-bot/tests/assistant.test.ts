import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../src/assistant.ts';

const limites = { gratuite: { joueurs_max: 8, duree_max: 120 }, payante: { joueurs_max: 16, duree_max: 360 } };
const maps: A.MapFk[] = [
  { id: 'lisiere-189', nom: 'Lisière', gratuite: true, equipes_min: 2, equipes_max: 4, taille: 1200 },
  { id: 'duel-189', nom: 'Duel', gratuite: true, equipes_min: 2, equipes_max: 2, taille: 600 },
];
const etat = (tickets = 0, slots = 2) => A.nouvelEtat({ ticketsDispo: tickets, slotsGratuits: slots, limites, urlAchat: 'https://exemple.fr/espace.php#tickets' });

function verifierVue(e: A.EtatCreation) {
  const v = A.vue(e);
  assert.ok(v.components.length <= 5, 'au plus 5 lignes de composants');
  for (const l of v.components) {
    const j = l.toJSON() as any;
    assert.ok(j.components.length >= 1 && j.components.length <= 5);
    for (const c of j.components) {
      if (c.custom_id) assert.ok(c.custom_id.length <= 100);
      if (c.options) { assert.ok(c.options.length >= 1 && c.options.length <= 25); assert.ok(c.options.filter((o: any) => o.default).length <= (c.max_values ?? 1)); }
    }
  }
  return v;
}

test('étape 1 : choix de la version en premier', () => {
  const e = etat();
  const v = verifierVue(e);
  const ids = (v.components[0].toJSON() as any).components.map((c: any) => c.custom_id);
  assert.deepEqual(ids, ['fkc:v:1.7.10', 'fkc:v:1.8.9', 'fkc:v:latest', 'fkc:x']);
  assert.equal(A.appliquer(e, 'v:inconnue'), 'vue');
  assert.equal(e.etape, 1, 'version inconnue ignorée');
  A.appliquer(e, 'v:1.8.9');
  assert.equal(e.version, '1.8.9');
  assert.equal(e.etape, 2);
});

test('étape 2 : sans ticket, payante grisée et bouton d\'achat', () => {
  const e = etat(0);
  A.appliquer(e, 'v:latest');
  const j = verifierVue(e).components[0].toJSON() as any;
  const payante = j.components.find((c: any) => c.custom_id === 'fkc:t:1');
  assert.equal(payante.disabled, true);
  assert.ok(j.components.some((c: any) => c.url === 'https://exemple.fr/espace.php#tickets'), 'lien vers l\'achat');
  assert.equal(A.appliquer(e, 't:1'), 'vue', 'payante refusée sans ticket');
  assert.equal(e.paid, false);
});

test('étape 2 : gratuites fermées → bouton gratuit grisé', () => {
  const e = etat(1, 0);
  A.appliquer(e, 'v:1.8.9');
  const j = verifierVue(e).components[0].toJSON() as any;
  assert.equal(j.components.find((c: any) => c.custom_id === 'fkc:t:0').disabled, true);
  assert.equal(j.components.find((c: any) => c.custom_id === 'fkc:t:1').disabled, false);
});

test('étapes 3 et 4 en gratuite : limites et règles avancées verrouillées', () => {
  const e = etat(0);
  A.appliquer(e, 'v:1.8.9');
  assert.equal(A.appliquer(e, 't:0'), 'charger_maps');
  e.maps = maps; A.normaliser(e);
  assert.equal(e.map, 'lisiere-189');
  verifierVue(e);
  A.appliquer(e, 'teams', ['4']);
  assert.equal(e.teams, 4);
  A.appliquer(e, 'size', ['8']);
  assert.equal(e.teamSize, 2, '8 joueurs max en gratuite : 4 équipes de 2');
  A.appliquer(e, 'map', ['duel-189']);
  assert.equal(e.teams, 2, 'la map Duel n\'accepte que 2 équipes');
  A.appliquer(e, 'suivant');
  assert.equal(e.etape, 4);
  const v = verifierVue(e);
  const regles = (v.components[3].toJSON() as any).components[0];
  assert.equal(regles.disabled, true, 'règles avancées grisées en gratuite');
  A.appliquer(e, 'rules', ['bucket_assault']);
  assert.ok(!e.regles.includes('bucket_assault'), 'règles avancées refusées en gratuite');
  A.appliquer(e, 'max', ['360']);
  assert.equal(e.maxMinutes, 120, 'durée plafonnée à la limite gratuite');
  A.appliquer(e, 'pvp', ['5']);
  assert.ok(e.assaultDay >= 5, 'les assauts ne commencent pas avant le PvP');
  const o = A.optionsCreation(e);
  assert.equal(o.rules, undefined, 'pas de règles envoyées en gratuite');
  assert.equal(A.appliquer(e, 'creer'), 'creer');
});

test('partie payante : règles avancées et options envoyées au site', () => {
  const e = etat(2);
  A.appliquer(e, 'v:latest');
  A.appliquer(e, 't:1');
  e.maps = maps; A.normaliser(e);
  A.appliquer(e, 'teams', ['4']);
  A.appliquer(e, 'size', ['4']);
  assert.equal(e.teamSize, 4, '16 joueurs en payante');
  A.appliquer(e, 'suivant');
  A.appliquer(e, 'rules', ['bucket_assault', 'friendly_fire', 'pirate']);
  A.appliquer(e, 'max', ['360']);
  const o: any = A.optionsCreation(e);
  assert.equal(o.paid, true);
  assert.equal(o.version, 'latest');
  assert.equal(o.max_minutes, 360);
  assert.equal(o.rules.bucket_assault, true);
  assert.equal(o.rules.tnt_jump, false);
  assert.ok(!('pirate' in o.rules));
  verifierVue(e);
});

test('retour, annulation et expiration', () => {
  const e = etat(1);
  A.appliquer(e, 'v:1.8.9');
  A.appliquer(e, 'retour');
  assert.equal(e.etape, 1);
  assert.equal(A.appliquer(e, 'x'), 'annuler');
  A.ecrireEtat('u1', e);
  assert.ok(A.lireEtat('u1'));
  assert.equal(A.lireEtat('u1', Date.now() + 16 * 60 * 1000), null, 'expiré après 15 minutes');
});
