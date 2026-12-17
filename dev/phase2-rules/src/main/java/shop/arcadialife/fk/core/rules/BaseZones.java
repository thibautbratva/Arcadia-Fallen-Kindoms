package shop.arcadialife.fk.core.rules;

import java.util.*;

/** Protection des bases par monde et colonne de blocs. Distances de Chebyshev inclusives. */
public final class BaseZones {
    public enum Action { BUILD, BREAK, TNT, VEHICLE }
    public static final class Base {
        public final String world;
        public final int x, y, z, radius;

        public Base(String world, int x, int y, int z, int radius) {
            if (world == null || world.trim().isEmpty() || radius < 1)
                throw new IllegalArgumentException("Base incorrecte");
            this.world = world; this.x = x; this.y = y; this.z = z; this.radius = radius;
        }
        private long distance(int px, int pz) {
            return Math.max(Math.abs((long)x - px), Math.abs((long)z - pz));
        }
    }

    private final Match match;
    private final boolean allowTnt;
    private final int buffer;
    private final Map<String,Base> bases = new TreeMap<>();

    public BaseZones(Match match, boolean allowTnt, int vehicleBuffer, Map<String,Base> bases) {
        if (match == null || bases == null || vehicleBuffer < 0 ||
            !match.teams().equals(bases.keySet()))
            throw new IllegalArgumentException("Une base distincte par équipe est nécessaire");
        this.match = match; this.allowTnt = allowTnt; this.buffer = vehicleBuffer;
        for (Map.Entry<String,Base> e : bases.entrySet()) {
            Base b = e.getValue();
            if (b == null) throw new IllegalArgumentException("Base manquante");
            for (Base other : this.bases.values())
                if (b.world.equals(other.world) && other.distance(b.x,b.z)
                        <= (long)b.radius + other.radius + buffer)
                    throw new IllegalArgumentException("Bases trop proches");
            this.bases.put(e.getKey(), b);
        }
    }

    public boolean canChange(UUID player, String world, int x, int z, Action action) {
        if (!match.canPlay(player) || world == null || world.trim().isEmpty() || action == null)
            return false;
        for (Map.Entry<String,Base> e : bases.entrySet()) {
            Base b = e.getValue();
            if (!b.world.equals(world) || e.getKey().equals(match.team(player))) continue;
            long bound = (long)b.radius + (action == Action.VEHICLE ? buffer : 0);
            if (b.distance(x,z) <= bound) return action == Action.TNT && allowTnt && match.assault();
        }
        return true;
    }

    /** Autel : 3 x 3 blocs et 3 niveaux, du sol à la tête. */
    public String altar(String world, int x, int y, int z) {
        for (Map.Entry<String,Base> e : bases.entrySet()) {
            Base b = e.getValue();
            if (b.world.equals(world) && b.distance(x,z) <= 1 && y >= b.y && (long)y-b.y <= 2)
                return e.getKey();
        }
        return null;
    }
}