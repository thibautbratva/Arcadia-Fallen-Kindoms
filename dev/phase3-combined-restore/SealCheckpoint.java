import java.nio.file.*;
import java.util.UUID;
import shop.arcadialife.fk.core.config.GameConfig;
import shop.arcadialife.fk.core.pause.PauseStore;

/** Test fixture only. Call after Paper exit and independent manifest verification. */
public final class SealCheckpoint {
    public static void main(String[] args) throws Exception {
        if (args.length != 5 || !"--test-only".equals(args[0])) throw new IllegalArgumentException("Expected --test-only <config> <pending checkpoint dir> <fresh sealed dir> <verified hash>");
        Path config = Path.of(args[1]).toAbsolutePath().normalize();
        Path pending = Path.of(args[2]).toAbsolutePath().normalize();
        Path sealed = Path.of(args[3]).toAbsolutePath().normalize();
        Path owner = config.getParent().getParent().getParent();
        if (!owner.getFileName().toString().equals("phase3-combined-restore") ||
            !pending.startsWith(owner) || !sealed.startsWith(owner) ||
            pending.startsWith(sealed) || sealed.startsWith(pending) ||
            !pending.toRealPath().equals(pending) ||
            !sealed.getParent().toRealPath().equals(sealed.getParent())) {
            throw new IllegalArgumentException("Outside isolated fixture or unsafe path");
        }
        String placeholder = "a".repeat(64), actual = args[4];
        if (!actual.matches("[a-f0-9]{64}") || actual.equals(placeholder)) throw new IllegalArgumentException("Expected a verified real world digest");
        GameConfig g = GameConfig.read(config);
        if (!g.paid || !"FK7KQ2".equals(g.gameCode) || !"26.3".equals(g.version)) throw new IllegalArgumentException("Not the synthetic paid match");
        UUID id = UUID.fromString("de212aeb-b342-45ba-a40b-8b5a56fc9757");
        PauseStore.State state = new PauseStore(pending).load(g, new PauseStore.Receipt(id,5,placeholder));
        Files.createDirectory(sealed);
        PauseStore store = new PauseStore(sealed);
        PauseStore.Receipt expected = new PauseStore.Receipt(id,5,actual);
        PauseStore.WriteResult written = store.save(expected,state);
        PauseStore.State result = store.load(g,expected);
        if (!written.created || result.elapsedSeconds != state.elapsedSeconds ||
            result.statsSequence != state.statsSequence || !result.statsJson.equals(state.statsJson) ||
            !result.roster.equals(state.roster) || !result.scores.equals(state.scores)) {
            throw new IllegalStateException("Logical checkpoint changed");
        }
        System.out.println("FK_COMBINED_SEALED worldSha256="+actual+" generation=5");
    }
}