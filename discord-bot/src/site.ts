// ─── Client de l'API du site (api/bot.php) ───────────────────────────────────
// Le bot ne parle qu'au site : mêmes règles que l'espace joueur, aucun port ouvert sur la machine.

export class ErreurSite extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface Joueur { id: string; nom: string; avatar?: string | null }

export type Corps = Record<string, unknown>;

export class Site {
  readonly url: string;
  readonly #jeton: string;
  readonly #delai: number;

  constructor(url: string, jeton: string, delaiMs = 10000) {
    this.url = url.replace(/\/+$/, '');
    this.#jeton = jeton;
    this.#delai = delaiMs;
  }

  async appel<T = any>(corps: Corps): Promise<T> {
    let r: Response;
    try {
      r = await fetch(this.url + '/api/bot.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + this.#jeton, 'User-Agent': 'ArcadiaFK-Bot/1.0' },
        body: JSON.stringify(corps),
        signal: AbortSignal.timeout(this.#delai),
      });
    } catch {
      throw new ErreurSite('Le site Arcadia ne répond pas pour le moment. Réessaie dans un instant.', 0);
    }
    let data: any = null;
    try { data = await r.json(); } catch { /* réponse non JSON */ }
    if (!r.ok) {
      const msg = r.status === 401 ? 'Le bot n\'est pas autorisé par le site (jeton machine).' : (data?.error ?? `Erreur du site (${r.status}).`);
      throw new ErreurSite(String(msg), r.status);
    }
    return data as T;
  }

  // Opération joueur : le site crée le compte au besoin, à partir de l'identité Discord vérifiée par Discord.
  joueur<T = any>(op: string, j: Joueur, extra: Corps = {}): Promise<T> {
    return this.appel<T>({ ...extra, op, discord_id: j.id, discord_name: j.nom, ...(j.avatar ? { avatar: j.avatar } : {}) });
  }

  // Opération staff : le rôle a été vérifié par le bot avant l'appel.
  staff<T = any>(op: string, j: Joueur, extra: Corps = {}): Promise<T> {
    return this.appel<T>({ ...extra, op, discord_id: j.id, staff: true });
  }
}
