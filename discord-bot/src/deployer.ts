// ─── Enregistre les commandes /fk et /fkadmin sur le serveur Discord ─────────
// À lancer une fois (et après chaque changement de commandes) : npm run deploy-commands
import { REST, Routes } from 'discord.js';
import { chargerConfig } from './config.ts';
import { COMMANDES } from './commandes.ts';

const cfg = chargerConfig();
const rest = new REST({ version: '10' }).setToken(cfg.discordToken);
await rest.put(Routes.applicationGuildCommands(cfg.applicationId, cfg.guildId), { body: COMMANDES });
console.log(`${COMMANDES.length} commandes enregistrées sur le serveur ${cfg.guildId}.`);
