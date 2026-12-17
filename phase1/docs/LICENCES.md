# Licences et démarche de développement

## Plugin de référence « FallenKingdom » (syldium / Etrenak / fabulacraft)
- Dépôt : https://github.com/syldium/FallenKingdom
- Licence : **CC BY-NC-ND 4.0** (pas d'usage commercial, pas d'œuvre dérivée). Arcadia FK étant un service payant, **ce plugin n'est ni utilisé, ni modifié, ni recopié**.
- Démarche suivie (16/12/2026) : seuls le **README** et les **pages du wiki** ont été lus, pour connaître les règles et fonctionnalités que les joueurs de Fallen Kingdoms attendent (phases par jour, protection des bases, salle des coffres, règles configurables). Les règles d'un jeu ne sont pas protégées par le droit d'auteur.
- **Aucun fichier de code source** du dépôt n'a été ouvert. Le plugin ArcadiaFK est écrit à partir de zéro, avec sa propre architecture (`core` indépendant de Bukkit + adaptateurs), ses propres noms et ses propres messages.

## Logiciels utilisés sur le serveur (non redistribués)
| Logiciel | Licence | Usage |
|---|---|---|
| Paper 26.3 | GPL-3.0 (patches) / MIT (API) | Lobby et parties « dernière version » |
| Velocity 4.4.1 | GPL-3.0 | Proxy |
| PandaSpigot 1.8.8 | GPL-3.0 | Parties 1.7.10 et 1.8.9. Distribué en « paperclip » : le serveur Mojang est téléchargé et patché localement. |
| ViaVersion 5.13.0 | GPL-3.0-or-later | Compatibilité des versions de client |
| ViaBackwards 5.13.0 | GPL-3.0-only | idem |
| ViaRewind 4.2.1 | GPL-3.0-or-later | Clients 1.7.x et 1.8.x |
| Eclipse Temurin 25 | GPL-2.0 + Classpath Exception | Java |
| WinSW 2.15 | MIT | Services Windows |

Utiliser des logiciels GPL sur son propre serveur est autorisé, y compris pour un service payant : la GPL n'impose des obligations qu'en cas de redistribution. Nos plugins ne sont pas distribués.

## Serveur Minecraft (Mojang)
- L'exploitation d'un serveur nécessite l'acceptation de l'EULA Minecraft (https://aka.ms/MinecraftEULA) par l'exploitant.
- Les Minecraft Usage Guidelines autorisent à faire payer l'accès à un serveur, mais **pas un avantage en jeu**. Une partie payante n'apporte que durée, options et confort, identiques pour tous les joueurs de la partie.
- Mention « Non affilié à Mojang ni à Microsoft » sur toutes les pages du site.

## Maps
- Pas de map tierce pour l'instant. Les maps de départ sont générées par nous (graines contrôlées) et les éléments de base (plateformes, salles des coffres) sont construits par notre plugin.
- Toute map tierce ajoutée plus tard devra avoir une licence compatible avec un usage commercial, notée ici avec son lien et son auteur.

## Bibliothèques de développement
mineflayer, minecraft-protocol (MIT), discord.js (Apache-2.0), better-sqlite3 (MIT), TypeScript (Apache-2.0), JUnit 5 (EPL-2.0), Gradle (Apache-2.0). Les licences exactes seront revérifiées au moment de l'installation de chaque dépendance.
