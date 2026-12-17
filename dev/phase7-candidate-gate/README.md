# Arcadia FK - gate des candidats, machine 141

Lancer : node .\verify.mjs --verify-only.

Lecture seule des fichiers FK et des preuves locales. Le script ne lance ni serveur de jeu, ni JVM, et ne crée aucun paquet de distribution. Il vérifie quatre binaires (deux compilations identiques par plateforme), des noms d'entrées de recette interdits dans les JAR, trois reçus épinglés de capture par clients synthétiques, les preuves antérieures de sauvegarde/reprise Paper 26.3 et la préparation hors ligne de Lisière. L'inspection des noms complète le contrôle des hash ; ce n'est pas un audit exhaustif du bytecode.

Pas de mise en service. Les essais humains, la reprise durable native sur le legacy et le raccordement au flux normal restent distincts. Aucune modification du bot, du site ou des paiements.
