// ─── Définition des commandes slash /fk et /fkadmin ──────────────────────────
import { SlashCommandBuilder, InteractionContextType } from 'discord.js';

const choixVersion = [
  { name: '1.7.10', value: '1.7.10' },
  { name: '1.8.9', value: '1.8.9' },
  { name: 'Dernière version', value: 'latest' },
];
const choixEquipe = [
  { name: 'Rouge', value: 'rouge' }, { name: 'Bleu', value: 'bleu' },
  { name: 'Vert', value: 'vert' }, { name: 'Jaune', value: 'jaune' },
];

export const fk = new SlashCommandBuilder()
  .setName('fk')
  .setDescription('Arcadia Fallen Kingdoms : crée et joue tes parties')
  .setContexts(InteractionContextType.Guild)
  .addSubcommand(s => s.setName('creer').setDescription('Créer une partie (assistant : version, type, map, équipes…)'))
  .addSubcommand(s => s.setName('rejoindre').setDescription('Rejoindre la partie d\'un ami')
    .addStringOption(o => o.setName('code').setDescription('Code de la partie').setRequired(true).setMinLength(4).setMaxLength(16)))
  .addSubcommand(s => s.setName('quitter').setDescription('Quitter la partie avant son démarrage'))
  .addSubcommand(s => s.setName('equipe').setDescription('Changer d\'équipe (l\'hôte peut aussi déplacer un joueur)')
    .addStringOption(o => o.setName('equipe').setDescription('Équipe').setRequired(true).addChoices(...choixEquipe))
    .addUserOption(o => o.setName('joueur').setDescription('Hôte seulement : joueur à déplacer')))
  .addSubcommand(s => s.setName('retirer').setDescription('Hôte : retirer un joueur avant le lancement')
    .addUserOption(o => o.setName('joueur').setDescription('Joueur à retirer').setRequired(true)))
  .addSubcommand(s => s.setName('lancer').setDescription('Hôte : envoyer la partie sur un serveur'))
  .addSubcommand(s => s.setName('pause').setDescription('Hôte : mettre la partie en pause (partie payante)'))
  .addSubcommand(s => s.setName('reprendre').setDescription('Hôte : reprendre la partie en pause'))
  .addSubcommand(s => s.setName('statut').setDescription('Voir ta partie en cours'))
  .addSubcommand(s => s.setName('annuler').setDescription('Hôte : annuler la partie (ou abandonner une partie en pause)'))
  .addSubcommand(s => s.setName('file').setDescription('État des serveurs et de la file d\'attente'))
  .addSubcommand(s => s.setName('lier').setDescription('Lier ton compte Minecraft avec le code donné par le lobby')
    .addStringOption(o => o.setName('code').setDescription('Code à 10 caractères affiché en jeu').setRequired(true).setMinLength(10).setMaxLength(10)))
  .addSubcommand(s => s.setName('profil').setDescription('Statistiques d\'un joueur')
    .addUserOption(o => o.setName('joueur').setDescription('Joueur (toi par défaut)'))
    .addStringOption(o => o.setName('version').setDescription('Version').addChoices(...choixVersion)))
  .addSubcommand(s => s.setName('classement').setDescription('Classement des joueurs')
    .addStringOption(o => o.setName('periode').setDescription('Période').addChoices({ name: 'Général', value: 'general' }, { name: 'Ce mois-ci', value: 'mois' }))
    .addStringOption(o => o.setName('version').setDescription('Version').addChoices(...choixVersion)))
  .addSubcommand(s => s.setName('programmer').setDescription('Hôte : programmer la partie (payante) à une date')
    .addStringOption(o => o.setName('quand').setDescription('Ex. 24/12/2026 21:00, ou « annuler »').setRequired(true).setMaxLength(30)))
  .addSubcommand(s => s.setName('tickets').setDescription('Ton solde de tickets et ton historique'))
  .addSubcommand(s => s.setName('code').setDescription('Utiliser un code promo')
    .addStringOption(o => o.setName('code').setDescription('Le code').setRequired(true).setMaxLength(30)));

export const fkadmin = new SlashCommandBuilder()
  .setName('fkadmin')
  .setDescription('Arcadia FK : commandes du staff')
  .setContexts(InteractionContextType.Guild)
  .addSubcommand(s => s.setName('offrir').setDescription('Offrir des tickets à un joueur')
    .addUserOption(o => o.setName('joueur').setDescription('Joueur').setRequired(true))
    .addIntegerOption(o => o.setName('nombre').setDescription('Nombre de tickets').setRequired(true).setMinValue(1).setMaxValue(50))
    .addStringOption(o => o.setName('motif').setDescription('Motif (journalisé)').setMaxLength(200)))
  .addSubcommand(s => s.setName('code').setDescription('Générer un code promo rapide')
    .addStringOption(o => o.setName('type').setDescription('Type').setRequired(true).addChoices({ name: 'Parties offertes', value: 'tickets' }, { name: 'Réduction en %', value: 'reduction' }))
    .addIntegerOption(o => o.setName('tickets').setDescription('Parties offertes (type parties offertes)').setMinValue(1).setMaxValue(50))
    .addIntegerOption(o => o.setName('reduction').setDescription('Réduction en % (type réduction)').setMinValue(1).setMaxValue(90))
    .addIntegerOption(o => o.setName('utilisations').setDescription('Nombre d\'utilisations (1 par défaut)').setMinValue(1).setMaxValue(10000))
    .addIntegerOption(o => o.setName('jours').setDescription('Valable pendant N jours (illimité par défaut)').setMinValue(1).setMaxValue(365)))
  .addSubcommand(s => s.setName('slots-gratuits').setDescription('Nombre de serveurs ouverts aux parties gratuites')
    .addIntegerOption(o => o.setName('nombre').setDescription('0, 1 ou 2').setRequired(true).setMinValue(0).setMaxValue(2)))
  .addSubcommand(s => s.setName('stop').setDescription('Arrêter une partie')
    .addStringOption(o => o.setName('partie').setDescription('Code de la partie').setRequired(true).setMaxLength(16))
    .addStringOption(o => o.setName('raison').setDescription('Raison (journalisée)').setMaxLength(100)));

export const COMMANDES = [fk.toJSON(), fkadmin.toJSON()];
