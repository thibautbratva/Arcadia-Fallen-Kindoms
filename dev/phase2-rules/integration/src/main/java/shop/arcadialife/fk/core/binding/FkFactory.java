package shop.arcadialife.fk.core.binding;

import java.io.IOException;
import shop.arcadialife.fk.core.rules.Match;
import java.nio.file.Path;
import shop.arcadialife.fk.platform.GameBinding;
import shop.arcadialife.fk.core.config.GameConfig;

/** Fournisseur hors ligne. À enregistrer seulement dans le JAR de recette assemblé. */
public final class FkFactory implements GameBinding.Factory {
    @Override public FkBinding open(Path file, boolean legacy) throws IOException {
        return bind(GameConfig.read(file), legacy);
    }
    /** Le stockage doit d'abord contrôler l'empreinte config/monde et réserver la génération.
     * Une erreur laisse la liaison rejetée inaccessible. Jamais de reprise automatique en jeu. */
    public FkBinding bindPaused(GameConfig game, boolean legacy, Match.Checkpoint cp,
                                String originalSnapshot, long generation,
                                long consumedGenerationFloor, long durableSequenceFloor) {
        FkBinding result=bind(game,legacy);
        result.restore(cp, originalSnapshot, generation, consumedGenerationFloor, durableSequenceFloor);
        return result;
    }

    public FkBinding bind(GameConfig config, boolean legacy) {
        if (legacy ? !("1.8.9".equals(config.version) || "1.7.10".equals(config.version))
                   : !"26.3".equals(config.version))
            throw new IllegalArgumentException("La version de la partie ne correspond pas au serveur");
        return new FkBinding(config);
    }
}