package shop.arcadialife.fk.platform;
import java.util.UUID;

/**
 * Java 8 domain boundary. Called on the Bukkit game thread, never via network I/O.
 * All can* checks are side-effect-free. Notifications only after uncancelled events.
 * No global operator permissions: command must enforce host identity and lifecycle.
 */
public interface GameBinding extends AutoCloseable {
    enum Action { BUILD, BREAK, VEHICLE }
    enum Command { START, PAUSE, RESUME, STOP, KICK, ASSIGN }
    final class Point {
        public final String world, environment;
        public final int x, y, z;
        public Point(String world, String environment, int x, int y, int z) {
            this.world=world; this.environment=environment; this.x=x; this.y=y; this.z=z;
        }
    }
    boolean canDamage(UUID attackerOrNull, UUID victim);
    boolean canChange(UUID player, Point point, Action action, String material);
    boolean canTravel(UUID player, Point origin, Point destination);
    boolean command(UUID actor, Command command, UUID targetOrNull, String teamOrNull);
    void onDamage(UUID attackerOrNull, UUID victim, double finalHealthPoints);
    void onBlock(UUID player, Point position, Action action, String material);
    void onDeath(UUID victim, UUID killerOrNull);
    void position(UUID actor, Point point);
    void leave(UUID actor);
    default boolean isSpectator(UUID actor) { return false; }
    default boolean mode17() { return false; }
    default String stateName() { return "UNKNOWN"; }
    default String winnerTeam() { return null; }
    default String finishReason() { return null; }
    default int day() { return 0; }
    default String phaseName() { return "UNKNOWN"; }
    default int remainingSeconds() { return 0; }
    default int elapsedSeconds() { return 0; }
    default java.util.Set<String> teamIds() { return java.util.Collections.emptySet(); }
    default String teamId(UUID actor) { return null; }
    default boolean teamActive(String id) { return false; }
    default int teamScore(String id) { return 0; }
    default String teamName(String id) { return null; }
    default String teamColor(String id) { return null; }
    void tick(); // once per 20 game ticks
    void close();

    // A single trusted provider is to be bundled with an assembled slot plugin.
    // It must reject missing/invalid game.json, wrong platform and untrusted roster.
    interface Factory { GameBinding open(java.nio.file.Path config, boolean legacy) throws Exception; }
}
