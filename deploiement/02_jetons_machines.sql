-- Arcadia FK : jetons des machines autorisées à parler au site.
-- Seules les EMPREINTES SHA-256 sont ici ; les jetons sont dans C:\MinecraftFK\secrets\ sur la machine de jeu.
-- À exécuter dans phpMyAdmin APRÈS minecraft/sql/install.sql. Relancer ce fichier ne crée pas de doublon.
INSERT IGNORE INTO arcadia_mc_server (nom, role, token_hash) VALUES
    ('Machine de jeu (orchestrateur)', 'orchestrateur', '7cb629fbbae880a15854d0e14278d411897917547d1eb10ebc5419080985674b'),
    ('Bot Discord', 'bot', '4b1a776454bcb9fc3bd78e99b4fc7a86bc2434990eb4c81244f3d070126178c6');
