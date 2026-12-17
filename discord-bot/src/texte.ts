// ─── Mise en forme des messages (embeds) ─────────────────────────────────────
// Fonctions pures : elles ne parlent ni à Discord ni au site (faciles à tester).
import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, escapeMarkdown } from 'discord.js';

export const COULEURS = { vert: 0x4cc16a, or: 0xe8b63c, rouge: 0xe5484d, gris: 0x6b7079, bleu: 0x3e8bff };
export const EQUIPES: Record<string, { nom: string; emoji: string; couleur: number }> = {
  rouge: { nom: 'Rouge', emoji: '🟥', couleur: 0xe5484d },
  bleu: { nom: 'Bleu', emoji: '🟦', couleur: 0x3e8bff },
  vert: { nom: 'Vert', emoji: '🟩', couleur: 0x46c46a },
  jaune: { nom: 'Jaune', emoji: '🟨', couleur: 0xf2c53d },
};
export const VERSIONS: Record<string, string> = { '1.7.10': '1.7.10', '1.8.9': '1.8.9', latest: 'Dernière version' };
const ETATS_SLOT: Record<string, string> = {
  FREE: 'Libre', PREPARING: 'Préparation', READY: 'Prêt, en attente des joueurs', RUNNING: 'Partie en cours',
  PAUSED: 'Sauvegarde', ARCHIVING: 'Fin de partie', STARTING: 'Démarrage', STOPPING: 'Arrêt', MAINTENANCE: 'Maintenance',
};
const STATUTS: Record<string, string> = {
  demande: 'Réunion des joueurs', file: 'File d\'attente', preparation: 'Préparation du serveur', prete: 'Serveur prêt',
  en_jeu: 'En cours', pause: 'En pause', archivage: 'Fin de partie', fin: 'Terminée', annulee: 'Annulée', perdue: 'Interrompue',
};

export const echapper = (s: unknown): string => escapeMarkdown(String(s ?? ''));

export function euros(cents: number): string {
  return (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
}

export function duree(sec: number): string {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}

// « 2026-12-24 21:00:00 » (heure de Paris, stockée par le site) → horodatage Discord <t:…:F>.
export function dateDiscord(s: string | null | undefined, style: 'F' | 'R' | 'f' = 'F'): string {
  if (!s) return '';
  const t = Date.parse(String(s).includes('T') ? String(s) : String(s).replace(' ', 'T') + parisOffset(String(s)));
  return Number.isFinite(t) ? `<t:${Math.floor(t / 1000)}:${style}>` : echapper(s);
}

// Décalage horaire de Paris (+01:00 en hiver, +02:00 en été) pour une date locale.
export function parisOffset(local: string): string {
  const d = new Date(local.replace(' ', 'T') + 'Z');
  if (!Number.isFinite(d.getTime())) return '+01:00';
  const y = d.getUTCFullYear();
  const dernierDimanche = (mois: number) => { const x = new Date(Date.UTC(y, mois + 1, 0)); return x.getUTCDate() - x.getUTCDay(); };
  const debut = Date.UTC(y, 2, dernierDimanche(2), 2), fin = Date.UTC(y, 9, dernierDimanche(9), 3);
  return d.getTime() >= debut && d.getTime() < fin ? '+02:00' : '+01:00';
}

export function boutonLien(label: string, url: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(url));
}

export function messageErreur(msg: string): EmbedBuilder {
  return new EmbedBuilder().setColor(COULEURS.rouge).setDescription('❌ ' + msg);
}

export function messageOk(msg: string): EmbedBuilder {
  return new EmbedBuilder().setColor(COULEURS.vert).setDescription('✅ ' + msg);
}

// Partie vue par un joueur (réponse « partie » de mc_game_view).
export function embedPartie(p: any, titre = 'Ta partie'): EmbedBuilder {
  const o = p.options ?? {};
  const e = new EmbedBuilder()
    .setColor(p.paid ? COULEURS.or : COULEURS.vert)
    .setTitle(`${titre} · ${p.code}`)
    .setDescription(`**${echapper(p.statut_label ?? STATUTS[p.statut] ?? p.statut)}**` +
      (p.statut === 'file' && p.queue_position ? ` — position ${p.queue_position}` : '') +
      (p.scheduled_at ? `\nProgrammée ${dateDiscord(p.scheduled_at)}` : '') +
      (['prete', 'en_jeu'].includes(p.statut) ? `\nConnecte-toi à \`${p.adresse}\`` : ''))
    .addFields(
      { name: 'Version', value: echapper(p.version_label ?? p.version), inline: true },
      { name: 'Type', value: p.paid ? 'Payante' : 'Gratuite', inline: true },
      { name: 'Map', value: echapper(p.map), inline: true },
      { name: 'Déroulement', value: `Jours de ${o.day_minutes} min · PvP jour ${o.pvp_day} · Nether jour ${o.nether_day} · assauts jour ${o.assault_day} · End jour ${o.end_day} · ${duree((o.max_minutes ?? 0) * 60)} max` },
    );
  for (const t of p.teams ?? []) {
    const joueurs = (p.players ?? []).filter((j: any) => j.team === t);
    e.addFields({
      name: `${EQUIPES[t]?.emoji ?? ''} ${EQUIPES[t]?.nom ?? t} (${joueurs.length}/${o.team_size ?? '?'})`,
      value: joueurs.map((j: any) => echapper(j.name) + (j.host ? ' 👑' : '')).join('\n') || '—',
      inline: true,
    });
  }
  const sans = (p.players ?? []).filter((j: any) => !j.team);
  if (sans.length) e.addFields({ name: 'Sans équipe', value: sans.map((j: any) => echapper(j.name)).join(', ') });
  if (p.statut === 'demande') {
    e.setFooter({ text: p.is_host ? 'Tes amis rejoignent avec /fk rejoindre ' + p.code + ' — puis /fk lancer (3 joueurs minimum)' : 'L\'hôte lancera la partie avec /fk lancer' });
  }
  return e;
}

// Résultat de fin de partie (mc_result_summary).
export function embedResultat(r: any): EmbedBuilder {
  const gagnant = r.winner_team ? EQUIPES[r.winner_team] : null;
  const e = new EmbedBuilder()
    .setColor(gagnant?.couleur ?? COULEURS.gris)
    .setTitle(gagnant ? `🏆 Victoire du royaume ${gagnant.nom} !` : 'Partie terminée')
    .setURL(r.url)
    .setDescription(`Partie **${echapper(r.code)}** · ${echapper(r.version_label)} · ${r.paid ? 'payante' : 'gratuite'} · ${duree(r.play_seconds)} de jeu`);
  if (r.mvp) e.addFields({ name: '⭐ MVP', value: `**${echapper(r.mvp.name)}** — ${r.mvp.kills} kills, ${r.mvp.assaults} assauts, ${r.mvp.deaths} morts` });
  if (r.top_kills?.length) {
    e.addFields({ name: '⚔️ Meilleurs combattants', value: r.top_kills.map((t: any, i: number) => `${['🥇', '🥈', '🥉'][i] ?? '•'} ${echapper(t.name)} — ${t.kills} kills`).join('\n'), inline: true });
  }
  e.addFields({ name: '☠️ Kills au total', value: String(r.total_kills ?? 0), inline: true });
  for (const [t, noms] of Object.entries<string[]>(r.teams ?? {})) {
    e.addFields({ name: `${EQUIPES[t]?.emoji ?? ''} ${EQUIPES[t]?.nom ?? t}${t === r.winner_team ? ' 👑' : ''}`, value: noms.map(echapper).join(', ') || '—', inline: true });
  }
  return e.setFooter({ text: 'Détails de la partie sur le site Arcadia FK' });
}

// Message de statut public (réponse « live »).
export function embedStatut(l: any, maintenant = new Date()): EmbedBuilder {
  const e = new EmbedBuilder().setTitle('Serveurs Arcadia FK').setTimestamp(maintenant);
  if (!l.live) {
    return e.setColor(COULEURS.rouge).setDescription(`🔴 Machine de jeu hors ligne pour le moment.\nTu peux quand même préparer ta partie : elle partira en file d'attente.\n\nAdresse : \`${l.adresse}\``);
  }
  const libres = l.live.slots.filter((s: any) => s.state === 'FREE').length;
  e.setColor(libres ? COULEURS.vert : COULEURS.or)
    .setDescription(`Adresse : \`${l.adresse}\` · parties gratuites : ${l.slots_gratuits > 0 ? `${l.slots_gratuits} slot${l.slots_gratuits > 1 ? 's' : ''}` : 'fermées'}`);
  l.live.slots.forEach((s: any, i: number) => {
    const occupe = s.state !== 'FREE';
    e.addFields({
      name: `${occupe ? '🟠' : '🟢'} Serveur ${i + 1}`,
      value: occupe ? `${ETATS_SLOT[s.state] ?? s.state}\n${s.version ? 'FK ' + (VERSIONS[s.version] ?? s.version) + ' · ' : ''}${s.paid ? 'payante' : 'gratuite'} · ${s.players} joueur${s.players > 1 ? 's' : ''}`
        : 'Libre' + (s.reserved_paid ? ' (réservé aux parties payantes)' : ''),
      inline: true,
    });
  });
  const file = l.live.queue ?? [];
  e.addFields({
    name: `File d'attente (${file.length})`,
    value: file.length ? file.slice(0, 10).map((q: any, i: number) => `${i + 1}. ${q.paid ? '💎 payante' : 'gratuite'}${q.version ? ' · ' + (VERSIONS[q.version] ?? q.version) : ''}`).join('\n') : 'Vide : une partie lancée maintenant démarre tout de suite.',
  });
  if (l.live.ram_ok === false) e.addFields({ name: '⚠️ Mémoire', value: 'Mémoire insuffisante sur la machine : les lancements attendent.' });
  return e.setFooter({ text: 'Mis à jour automatiquement' });
}

export function embedTickets(r: any): EmbedBuilder {
  const c = r.compte;
  const e = new EmbedBuilder().setColor(COULEURS.or).setTitle('🎟 Tes tickets')
    .setDescription(`**${c.tickets_dispo}** ticket${c.tickets_dispo > 1 ? 's' : ''} disponible${c.tickets_dispo > 1 ? 's' : ''}` +
      (c.tickets_reserved ? ` · ${c.tickets_reserved} réservé${c.tickets_reserved > 1 ? 's' : ''} pour une partie pas encore démarrée` : '') +
      '\nUn ticket = une partie payante pour toi et tes amis.');
  const h = (r.historique ?? []).slice(0, 10);
  if (h.length) {
    e.addFields({ name: 'Derniers mouvements', value: h.map((x: any) => `\`${x.delta > 0 ? '+' : ''}${x.delta}\` ${echapper(x.type)}${x.partie ? ` (${x.partie})` : ''} — ${dateDiscord(x.date, 'R')}`).join('\n') });
  }
  if (r.offres?.length) e.addFields({ name: 'Acheter', value: r.offres.map((o: any) => `${echapper(o.label)} : **${euros(o.cents)}**`).join('\n') });
  return e;
}

export function embedProfil(r: any): EmbedBuilder {
  const s = r.stats;
  const e = new EmbedBuilder().setColor(COULEURS.vert).setTitle(`Profil de ${r.nom}`).setURL(r.url).setThumbnail(r.avatar)
    .addFields(
      { name: 'Parties', value: String(s.parties), inline: true }, { name: 'Victoires', value: String(s.victoires), inline: true },
      { name: 'MVP', value: String(s.mvp), inline: true }, { name: 'Kills', value: String(s.kills), inline: true },
      { name: 'Morts', value: String(s.morts), inline: true }, { name: 'Ratio', value: String(s.ratio), inline: true },
      { name: 'Captures', value: String(s.captures), inline: true }, { name: 'Assauts', value: String(s.assauts), inline: true },
      { name: 'Temps de jeu', value: duree(s.temps), inline: true },
    );
  if (!r.mc_name) e.setDescription('Compte Minecraft pas encore lié : connecte-toi au serveur puis `/fk lier`.');
  return e;
}

export function embedClassement(r: any): EmbedBuilder {
  const titre = (r.periode === 'mois' ? 'Classement du mois' : 'Classement général') + (r.version ? ` · ${VERSIONS[r.version] ?? r.version}` : '');
  const lignes = (r.classement ?? []).map((x: any) => `${['🥇', '🥈', '🥉'][x.rang - 1] ?? `\`${String(x.rang).padStart(2)}.\``} **${echapper(x.name)}** — ${x.points} pts · ${x.victoires} V · ${x.kills} kills`);
  return new EmbedBuilder().setColor(COULEURS.or).setTitle(titre).setURL(r.url)
    .setDescription(lignes.join('\n') || 'Aucune partie terminée pour cette période.');
}
