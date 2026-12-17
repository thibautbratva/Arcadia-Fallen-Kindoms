# Point d’entrée de dispatch legacy
createWindowsLegacyDispatch (legacy-dispatch.mjs) compose le superviseur de staging, le module d’archive et la gestion des JVM locales sur la 141. Le service injecte sa queue SQLite, son repository, ses profils et sa configuration, le chemin Java 8 et celui du cache Panda approuvé. Les empreintes du candidat de reprise, de Panda et de son cache sont vérifiées.

Le superviseur ne lance que les commandes Java fermées, avec reprise protégée par génération et contrôle de processus. La sonde exige à la fois le bind local, le PID propriétaire selon Windows, la réponse Minecraft au protocole natif et l’annonce du plugin sur stdout du processus retenu. Le lanceur n’adopte pas un PID inconnu après un crash du superviseur. Une telle situation doit être traitée par l’opérateur, sans nouvel essai automatique de restauration ni arrêt d’un PID non possédé.

Recettes vérifiées :
- worker-proof-axAGqS/worker-receipt.json : vraie reprise 1.8.9 et 1.7.10, clients synthétiques et inventaire, monde et horloge restaurés, relecture SQLite à froid.
- node --test legacy-port.test.mjs : vrai ArcadiaSlotPort avec processus témoin simulé, scelleur Java 8, trois dimensions et refus d’archiver après un arrêt forcé ; 2 tests sur 2.
- node owned-child-smoke.mjs --isolated : vrai JVM Panda en boucle locale, contrôle du propriétaire, réponse protocole 47 et arrêt propre ; reçu owned-smoke-i8ygyA/owner-smoke.json.
- Composed tests: 1.8.9 and 1.7.10 PASS on Lisiere with three synthetic clients, generation 2 -> 3. See release-proof.sha256.json.

Le service de production n’est pas modifié. Le port de staging existant autorise uniquement ses dossiers recipe-* privés. Un déploiement demanderait un environnement de service autorisé et ses paramètres, une recette jointe du point composé et une validation humaine. Le mode mixte est hors de cette recette.
