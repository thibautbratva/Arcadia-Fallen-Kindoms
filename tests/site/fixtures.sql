-- Tables partagées existantes du site, recréées en version minimale pour les tests locaux.
CREATE TABLE IF NOT EXISTS admin_config (k VARCHAR(50) PRIMARY KEY, val TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS admin_logs (id INT AUTO_INCREMENT PRIMARY KEY, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, ip VARCHAR(45), action VARCHAR(100), status VARCHAR(20), details TEXT);
CREATE TABLE IF NOT EXISTS promotion (id INT AUTO_INCREMENT PRIMARY KEY, code VARCHAR(50) NOT NULL UNIQUE, rate INT NOT NULL DEFAULT 0,
  max_uses INT DEFAULT 0, used_count INT DEFAULT 0, creator_name VARCHAR(64) NULL, total_revenue_cents INT NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS commandes (id INT AUTO_INCREMENT PRIMARY KEY, id_steam VARCHAR(20) NOT NULL, id_discord VARCHAR(30) NULL, email VARCHAR(190) NULL,
  payment_intent VARCHAR(255) NULL, type_game VARCHAR(20) NULL, shop_id INT NULL, data TEXT, montant INT DEFAULT 0, montant_solde INT DEFAULT 0,
  montant_coins INT DEFAULT 0, payment_method VARCHAR(20) NULL, promo_code VARCHAR(50) NULL, statut VARCHAR(20) NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS dayz_shop_admin (shop_id INT, steam_id VARCHAR(20));
