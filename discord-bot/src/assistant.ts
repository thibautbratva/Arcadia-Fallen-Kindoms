// ─── Assistant de création de partie (/fk creer) ─────────────────────────────
// Étapes : 1. version · 2. gratuite / payante · 3. map et équipes · 4. déroulement et règles.
// L'état est gardé en mémoire 15 minutes par joueur ; le site revalide tout à la création.
import {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder,
  type MessageActionRowComponentBuilder,
} from 'discord.js';
import { COULEURS, VERSIONS, duree, echapper } from './texte.ts';

export interface MapFk { id: string; nom: string; gratuite: boolean; equipes_min: number; equipes_max: number; taille: number; description?: string }
export interface Limites { joueurs_max: number; duree_max: number }

export interface EtatCreation {
  etape: 1 | 2 | 3 | 4;
  version: string | null;
  paid: boolean;
  ticketsDispo: number;
  slotsGratuits: number;
  limites: { gratuite: Limites; payante: Limites };
  maps: MapFk[];
  map: string | null;
  teams: number;
  teamSize: number;
  dayMinutes: number;
  pvpDay: number;
  assaultDay: number;
  maxMinutes: number;
  regles: string[];
  urlAchat: string;
  expire: number;
}

export const REGLES: { id: string; nom: string; defaut: boolean }[] = [
  { id: 'tnt_jump', nom: 'TNT jump autorisé', defaut: true },
  { id: 'friendly_fire', nom: 'Tirs alliés', defaut: true },
  { id: 'bucket_assault', nom: 'Assauts au seau (lave, eau)', defaut: false },
  { id: 'enderpearl_assault', nom: 'Assauts à l\'ender pearl', defaut: false },
  { id: 'nether_assault', nom: 'Assauts par le Nether', defaut: false },
  { id: 'private_chests', nom: 'Coffres privés par équipe', defaut: false },
  { id: 'respawn_at_home', nom: 'Réapparition à la base', defaut: false },
];

const DUREE_ETAPE = 15 * 60 * 1000;
const etats = new Map<string, EtatCreation>();

export function nouvelEtat(params: { ticketsDispo: number; slotsGratuits: number; limites: EtatCreation['limites']; urlAchat: string }, maintenant = Date.now()): EtatCreation {
  return {
    etape: 1, version: null, paid: false, ticketsDispo: params.ticketsDispo, slotsGratuits: params.slotsGratuits,
    limites: params.limites, maps: [], map: null, teams: 2, teamSize: 2, dayMinutes: 20, pvpDay: 2, assaultDay: 4,
    maxMinutes: params.limites.gratuite.duree_max, regles: REGLES.filter(r => r.defaut).map(r => r.id),
    urlAchat: params.urlAchat, expire: maintenant + DUREE_ETAPE,
  };
}

export function lireEtat(userId: string, maintenant = Date.now()): EtatCreation | null {
  const e = etats.get(userId);
  if (!e) return null;
  if (e.expire < maintenant) { etats.delete(userId); return null; }
  e.expire = maintenant + DUREE_ETAPE;
  return e;
}
export function ecrireEtat(userId: string, e: EtatCreation): void {
  etats.set(userId, e);
  if (etats.size > 500) for (const [k, v] of etats) if (v.expire < Date.now()) etats.delete(k);
}
export function oublierEtat(userId: string): void { etats.delete(userId); }

export function limitesDe(e: EtatCreation): Limites { return e.paid ? e.limites.payante : e.limites.gratuite; }
export function mapChoisie(e: EtatCreation): MapFk | null { return e.maps.find(m => m.id === e.map) ?? null; }

// Recadre les valeurs après un changement (map, type, équipes…), comme le formulaire du site.
export function normaliser(e: EtatCreation): void {
  const lim = limitesDe(e);
  if (!e.maps.some(m => m.id === e.map)) e.map = e.maps[0]?.id ?? null;
  const m = mapChoisie(e);
  const tMin = Math.max(2, m?.equipes_min ?? 2), tMax = Math.min(4, m?.equipes_max ?? 4);
  e.teams = Math.min(Math.max(e.teams, tMin), tMax);
  const tailleMax = Math.max(1, Math.min(8, Math.floor(lim.joueurs_max / e.teams)));
  e.teamSize = Math.min(Math.max(e.teamSize, 1), tailleMax);
  e.pvpDay = Math.min(Math.max(e.pvpDay, 1), 6);
  e.assaultDay = Math.min(Math.max(e.assaultDay, e.pvpDay), 10);
  if (e.maxMinutes > lim.duree_max || e.maxMinutes < 30) e.maxMinutes = lim.duree_max;
  if (!e.paid) e.regles = REGLES.filter(r => r.defaut).map(r => r.id);
}

// Options envoyées au site (op « creer »).
export function optionsCreation(e: EtatCreation): Record<string, unknown> {
  const o: Record<string, unknown> = {
    version: e.version, paid: e.paid, map: e.map, teams: e.teams, team_size: e.teamSize, day_minutes: e.dayMinutes,
    pvp_day: e.pvpDay, nether_day: Math.min(e.pvpDay + 1, 15), assault_day: e.assaultDay, end_day: Math.min(e.assaultDay + 2, 20),
    max_minutes: e.maxMinutes,
  };
  if (e.paid) o.rules = Object.fromEntries(REGLES.map(r => [r.id, e.regles.includes(r.id)]));
  return o;
}

type Vue = { embeds: EmbedBuilder[]; components: ActionRowBuilder<MessageActionRowComponentBuilder>[] };
const ligne = (...c: MessageActionRowComponentBuilder[]) => new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(...c);
const bouton = (id: string, label: string, style = ButtonStyle.Secondary, desactive = false) =>
  new ButtonBuilder().setCustomId('fkc:' + id).setLabel(label).setStyle(style).setDisabled(desactive);
const annuler = () => bouton('x', 'Annuler', ButtonStyle.Danger);
const titre = (n: number, t: string) => `Créer une partie · étape ${n}/4 — ${t}`;

export function vue(e: EtatCreation): Vue {
  switch (e.etape) {
    case 1: return vueVersion();
    case 2: return vueType(e);
    case 3: return vueConfig(e);
    default: return vueDeroulement(e);
  }
}

function vueVersion(): Vue {
  const embed = new EmbedBuilder().setColor(COULEURS.vert).setTitle(titre(1, 'version'))
    .setDescription('Choisis la version de Minecraft de la partie. Le prix est le même pour les trois.')
    .addFields(
      { name: '1.7.10', value: 'Le PvP d\'origine, sans les blocs de la 1.8.', inline: true },
      { name: '1.8.9', value: 'La version reine du PvP : combats rapides, sans délai d\'attaque.', inline: true },
      { name: 'Dernière version', value: 'Tous les blocs et mobs récents, combats modernes.', inline: true },
    );
  return { embeds: [embed], components: [ligne(bouton('v:1.7.10', '1.7.10', ButtonStyle.Primary), bouton('v:1.8.9', '1.8.9', ButtonStyle.Primary), bouton('v:latest', 'Dernière version', ButtonStyle.Primary), annuler())] };
}

function vueType(e: EtatCreation): Vue {
  const g = e.limites.gratuite, p = e.limites.payante;
  const embed = new EmbedBuilder().setColor(COULEURS.vert).setTitle(titre(2, 'gratuite ou payante'))
    .setDescription(`Version : **${VERSIONS[e.version ?? ''] ?? e.version}**`)
    .addFields(
      { name: 'Gratuite', value: `${g.joueurs_max} joueurs · ${duree(g.duree_max * 60)} max · maps gratuites` + (e.slotsGratuits <= 0 ? '\n🔒 **Fermées en ce moment**' : ''), inline: true },
      { name: 'Payante (1 ticket)', value: `${p.joueurs_max} joueurs · ${duree(p.duree_max * 60)} max · toutes les maps · règles avancées · pause et programmation · prioritaire`, inline: true },
      { name: 'Tes tickets', value: e.ticketsDispo > 0 ? `${e.ticketsDispo} disponible${e.ticketsDispo > 1 ? 's' : ''} — réservé maintenant, utilisé seulement au démarrage.` : 'Aucun ticket : achète-en un sur le site pour une partie payante.' },
    );
  const boutons: MessageActionRowComponentBuilder[] = [
    bouton('t:0', 'Gratuite', ButtonStyle.Primary, e.slotsGratuits <= 0),
    bouton('t:1', 'Payante (1 ticket)', ButtonStyle.Success, e.ticketsDispo <= 0),
  ];
  if (e.ticketsDispo <= 0) boutons.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Acheter un ticket').setURL(e.urlAchat));
  boutons.push(bouton('retour', 'Retour'), annuler());
  return { embeds: [embed], components: [ligne(...boutons)] };
}

function vueConfig(e: EtatCreation): Vue {
  const lim = limitesDe(e);
  const m = mapChoisie(e);
  const embed = new EmbedBuilder().setColor(e.paid ? COULEURS.or : COULEURS.vert).setTitle(titre(3, 'map et équipes'))
    .setDescription(`${VERSIONS[e.version ?? ''] ?? e.version} · ${e.paid ? 'payante' : 'gratuite'} · ${lim.joueurs_max} joueurs maximum`)
    .addFields(
      { name: 'Map', value: m ? `**${echapper(m.nom)}**${m.description ? ' — ' + echapper(m.description) : ''}` : 'Aucune map disponible pour cette version.' },
      { name: 'Équipes', value: `${e.teams} équipes de ${e.teamSize} (${e.teams * e.teamSize} joueurs)`, inline: true },
      { name: 'Durée d\'un jour', value: `${e.dayMinutes} min`, inline: true },
    );
  if (!e.maps.length) {
    return { embeds: [embed], components: [ligne(bouton('retour', 'Retour'), annuler())] };
  }
  const selMap = new StringSelectMenuBuilder().setCustomId('fkc:map').setPlaceholder('Map').addOptions(
    e.maps.slice(0, 25).map(x => ({ label: x.nom.slice(0, 100), value: x.id, description: (x.gratuite ? '' : 'Payante · ') + `${x.equipes_min}-${x.equipes_max} équipes`, default: x.id === e.map })));
  const tMin = Math.max(2, m?.equipes_min ?? 2), tMax = Math.min(4, m?.equipes_max ?? 4);
  const selTeams = new StringSelectMenuBuilder().setCustomId('fkc:teams').setPlaceholder('Nombre d\'équipes').addOptions(
    Array.from({ length: tMax - tMin + 1 }, (_, i) => tMin + i).map(n => ({ label: `${n} équipes`, value: String(n), default: n === e.teams })));
  const tailleMax = Math.max(1, Math.min(8, Math.floor(lim.joueurs_max / e.teams)));
  const selSize = new StringSelectMenuBuilder().setCustomId('fkc:size').setPlaceholder('Joueurs par équipe').addOptions(
    Array.from({ length: tailleMax }, (_, i) => i + 1).map(n => ({ label: `${n} joueur${n > 1 ? 's' : ''} par équipe`, value: String(n), default: n === e.teamSize })));
  const selDay = new StringSelectMenuBuilder().setCustomId('fkc:day').setPlaceholder('Durée d\'un jour').addOptions(
    [10, 15, 20, 30, 40].map(n => ({ label: `Jours de ${n} minutes${n === 20 ? ' (classique)' : ''}`, value: String(n), default: n === e.dayMinutes })));
  return {
    embeds: [embed],
    components: [ligne(selMap), ligne(selTeams), ligne(selSize), ligne(selDay), ligne(bouton('retour', 'Retour'), bouton('suivant', 'Suivant', ButtonStyle.Primary), annuler())],
  };
}

function vueDeroulement(e: EtatCreation): Vue {
  const lim = limitesDe(e);
  const embed = new EmbedBuilder().setColor(e.paid ? COULEURS.or : COULEURS.vert).setTitle(titre(4, 'déroulement'))
    .setDescription(`PvP à partir du jour **${e.pvpDay}**, Nether jour ${Math.min(e.pvpDay + 1, 15)}, assauts jour **${e.assaultDay}**, End jour ${Math.min(e.assaultDay + 2, 20)}.\n` +
      `Durée maximale : **${duree(e.maxMinutes * 60)}**.`)
    .addFields({ name: 'Règles avancées', value: e.paid ? (REGLES.filter(r => e.regles.includes(r.id)).map(r => r.nom).join(', ') || 'Aucune') : '🔒 Réservées aux parties payantes (règles classiques).' });
  const selPvp = new StringSelectMenuBuilder().setCustomId('fkc:pvp').setPlaceholder('Jour du PvP').addOptions(
    [1, 2, 3, 4, 5, 6].map(n => ({ label: `PvP à partir du jour ${n}`, value: String(n), default: n === e.pvpDay })));
  const selAssaut = new StringSelectMenuBuilder().setCustomId('fkc:assault').setPlaceholder('Jour des assauts').addOptions(
    Array.from({ length: 10 - e.pvpDay + 1 }, (_, i) => e.pvpDay + i).map(n => ({ label: `Assauts à partir du jour ${n}`, value: String(n), default: n === e.assaultDay })));
  const durees = [...new Set([60, 90, 120, 180, 240, 300, 360, 480, 600, 720].filter(n => n <= lim.duree_max).concat(lim.duree_max))].sort((a, b) => a - b);
  const selMax = new StringSelectMenuBuilder().setCustomId('fkc:max').setPlaceholder('Durée maximale').addOptions(
    durees.slice(-25).map(n => ({ label: `${duree(n * 60)} maximum`, value: String(n), default: n === e.maxMinutes })));
  const selRegles = new StringSelectMenuBuilder().setCustomId('fkc:rules')
    .setPlaceholder(e.paid ? 'Règles avancées (plusieurs choix possibles)' : '🔒 Règles avancées : parties payantes')
    .setMinValues(0).setMaxValues(REGLES.length).setDisabled(!e.paid)
    .addOptions(REGLES.map(r => ({ label: r.nom, value: r.id, default: e.regles.includes(r.id) })));
  return {
    embeds: [embed],
    components: [ligne(selPvp), ligne(selAssaut), ligne(selMax), ligne(selRegles),
      ligne(bouton('retour', 'Retour'), bouton('creer', e.paid ? 'Créer (1 ticket réservé)' : 'Créer la partie', ButtonStyle.Success), annuler())],
  };
}

// Applique un clic ou un choix. Renvoie l'action à faire par l'appelant :
//   'vue' (réafficher), 'charger_maps' (étape 3 : demander les maps au site), 'creer', 'annuler'.
export function appliquer(e: EtatCreation, id: string, valeurs: string[] = []): 'vue' | 'charger_maps' | 'creer' | 'annuler' {
  const [cle, arg] = id.split(':');
  const n = Number(valeurs[0]);
  switch (cle) {
    case 'x': return 'annuler';
    case 'v':
      if (!(arg in VERSIONS)) return 'vue';
      e.version = arg; e.etape = 2; return 'vue';
    case 't':
      if (arg === '1' && e.ticketsDispo <= 0) return 'vue';
      e.paid = arg === '1'; e.etape = 3; e.map = null; normaliser(e); return 'charger_maps';
    case 'retour':
      if (e.etape > 1) e.etape = (e.etape - 1) as EtatCreation['etape'];
      return 'vue';
    case 'suivant':
      if (e.etape === 3 && e.map) e.etape = 4;
      return 'vue';
    case 'creer': return e.etape === 4 && e.map ? 'creer' : 'vue';
    case 'map': e.map = valeurs[0] ?? e.map; break;
    case 'teams': if (n >= 2 && n <= 4) e.teams = n; break;
    case 'size': if (n >= 1 && n <= 8) e.teamSize = n; break;
    case 'day': if ([10, 15, 20, 30, 40].includes(n)) e.dayMinutes = n; break;
    case 'pvp': if (n >= 1 && n <= 6) e.pvpDay = n; break;
    case 'assault': if (n >= 1 && n <= 10) e.assaultDay = n; break;
    case 'max': if (n >= 30) e.maxMinutes = n; break;
    case 'rules': if (e.paid) e.regles = valeurs.filter(v => REGLES.some(r => r.id === v)); break;
  }
  normaliser(e);
  return 'vue';
}
