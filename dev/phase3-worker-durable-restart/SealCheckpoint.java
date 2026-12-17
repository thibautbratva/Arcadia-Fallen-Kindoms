import java.nio.file.*;
import java.util.UUID;
import shop.arcadialife.fk.core.config.GameConfig;
import shop.arcadialife.fk.core.pause.PauseStore;

/** Test fixture only. Call after Paper exit and independent manifest verification. */
public final class SealCheckpoint {
    public static void main(String[] args) throws Exception {
        if (args.length != 7 || !"--test-only".equals(args[0])) throw new IllegalArgumentException("Expected --test-only <config> <pending checkpoint dir> <fresh sealed dir> <verified hash>");
        Path config = Path.of(args[1]).toAbsolutePath().normalize();
        Path pending = Path.of(args[2]).toAbsolutePath().normalize();
        Path sealed = Path.of(args[3]).toAbsolutePath().normalize();
        Path owner = config.getParent().getParent();
        if(!owner.getParent().getFileName().toString().equals("build"))throw new IllegalArgumentException("Expected private build root");
        owner=owner.getParent().getParent();
        if (!owner.getFileName().toString().equals("phase3-worker-durable-restart") ||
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
        UUID id = UUID.fromString(args[5]);
        long generation=Long.parseLong(args[6]); if(generation<=0)throw new IllegalArgumentException("generation");
        PauseStore.State state = new PauseStore(pending).load(g, new PauseStore.Receipt(id,generation,placeholder));
        Files.createDirectory(sealed);
        PauseStore store = new PauseStore(sealed);
        PauseStore.Receipt expected = new PauseStore.Receipt(id,generation,actual);
        PauseStore.WriteResult written = store.save(expected,state);
        PauseStore.State result = store.load(g,expected);
        if (!written.created || result.elapsedSeconds != state.elapsedSeconds ||
            result.statsSequence != state.statsSequence || !result.statsJson.equals(state.statsJson) ||
            !result.roster.equals(state.roster) || !result.scores.equals(state.scores)) {
            throw new IllegalStateException("Logical checkpoint changed");
        }
        System.out.println("FK_COMBINED_SEALED worldSha256="+actual+" generation="+generation);
    }
}