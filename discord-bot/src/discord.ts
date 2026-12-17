// ─── Actions concrètes sur Discord (vocaux, MP, résultats, statut) ───────────
import {
  ChannelType, PermissionFlagsBits, DiscordAPIError,
  type Client, type Guild, type OverwriteResolvable, type TextChannel,
} from 'discord.js';
import type { ActionsDiscord, Contenu } from './notifications.ts';
import type { Config } from './config.ts';
import type { Stockage, Vocaux } from './stockage.ts';
import type { Site } from './site.ts';
import { EQUIPES, embedStatut } from './texte.ts';

const ACCES_REFUSE = new Set([50007, 50001, 50013]); // MP fermés, accès manquant, permission manquante
const INCONNU = new Set([10003, 10008, 10013, 10007]); // salon, message, utilisateur, membre inconnus

function code(e: unknown): number { return e instanceof DiscordAPIError && typeof e.code === 'number' ? e.code : 0; }

export class ActionsReelles implements ActionsDiscord {
  readonly client: Client;
  readonly cfg: Config;
  readonly stock: Stockage;

  constructor(client: Client, cfg: Config, stock: Stockage) {
    this.client = client;
    this.cfg = cfg;
    this.stock = stock;
  }

  async guilde(): Promise<Guild> { return this.client.guilds.fetch(this.cfg.guildId); }

  async mp(discordId: string, c: Contenu): Promise<boolean> {
    try {
      const u = await this.client.users.fetch(discordId);
      await u.send({ ...c, allowedMentions: { parse: [] } });
      return true;
    } catch (e) {
      if (ACCES_REFUSE.has(code(e)) || INCONNU.has(code(e))) return false;
      throw e;
    }
  }

  // Une catégorie « FK CODE » et un vocal par équipe. Seuls les membres de l'équipe peuvent s'y connecter.
  async creerVocaux(codePartie: string, equipes: Record<string, string[]>): Promise<void> {
    const g = await this.guilde();
    const moi = g.members.me ?? await g.members.fetchMe();
    let v: Vocaux | undefined = this.stock.etat.vocaux[codePartie];
    if (v && !(await g.channels.fetch(v.categorie).catch(() => null))) { delete this.stock.etat.vocaux[codePartie]; v = undefined; }
    if (!v) {
      const cat = await g.channels.create({
        name: `FK ${codePartie}`, type: ChannelType.GuildCategory,
        permissionOverwrites: [
          { id: g.roles.everyone.id, deny: [PermissionFlagsBits.Connect] },
          { id: moi.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.MoveMembers, PermissionFlagsBits.ManageChannels] },
        ],
        reason: `Partie Arcadia FK ${codePartie}`,
      });
      v = { categorie: cat.id, salons: {}, cree: Date.now() };
      this.stock.etat.vocaux[codePartie] = v;
      this.stock.sauver();
    }
    for (const [equipe, ids] of Object.entries(equipes)) {
      const presents = await this.membresPresents(g, ids);
      const droits: OverwriteResolvable[] = [
        { id: g.roles.everyone.id, deny: [PermissionFlagsBits.Connect] },
        { id: moi.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.MoveMembers] },
        ...presents.map(id => ({ id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak] })),
      ];
      const existant = v.salons[equipe] ? await g.channels.fetch(v.salons[equipe]).catch(() => null) : null;
      if (existant && existant.type === ChannelType.GuildVoice) {
        await existant.permissionOverwrites.set(droits);
      } else {
        const salon = await g.channels.create({
          name: `${EQUIPES[equipe]?.emoji ?? ''} ${EQUIPES[equipe]?.nom ?? equipe}`.trim(), type: ChannelType.GuildVoice,
          parent: v.categorie, permissionOverwrites: droits, reason: `Partie Arcadia FK ${codePartie}`,
        });
        v.salons[equipe] = salon.id;
        this.stock.sauver();
      }
    }
  }

  async membresPresents(g: Guild, ids: string[]): Promise<string[]> {
    const valides = ids.filter(id => /^\d{17,20}$/.test(id));
    if (!valides.length) return [];
    const m = await g.members.fetch({ user: valides }).catch(() => null);
    return m ? [...m.keys()] : [];
  }

  // Déplace les joueurs déjà connectés à un vocal du serveur vers le vocal de leur équipe.
  async deplacerJoueurs(codePartie: string, equipes: Record<string, string[]>): Promise<number> {
    const v = this.stock.etat.vocaux[codePartie];
    if (!v) return 0;
    const g = await this.guilde();
    let n = 0;
    for (const [equipe, ids] of Object.entries(equipes)) {
      const salon = v.salons[equipe];
      if (!salon) continue;
      for (const id of await this.membresPresents(g, ids)) {
        const membre = g.members.cache.get(id);
        if (!membre?.voice.channelId || membre.voice.channelId === salon) continue;
        try { await membre.voice.setChannel(salon, 'Lancement de la partie Arcadia FK'); n++; }
        catch (e) { console.warn(`[vocaux] déplacement impossible (${id}) : ${(e as Error).message}`); }
      }
    }
    return n;
  }

  async supprimerVocaux(codePartie: string): Promise<void> {
    const v = this.stock.etat.vocaux[codePartie];
    if (!v) return;
    const g = await this.guilde();
    for (const id of [...Object.values(v.salons), v.categorie]) {
      try { await (await g.channels.fetch(id))?.delete(`Fin de la partie Arcadia FK ${codePartie}`); }
      catch (e) { if (!INCONNU.has(code(e))) throw e; }
    }
    delete this.stock.etat.vocaux[codePartie];
    this.stock.sauver();
  }

  async publierResultat(c: Contenu): Promise<void> {
    if (!this.cfg.salonResultatsId) return;
    const salon = await this.client.channels.fetch(this.cfg.salonResultatsId) as TextChannel | null;
    if (salon && 'send' in salon) await salon.send({ ...c, allowedMentions: { parse: [] } });
  }

  // Message de statut tenu à jour + nettoyage des vocaux orphelins (partie finie pendant un arrêt du bot).
  async majStatut(site: Site): Promise<void> {
    const l = await site.appel<any>({ op: 'live' });
    if (this.cfg.salonStatutId) {
      const salon = await this.client.channels.fetch(this.cfg.salonStatutId) as TextChannel | null;
      if (salon && 'send' in salon) {
        const contenu = { embeds: [embedStatut(l)] };
        const ms = this.stock.etat.messageStatut;
        let ok = false;
        if (ms && ms.salon === salon.id) {
          try { await (await salon.messages.fetch(ms.message)).edit(contenu); ok = true; }
          catch (e) { if (!INCONNU.has(code(e))) throw e; }
        }
        if (!ok) {
          const m = await salon.send(contenu);
          this.stock.etat.messageStatut = { salon: salon.id, message: m.id };
          this.stock.sauver();
        }
      }
    }
    const actives = new Set((l.parties ?? []).filter((p: any) => ['prete', 'en_jeu', 'preparation', 'file', 'archivage'].includes(p.statut)).map((p: any) => p.code));
    for (const [c, v] of Object.entries(this.stock.etat.vocaux)) {
      if (!actives.has(c) && Date.now() - v.cree > 10 * 60 * 1000) {
        console.log(`[vocaux] nettoyage des salons de la partie ${c}`);
        await this.supprimerVocaux(c).catch(e => console.warn('[vocaux] nettoyage :', (e as Error).message));
      }
    }
  }
}
