// ─── Petit état persistant du bot (data/etat.json) ───────────────────────────
// Message de statut et catégories vocales créées, pour les retrouver après un redémarrage.
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export interface Vocaux { categorie: string; salons: Record<string, string>; cree: number }
export interface Etat { messageStatut: { salon: string; message: string } | null; vocaux: Record<string, Vocaux> }

export class Stockage {
  readonly fichier: string;
  etat: Etat;

  constructor(dossier: string) {
    mkdirSync(dossier, { recursive: true });
    this.fichier = join(dossier, 'etat.json');
    this.etat = { messageStatut: null, vocaux: {} };
    if (existsSync(this.fichier)) {
      try {
        const e = JSON.parse(readFileSync(this.fichier, 'utf8'));
        this.etat = { messageStatut: e.messageStatut ?? null, vocaux: e.vocaux ?? {} };
      } catch (err) {
        console.error('[stockage] etat.json illisible, repart de zéro :', (err as Error).message);
      }
    }
  }

  sauver(): void {
    const tmp = this.fichier + '.tmp';
    writeFileSync(tmp, JSON.stringify(this.etat, null, 2));
    renameSync(tmp, this.fichier);
  }
}
