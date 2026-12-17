// ─── Bot Discord Arcadia FK : point d'entrée ─────────────────────────────────
import { Client, GatewayIntentBits, Events, ActivityType } from 'discord.js';
import { chargerConfig } from './config.ts';
import { Site } from './site.ts';
import { Stockage } from './stockage.ts';
import { ActionsReelles } from './discord.ts';
import { Releveur } from './notifications.ts';
import { Interactions } from './interactions.ts';

// Code de sortie 78 = erreur de configuration (fichier absent, jeton vide ou refusé) :
// le superviseur attend alors longtemps au lieu de relancer en boucle.
const ERREUR_CONFIG = 78;
let cfg: ReturnType<typeof chargerConfig>;
try { cfg = chargerConfig(); }
catch (e) { console.error((e as Error).message); process.exit(ERREUR_CONFIG); }
const site = new Site(cfg.siteUrl, cfg.siteBotToken);
const stock = new Stockage(cfg.dossierDonnees);
// Intents minimaux : serveur et états vocaux (pour déplacer les joueurs). Aucun accès au contenu des messages.
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });
const actions = new ActionsReelles(client, cfg, stock);
const releveur = new Releveur(site, actions);
const interactions = new Interactions(site, cfg);

client.on(Events.InteractionCreate, i => { void interactions.route(i); });
client.on(Events.Error, e => console.error('[discord]', e.message));

function boucle(nom: string, ms: number, f: () => Promise<unknown>): void {
  let dernierMessage = '';
  const tour = async () => {
    try { await f(); dernierMessage = ''; }
    catch (e) {
      const m = (e as Error).message;
      if (m !== dernierMessage) console.error(`[${nom}] ${m}`); // pas de spam si le site reste injoignable
      dernierMessage = m;
    }
    setTimeout(tour, ms).unref?.();
  };
  setTimeout(tour, 1000);
}

client.once(Events.ClientReady, c => {
  console.log(`Bot connecté : ${c.user.tag} · site ${cfg.siteUrl}`);
  c.user.setActivity('/fk creer', { type: ActivityType.Playing });
  boucle('notifications', 5000, () => releveur.releve());
  boucle('statut', 30000, () => actions.majStatut(site));
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => { console.log('Arrêt du bot.'); void client.destroy().finally(() => process.exit(0)); });
}
process.on('unhandledRejection', e => console.error('[promesse]', e));

try { await client.login(cfg.discordToken); }
catch (e) {
  const err = e as Error & { code?: string };
  console.error('Connexion à Discord impossible :', err.message);
  // Jeton invalide ou intents refusés : relancer ne servira à rien tant que la configuration n'a pas changé.
  const config = err.code === 'TokenInvalid' || err.code === 'DisallowedIntents' || /invalid token|disallowed intents/i.test(err.message);
  process.exit(config ? ERREUR_CONFIG : 1);
}
