// ─── Configuration du bot ────────────────────────────────────────────────────
// Réglages non secrets : config.json (à côté de package.json).
// Secrets : fichier .env hors du dossier du bot, par défaut C:\MinecraftFK\secrets\discord-bot.env
//   DISCORD_TOKEN=…   jeton du bot (Developer Portal > Bot > Reset Token)
//   SITE_BOT_TOKEN=…  jeton machine « bot » du site (seule son empreinte est en base)
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface Config {
  siteUrl: string;
  applicationId: string;
  guildId: string;
  staffRoleId: string;
  salonStatutId: string;
  salonResultatsId: string;
  salonPartiesId: string;
  discordToken: string;
  siteBotToken: string;
  dossierDonnees: string;
}

export const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const SNOWFLAKE = /^\d{17,20}$/;

// Lit un fichier KEY=VALUE (lignes vides et # ignorées). Les valeurs ne sont jamais affichées.
export function lireEnv(fichier: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const ligne of readFileSync(fichier, 'utf8').split(/\r?\n/)) {
    const l = ligne.trim();
    if (!l || l.startsWith('#')) continue;
    const i = l.indexOf('=');
    if (i <= 0) continue;
    out[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

export function chargerConfig(options: { exigerDiscord?: boolean } = {}): Config {
  const fichierJson = process.env.ARCADIA_BOT_CONFIG ?? join(RACINE, 'config.json');
  const fichierEnv = process.env.ARCADIA_BOT_ENV ?? 'C:/MinecraftFK/secrets/discord-bot.env';
  if (!existsSync(fichierJson)) throw new Error(`Fichier de configuration absent : ${fichierJson} (copier config.exemple.json)`);
  if (!existsSync(fichierEnv)) throw new Error(`Fichier de secrets absent : ${fichierEnv}`);
  const j = JSON.parse(readFileSync(fichierJson, 'utf8')) as Record<string, string>;
  const env = lireEnv(fichierEnv);
  const c: Config = {
    siteUrl: String(j.site_url ?? '').replace(/\/+$/, ''),
    applicationId: String(j.application_id ?? ''),
    guildId: String(j.guild_id ?? ''),
    staffRoleId: String(j.staff_role_id ?? ''),
    salonStatutId: String(j.salon_statut_id ?? ''),
    salonResultatsId: String(j.salon_resultats_id ?? ''),
    salonPartiesId: String(j.salon_parties_id ?? ''),
    discordToken: env.DISCORD_TOKEN ?? '',
    siteBotToken: env.SITE_BOT_TOKEN ?? '',
    dossierDonnees: process.env.ARCADIA_BOT_DATA ?? join(RACINE, 'data'),
  };
  const erreurs: string[] = [];
  if (!/^https?:\/\/[^\s]+$/.test(c.siteUrl)) erreurs.push('site_url invalide');
  if (!c.siteUrl.startsWith('https://') && !/^http:\/\/127\.0\.0\.1(:\d+)?\//.test(c.siteUrl + '/')) erreurs.push('site_url doit être en https (sauf tests locaux)');
  if (c.siteBotToken.length < 32) erreurs.push('SITE_BOT_TOKEN manquant ou trop court');
  if (options.exigerDiscord !== false) {
    if (!c.discordToken) erreurs.push('DISCORD_TOKEN manquant');
    for (const [k, v] of [['application_id', c.applicationId], ['guild_id', c.guildId]] as const) {
      if (!SNOWFLAKE.test(v)) erreurs.push(`${k} invalide`);
    }
    // staff_role_id est facultatif : vide = /fkadmin réservé aux administrateurs du serveur.
    for (const [k, v] of [['staff_role_id', c.staffRoleId], ['salon_statut_id', c.salonStatutId], ['salon_resultats_id', c.salonResultatsId], ['salon_parties_id', c.salonPartiesId]] as const) {
      if (v && !SNOWFLAKE.test(v)) erreurs.push(`${k} invalide`);
    }
  }
  if (erreurs.length) throw new Error('Configuration incorrecte : ' + erreurs.join(', '));
  return c;
}
