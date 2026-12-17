// ─── Traitement des commandes, boutons et menus ──────────────────────────────
import {
  MessageFlags, PermissionFlagsBits, ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder,
  type ChatInputCommandInteraction, type ButtonInteraction, type StringSelectMenuInteraction,
  type Interaction, type GuildMember, type User, type SendableChannels,
} from 'discord.js';
import { Site, ErreurSite, type Joueur } from './site.ts';
import type { Config } from './config.ts';
import {
  COULEURS, EQUIPES, embedPartie, embedTickets, embedProfil, embedClassement, embedStatut,
  messageErreur, messageOk, boutonLien, echapper,
} from './texte.ts';
import * as A from './assistant.ts';

const EPH = MessageFlags.Ephemeral;

export function joueurDe(u: User): Joueur {
  return { id: u.id, nom: u.globalName ?? u.username, avatar: u.avatar };
}

// « 24/12/2026 21:00 », « 24/12 21h », « 2026-12-24 21:00 » → « 2026-12-24 21:00 » (heure de Paris).
export function dateFr(saisie: string, maintenant = new Date()): string | null {
  const s = saisie.trim().toLowerCase().replace(/\s+/g, ' ');
  let m = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*(?:à\s*)?(\d{1,2})\s*[h:]\s*(\d{2})?$/);
  let j: number, mo: number, a: number, h: number, mi: number;
  if (m) {
    j = +m[1]; mo = +m[2]; a = m[3] ? +m[3] : maintenant.getFullYear(); h = +m[4]; mi = m[5] ? +m[5] : 0;
    if (a < 100) a += 2000;
    if (!m[3]) {
      // Sans année : la prochaine occurrence de cette date
      const essai = new Date(a, mo - 1, j, h, mi);
      if (essai.getTime() < maintenant.getTime() - 86400000) a++;
    }
  } else if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ t](\d{2}):(\d{2})$/))) {
    a = +m[1]; mo = +m[2]; j = +m[3]; h = +m[4]; mi = +m[5];
  } else return null;
  if (mo < 1 || mo > 12 || j < 1 || j > 31 || h > 23 || mi > 59) return null;
  const d = new Date(Date.UTC(a, mo - 1, j));
  if (d.getUTCMonth() !== mo - 1) return null; // 31/02 etc.
  const p = (n: number) => String(n).padStart(2, '0');
  return `${a}-${p(mo)}-${p(j)} ${p(h)}:${p(mi)}`;
}

export function estStaff(membre: GuildMember | null, cfg: Config): boolean {
  if (!membre) return false;
  return membre.permissions.has(PermissionFlagsBits.Administrator) || (cfg.staffRoleId !== '' && membre.roles.cache.has(cfg.staffRoleId));
}

// Traduit une sous-commande /fk simple en opération du site.
export function requeteFk(sub: string, o: { str(n: string): string | null; user(n: string): User | null }): { op: string; extra: Record<string, unknown> } | null {
  const cible = (n: string) => { const u = o.user(n); return u ? { target_discord_id: u.id } : {}; };
  switch (sub) {
    case 'rejoindre': return { op: 'rejoindre', extra: { code: (o.str('code') ?? '').trim().toUpperCase() } };
    case 'quitter': return { op: 'quitter', extra: {} };
    case 'equipe': return { op: 'equipe', extra: { team: o.str('equipe'), ...cible('joueur') } };
    case 'retirer': return { op: 'retirer', extra: cible('joueur') };
    case 'lancer': return { op: 'lancer', extra: {} };
    case 'pause': return { op: 'pause', extra: {} };
    case 'reprendre': return { op: 'reprendre', extra: {} };
    case 'lier': return { op: 'lier', extra: { code: (o.str('code') ?? '').trim().toUpperCase() } };
    case 'code': return { op: 'code', extra: { code: (o.str('code') ?? '').trim() } };
    default: return null;
  }
}

export class Interactions {
  readonly site: Site;
  readonly cfg: Config;

  constructor(site: Site, cfg: Config) {
    this.site = site;
    this.cfg = cfg;
  }

  async route(i: Interaction): Promise<void> {
    try {
      if (i.isChatInputCommand()) {
        if (i.commandName === 'fk') await this.fk(i);
        else if (i.commandName === 'fkadmin') await this.fkadmin(i);
      } else if (i.isButton() || i.isStringSelectMenu()) {
        if (i.customId.startsWith('fkc:')) await this.assistant(i);
        else if (i.customId.startsWith('fkj:') && i.isButton()) await this.boutonRejoindre(i);
        else if (i.customId === 'fka:annuler' && i.isButton()) await this.confirmerAnnulation(i);
      }
    } catch (e) {
      const msg = e instanceof ErreurSite ? e.message : 'Une erreur inattendue est survenue. Réessaie dans un instant.';
      if (!(e instanceof ErreurSite)) console.error('[interaction]', e);
      if (i.isRepliable()) {
        const contenu = { embeds: [messageErreur(msg)], components: [] };
        try {
          if (i.deferred || i.replied) await i.editReply(contenu);
          else await i.reply({ ...contenu, flags: EPH });
        } catch { /* interaction expirée */ }
      }
    }
  }

  // ── /fk ───────────────────────────────────────────────────────────────────
  async fk(i: ChatInputCommandInteraction): Promise<void> {
    const sub = i.options.getSubcommand();
    const j = joueurDe(i.user);
    if (sub === 'creer') return this.demarrerAssistant(i);
    if (sub === 'annuler') {
      await i.reply({
        flags: EPH, embeds: [new EmbedBuilder().setColor(COULEURS.rouge).setDescription('Annuler ta partie ? Si elle est en pause, elle sera abandonnée et sa sauvegarde supprimée.')],
        components: [new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('fka:annuler').setLabel('Oui, annuler').setStyle(ButtonStyle.Danger))],
      });
      return;
    }
    const publique = sub === 'classement' || sub === 'file';
    await i.deferReply(publique ? {} : { flags: EPH });

    const simple = requeteFk(sub, { str: n => i.options.getString(n), user: n => i.options.getUser(n) });
    if (simple) {
      const r = await this.site.joueur(simple.op, j, simple.extra);
      const embeds = [messageOk(r.message ?? 'C\'est fait.')];
      if (r.partie) embeds.push(embedPartie(r.partie));
      if (sub === 'code' && r.type === 'reduction') embeds[0] = new EmbedBuilder().setColor(COULEURS.or).setDescription('💡 ' + r.message);
      await i.editReply({ embeds, components: sub === 'code' && r.type === 'reduction' ? [boutonLien('Acheter des tickets', this.site.url + '/espace.php#tickets')] : [] });
      return;
    }
    switch (sub) {
      case 'statut': {
        const r = await this.site.joueur('statut', j);
        const embeds: EmbedBuilder[] = [];
        if (r.partie) embeds.push(embedPartie(r.partie));
        if (r.partie_en_pause) embeds.push(embedPartie(r.partie_en_pause, 'Partie en pause'));
        if (!embeds.length) {
          embeds.push(new EmbedBuilder().setColor(COULEURS.gris).setDescription(r.compte?.linked
            ? 'Tu n\'es dans aucune partie. Crée la tienne avec `/fk creer` ou rejoins celle d\'un ami avec `/fk rejoindre CODE`.'
            : 'Ton compte Minecraft n\'est pas encore lié : connecte-toi au serveur, le lobby te donnera un code à saisir avec `/fk lier`.'));
        }
        await i.editReply({ embeds });
        return;
      }
      case 'file': {
        const r = await this.site.appel({ op: 'live' });
        await i.editReply({ embeds: [embedStatut(r)] });
        return;
      }
      case 'tickets': {
        const r = await this.site.joueur('tickets', j);
        await i.editReply({ embeds: [embedTickets(r)], components: [boutonLien('Acheter des tickets', r.achat_url)] });
        return;
      }
      case 'profil': {
        const u = i.options.getUser('joueur');
        const r = await this.site.joueur('profil', j, { ...(u ? { target_discord_id: u.id } : {}), version: i.options.getString('version') });
        await i.editReply({ embeds: [embedProfil(r)] });
        return;
      }
      case 'classement': {
        const r = await this.site.joueur('classement', j, { periode: i.options.getString('periode') ?? 'general', version: i.options.getString('version'), limit: 10 });
        await i.editReply({ embeds: [embedClassement(r)] });
        return;
      }
      case 'programmer': {
        const saisie = i.options.getString('quand', true);
        let quand: string | null = '';
        if (!/^annuler$/i.test(saisie.trim())) {
          quand = dateFr(saisie);
          if (!quand) { await i.editReply({ embeds: [messageErreur('Date non comprise. Exemple : `24/12/2026 21:00` (heure de Paris), ou `annuler`.')] }); return; }
        }
        const r = await this.site.joueur('programmer', j, { quand });
        await i.editReply({ embeds: [messageOk(r.message)] });
        return;
      }
    }
    await i.editReply({ embeds: [messageErreur('Commande inconnue.')] });
  }

  async confirmerAnnulation(i: ButtonInteraction): Promise<void> {
    await i.deferUpdate();
    const r = await this.site.joueur('annuler', joueurDe(i.user));
    await i.editReply({ embeds: [messageOk(r.message)], components: [] });
  }

  async boutonRejoindre(i: ButtonInteraction): Promise<void> {
    const code = i.customId.slice(4);
    await i.deferReply({ flags: EPH });
    const r = await this.site.joueur('rejoindre', joueurDe(i.user), { code });
    await i.editReply({ embeds: [messageOk(r.message), embedPartie(r.partie)] });
  }

  // ── Assistant /fk creer ───────────────────────────────────────────────────
  async demarrerAssistant(i: ChatInputCommandInteraction): Promise<void> {
    await i.deferReply({ flags: EPH });
    const r = await this.site.joueur('creation_infos', joueurDe(i.user));
    if (r.maintenance) { await i.editReply({ embeds: [messageErreur('Les serveurs sont en maintenance : création de partie impossible pour le moment.')] }); return; }
    if (!r.compte.linked) {
      await i.editReply({ embeds: [messageErreur('Lie d\'abord ton compte Minecraft : connecte-toi au serveur, le lobby te donne un code à saisir avec `/fk lier`.')] });
      return;
    }
    if (r.partie) {
      await i.editReply({ embeds: [messageErreur(`Tu es déjà dans la partie ${r.partie.code} : quitte-la ou annule-la avant d'en créer une autre.`), embedPartie(r.partie)] });
      return;
    }
    const e = A.nouvelEtat({ ticketsDispo: r.compte.tickets_dispo, slotsGratuits: r.slots_gratuits, limites: r.limites, urlAchat: r.achat_url });
    A.ecrireEtat(i.user.id, e);
    await i.editReply(A.vue(e));
  }

  async assistant(i: ButtonInteraction | StringSelectMenuInteraction): Promise<void> {
    const e = A.lireEtat(i.user.id);
    if (!e) {
      await i.update({ embeds: [messageErreur('Cet assistant a expiré. Relance `/fk creer`.')], components: [] });
      return;
    }
    const action = A.appliquer(e, i.customId.slice(4), i.isStringSelectMenu() ? i.values : []);
    if (action === 'annuler') {
      A.oublierEtat(i.user.id);
      await i.update({ embeds: [new EmbedBuilder().setColor(COULEURS.gris).setDescription('Création annulée.')], components: [] });
      return;
    }
    if (action === 'charger_maps') {
      await i.deferUpdate();
      const r = await this.site.joueur('maps', joueurDe(i.user), { version: e.version, paid: e.paid });
      e.maps = r.maps ?? [];
      A.normaliser(e);
      await i.editReply(A.vue(e));
      return;
    }
    if (action === 'creer') {
      await i.deferUpdate();
      const r = await this.site.joueur('creer', joueurDe(i.user), { options: A.optionsCreation(e) });
      A.oublierEtat(i.user.id);
      await i.editReply({ embeds: [messageOk(r.message), embedPartie(r.partie)], components: [] });
      await this.publierInvitation(i, r.partie);
      return;
    }
    await i.update(A.vue(e));
  }

  // Message public avec un bouton « Rejoindre » : les amis rejoignent en un clic.
  async publierInvitation(i: ButtonInteraction | StringSelectMenuInteraction, p: any): Promise<void> {
    try {
      const salon = (this.cfg.salonPartiesId ? await i.client.channels.fetch(this.cfg.salonPartiesId) : i.channel) as SendableChannels | null;
      if (!salon || !('send' in salon)) return;
      const o = p.options ?? {};
      await salon.send({
        embeds: [new EmbedBuilder().setColor(p.paid ? COULEURS.or : COULEURS.vert)
          .setTitle(`⚔️ Nouvelle partie FK ${p.version_label?.replace(/^FK /, '') ?? ''} · ${p.code}`)
          .setDescription(`<@${i.user.id}> cherche des joueurs : ${o.teams} équipes de ${o.team_size}, map **${echapper(p.map)}**${p.paid ? ' (partie payante, gratuite pour les invités)' : ''}.\n` +
            'Clique sur **Rejoindre** ou tape `/fk rejoindre ' + p.code + '`.')],
        components: [new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('fkj:' + p.code).setLabel('Rejoindre').setStyle(ButtonStyle.Success))],
        allowedMentions: { parse: [] },
      });
    } catch (e) {
      console.warn('[invitation] publication impossible :', (e as Error).message);
    }
  }

  // ── /fkadmin ──────────────────────────────────────────────────────────────
  async fkadmin(i: ChatInputCommandInteraction): Promise<void> {
    const membre = i.inCachedGuild() ? i.member : null;
    if (!estStaff(membre, this.cfg)) {
      await i.reply({ flags: EPH, embeds: [messageErreur('Commande réservée au staff.')] });
      return;
    }
    await i.deferReply({ flags: EPH });
    const staff = joueurDe(i.user);
    const sub = i.options.getSubcommand();
    let r: any;
    switch (sub) {
      case 'offrir': {
        const u = i.options.getUser('joueur', true);
        if (u.bot) { await i.editReply({ embeds: [messageErreur('Impossible d\'offrir des tickets à un bot.')] }); return; }
        await this.site.joueur('moi', joueurDe(u)); // crée le compte du joueur s'il n'existe pas encore
        r = await this.site.staff('staff_offrir', staff, {
          target_discord_id: u.id, n: i.options.getInteger('nombre', true),
          motif: i.options.getString('motif') ?? `Offert sur Discord par ${staff.nom}`,
        });
        break;
      }
      case 'code': {
        const type = i.options.getString('type', true);
        r = await this.site.staff('staff_code', staff, {
          type, tickets: i.options.getInteger('tickets') ?? 1, rate: i.options.getInteger('reduction') ?? 10,
          max_uses: i.options.getInteger('utilisations') ?? 1, jours: i.options.getInteger('jours'), note: `Code rapide Discord (${staff.nom})`,
        });
        break;
      }
      case 'slots-gratuits':
        r = await this.site.staff('staff_slots', staff, { n: i.options.getInteger('nombre', true) });
        break;
      case 'stop':
        r = await this.site.staff('staff_stop', staff, { code: i.options.getString('partie', true).trim().toUpperCase(), raison: i.options.getString('raison') ?? 'arrêt staff (Discord)' });
        break;
      default:
        await i.editReply({ embeds: [messageErreur('Commande inconnue.')] });
        return;
    }
    await i.editReply({ embeds: [messageOk(r.message + (r.code ? `\nCode : \`${r.code}\`` : ''))] });
  }
}

export { EQUIPES };
