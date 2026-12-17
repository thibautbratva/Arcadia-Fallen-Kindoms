# Arcadia Fallen Kingdoms

Plateforme de parties Minecraft **Fallen Kingdoms** à la demande pour la communauté Arcadia. Un joueur crée une partie depuis Discord ou depuis https://arcadialife.shop/minecraft/, et un serveur lui est attribué automatiquement.

Non affilié à Mojang ni à Microsoft.

## Contenu du dépôt

| Dossier | Contenu |
|---|---|
| `PROMPT_Arcadia_Fallen_Kingdoms.md` | cahier des charges |
| `docs/` | plan, protocole site ↔ orchestrateur, préparation Discord/Stripe, guide d'administration, licences |
| `discord-bot/` | bot Discord (Node.js 22, discord.js), qui parle uniquement au site |
| `tests/site/` | tests du site (logique, API, pages) sur une base MariaDB locale |
| `deploiement/` | scripts et SQL de mise en ligne (empreintes de jetons uniquement) |
| `phase1/` | socle : configuration Velocity/Paper, plugins ArcadiaGuard et ArcadiaProxy |
| `dev/` | mode de jeu, orchestrateur, lobby et recettes (code seulement : les mondes et serveurs de test générés restent hors du dépôt) |

Le site lui-même (`minecraft/`) se trouve dans le dépôt de la boutique Arcadia.

## Hors du dépôt

Les éléments suivants ne sont pas dans le dépôt (voir `.gitignore`) :
- les secrets : dossier `secrets/`, fichiers `.env`, `secrets.php` ;
- les logiciels installés : Java, PHP, MariaDB ;
- les fichiers `.jar` ;
- les mondes et journaux.

Un jeton ou une clé ne doit jamais être commité. Si cela arrive, il faut le régénérer immédiatement.
