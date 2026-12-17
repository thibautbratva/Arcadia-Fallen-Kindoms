// ─── Notifications du site → Discord ─────────────────────────────────────────
// Le site prépare les notifications (table arcadia_mc_notification) ; le bot les relève
// toutes les quelques secondes, les exécute, puis les acquitte.
import { EmbedBuilder, type ActionRowBuilder, type ButtonBuilder } from 'discord.js';
import { COULEURS, VERSIONS, embedResultat, dateDiscord, euros, echapper, boutonLien } from './texte.ts';
import type { Site } from './site.ts';

export interface Contenu { content?: string; embeds?: EmbedBuilder[]; components?: ActionRowBuilder<ButtonBuilder>[] }

// Ce que le bot sait faire sur Discord (implémenté dans discord.ts, simulé dans les tests).
export interface ActionsDiscord {
  mp(discordId: string, c: Contenu): Promise<boolean>;            // false si MP fermés : on n'insiste pas
  creerVocaux(code: string, equipes: Record<string, string[]>): Promise<void>;
  deplacerJoueurs(code: string, equipes: Record<string, string[]>): Promise<number>;
  supprimerVocaux(code: string): Promise<void>;
  publierResultat(c: Contenu): Promise<void>;
}

export interface Notification { id: number; kind: string; discord_id: string | null; data: any; created_at: string }

const raisonsFin: Record<string, string> = {
  victoire: 'victoire', duree_max: 'durée maximale atteinte', annulee_hote: 'annulée par l\'hôte', arret_staff: 'arrêtée par le staff',
  abandon_pause: 'abandonnée', pause_expiree: 'pause expirée', refus_serveur: 'refusée par le serveur', crash: 'incident serveur',
};

export function contenuMp(n: Notification, urlSite: string): Contenu | null {
  const d = n.data ?? {};
  const version = VERSIONS[d.version] ?? d.version;
  const espace = boutonLien('Mon espace Arcadia FK', urlSite + '/espace.php');
  switch (n.kind) {
    case 'slot_pret':
      return { embeds: [new EmbedBuilder().setColor(COULEURS.vert).setTitle(`🟢 Ta partie ${d.code} est prête !`)
        .setDescription(`Lance Minecraft${d.mc_version ? ` (idéalement en **${echapper(d.mc_version)}**)` : ''} et connecte-toi à **\`${d.adresse}\`** : tu seras envoyé directement dans la partie.` +
          (d.host ? '\nTu es l\'hôte : la partie démarre quand l\'équipe est là.' : ''))
        .setFooter({ text: `FK ${version}` })] };
    case 'ton_tour':
      return { embeds: [new EmbedBuilder().setColor(COULEURS.or).setTitle(`⏳ C'est ton tour : partie ${d.code}`)
        .setDescription('Ta partie est la prochaine de la file d\'attente : le serveur se prépare dès qu\'un slot se libère. Préviens tes amis !')] };
    case 'rappel_programmee':
      return { embeds: [new EmbedBuilder().setColor(COULEURS.or).setTitle(`⏰ Partie ${d.code} ${dateDiscord(d.scheduled_at, 'R')}`)
        .setDescription(`La partie programmée démarre ${dateDiscord(d.scheduled_at, 'F')}. Prépare Minecraft !`)] };
    case 'ticket_rembourse':
      return { embeds: [new EmbedBuilder().setColor(COULEURS.bleu).setTitle('🎟 Ticket remboursé')
        .setDescription(`La partie **${d.code}** n'a pas pu se dérouler normalement : ton ticket a été re-crédité sur ton compte.`)], components: [espace] };
    case 'achat_ok':
      return { embeds: [new EmbedBuilder().setColor(COULEURS.vert).setTitle('✅ Paiement confirmé')
        .setDescription(`${d.tickets} ticket${d.tickets > 1 ? 's' : ''} ajouté${d.tickets > 1 ? 's' : ''} à ton compte (${euros(d.cents ?? 0)}). Lance \`/fk creer\` pour créer ta partie payante !`)] };
    case 'tickets_offerts':
      return { embeds: [new EmbedBuilder().setColor(COULEURS.or).setTitle('🎁 Tickets offerts')
        .setDescription(`Le staff t'a offert **${d.tickets}** ticket${d.tickets > 1 ? 's' : ''}${d.motif ? ` (${echapper(d.motif)})` : ''}. Utilise-les avec \`/fk creer\` !`)] };
    case 'erreur_partie':
      return { embeds: [new EmbedBuilder().setColor(COULEURS.rouge).setTitle(`⚠️ Partie ${d.code ?? ''}`)
        .setDescription(echapper(d.message ?? 'Un problème est survenu avec ta partie.') + '\nSi c\'était une partie payante, ton ticket n\'a pas été utilisé.')], components: [espace] };
    default:
      return null;
  }
}

// Exécute une notification. Lève une erreur si elle doit être retentée plus tard.
export async function traiter(n: Notification, d: ActionsDiscord, urlSite: string): Promise<void> {
  const data = n.data ?? {};
  switch (n.kind) {
    case 'vocaux_creer':
      await d.creerVocaux(String(data.code), data.equipes ?? {});
      return;
    case 'partie_lancee':
      await d.creerVocaux(String(data.code), data.equipes ?? {});
      await d.deplacerJoueurs(String(data.code), data.equipes ?? {});
      return;
    case 'partie_pause':
    case 'partie_terminee':
      await d.supprimerVocaux(String(data.code));
      return;
    case 'resultat':
      await d.publierResultat({ embeds: [embedResultat(data)], components: [boutonLien('Voir la partie', data.url)] });
      return;
    default: {
      const c = contenuMp(n, urlSite);
      if (!c) { console.warn(`[notif] type inconnu ignoré : ${n.kind}`); return; }
      if (!n.discord_id) return;
      await d.mp(n.discord_id, c); // MP fermés : tant pis, la notification est quand même acquittée
    }
  }
}

export function raisonFin(code: string | null | undefined): string {
  return code ? (raisonsFin[code] ?? code) : '';
}

// Relève et traite un lot. Une notification en échec est retentée (5 fois maximum).
export class Releveur {
  #echecs = new Map<number, number>();
  #site: Site;
  #discord: ActionsDiscord;
  #enCours = false;

  constructor(site: Site, discord: ActionsDiscord) {
    this.#site = site;
    this.#discord = discord;
  }

  async releve(): Promise<{ traitees: number; erreurs: number }> {
    if (this.#enCours) return { traitees: 0, erreurs: 0 };
    this.#enCours = true;
    let traitees = 0, erreurs = 0;
    try {
      const r = await this.#site.appel<{ notifications: Notification[] }>({ op: 'notifications' });
      const faits: number[] = [];
      for (const n of r.notifications ?? []) {
        try {
          await traiter(n, this.#discord, this.#site.url);
          faits.push(n.id);
          traitees++;
        } catch (e) {
          erreurs++;
          const k = (this.#echecs.get(n.id) ?? 0) + 1;
          this.#echecs.set(n.id, k);
          console.error(`[notif] ${n.kind} n°${n.id} : échec ${k}/5 — ${(e as Error).message}`);
          if (k >= 5) { faits.push(n.id); this.#echecs.delete(n.id); }
        }
      }
      if (faits.length) await this.#site.appel({ op: 'notifications_ack', ids: faits });
    } finally {
      this.#enCours = false;
    }
    return { traitees, erreurs };
  }
}
