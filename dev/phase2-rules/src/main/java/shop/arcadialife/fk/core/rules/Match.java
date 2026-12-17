package shop.arcadialife.fk.core.rules;

import java.util.*;

/**
 * Partie FK sur le fil de jeu. Aucun accès serveur, réseau, horloge murale ou paiement.
 * Un tick = une seconde écoulée : annoncer les changements d'état depuis l'adaptateur.
 */
public final class Match {
    public static final int KILL_POINTS = 1, CAPTURE_POINTS = 3;
    public enum State { WAITING, RUNNING, PAUSED, FINISHED }
    public enum Reason { CAPTURE, ELIMINATION, TIME, STOP }
    public enum Phase { PREPARATION, PVP, NETHER, ASSAULT, END }

    public static final class Capture {
        public final UUID player;
        public final String attacker, target;
        public final int second;
        public Capture(UUID p, String team, String victim, int at) {
            player = p; attacker = team; target = victim; second = at;
        }
    }

    /** Projection immuable : le stockage vérifie séparément l'identité de la config et du monde. */
    public static final class Checkpoint {
        public final State state;
        public final int elapsedSeconds;
        public final Map<UUID,String> roster;
        public final Set<UUID> eliminated;
        public final Map<String,Integer> scores;
        public final List<Capture> captures;

        public Checkpoint(State state, int elapsedSeconds, Map<UUID,String> roster,
                          Set<UUID> eliminated, Map<String,Integer> scores, List<Capture> captures) {
            if (state == null || roster == null || eliminated == null || scores == null || captures == null)
                throw new IllegalArgumentException("Projection incomplète");
            this.state = state;
            this.elapsedSeconds = elapsedSeconds;
            this.roster = Collections.unmodifiableMap(new LinkedHashMap<>(roster));
            this.eliminated = Collections.unmodifiableSet(new LinkedHashSet<>(eliminated));
            this.scores = Collections.unmodifiableMap(new LinkedHashMap<>(scores));
            this.captures = Collections.unmodifiableList(new ArrayList<>(captures));
        }
    }

    public Checkpoint checkpoint() {
        if (!paid || state != State.PAUSED) throw new IllegalStateException("Pause requise");
        return new Checkpoint(state, elapsed, members, eliminated, scores, captures);
    }

    /** À appeler sur une nouvelle partie issue de la même configuration validée.
     * Aucune occupation n'est reportée : constater à nouveau les positions côté serveur. */
    public void restore(Checkpoint cp) {
        if (!paid || state != State.WAITING) throw new IllegalStateException("Reprise indisponible");
        if (cp == null || cp.state != State.PAUSED || cp.elapsedSeconds < 0 || cp.elapsedSeconds >= maxSeconds)
            throw new IllegalArgumentException("État ou horloge incorrect");
        if (!cp.roster.containsKey(host) || !members.keySet().containsAll(cp.roster.keySet())
                || !cp.roster.keySet().containsAll(cp.eliminated)
                || !scores.keySet().equals(cp.scores.keySet())
                || !scores.keySet().equals(new HashSet<>(cp.roster.values())))
            throw new IllegalArgumentException("Effectif incohérent");
        Set<String> survivors = new HashSet<>();
        for (Map.Entry<UUID,String> e : cp.roster.entrySet())
            if (!cp.eliminated.contains(e.getKey())) survivors.add(e.getValue());
        if (survivors.size() < 2) throw new IllegalArgumentException("Partie déjà terminée");
        for (Integer score : cp.scores.values())
            if (score == null || score < 0) throw new IllegalArgumentException("Score invalide");

        long first = (long)(assaultDay - 1) * daySeconds + captureSeconds;
        int previous = 0;
        Map<String,Integer> lost = new HashMap<>(), awarded = new HashMap<>();
        Map<UUID,Integer> used = new HashMap<>();
        for (Capture c : cp.captures) {
            if (c == null || c.player == null || c.attacker == null || c.target == null
                    || !c.attacker.equals(cp.roster.get(c.player)) || c.attacker.equals(c.target)
                    || !scores.containsKey(c.target) || survivors.contains(c.target)
                    || c.second < first || c.second > cp.elapsedSeconds || c.second < previous
                    || lost.containsKey(c.target) || lost.getOrDefault(c.attacker,Integer.MAX_VALUE) < c.second
                    || c.second - used.getOrDefault(c.player,0) < captureSeconds)
                throw new IllegalArgumentException("Historique invalide");
            previous = c.second;
            lost.put(c.target, c.second);
            used.put(c.player, c.second);
            int minimum = awarded.getOrDefault(c.attacker,0) + CAPTURE_POINTS;
            if (minimum > cp.scores.get(c.attacker)) throw new IllegalArgumentException("Score insuffisant");
            awarded.put(c.attacker, minimum);
        }
        // Écriture atomique après validation de toutes les collections défensives.
        members.clear(); members.putAll(cp.roster);
        scores.putAll(cp.scores);
        eliminated.addAll(cp.eliminated);
        captures.addAll(cp.captures);
        holding.clear();
        elapsed = cp.elapsedSeconds;
        state = State.PAUSED;
    }

    private static final class Attempt {
        final String target;
        int progress;
        Attempt(String t) { target = t; }
    }

    private final UUID host;
    private final boolean paid;
    private final int daySeconds, maxSeconds, pvpDay, netherDay, assaultDay, endDay, captureSeconds;
    private final Map<UUID,String> members = new LinkedHashMap<>();
    private final Map<String,Integer> scores = new TreeMap<>();
    private final Set<UUID> eliminated = new HashSet<>();
    private final Map<UUID,Attempt> holding = new TreeMap<>();
    private final List<Capture> captures = new ArrayList<>();
    private State state = State.WAITING;
    private Reason reason;
    private String winner;
    private int elapsed;

    public Match(UUID host, boolean paid, int daySeconds, int maxSeconds, int pvpDay,
                 int netherDay, int assaultDay, int endDay, int captureSeconds,
                 Map<UUID,String> roster) {
        if (host == null || roster == null || !roster.containsKey(host))
            throw new IllegalArgumentException("Hôte absent");
        if (daySeconds < 1 || maxSeconds < 1 || captureSeconds < 1 || pvpDay < 1 ||
            pvpDay > netherDay || netherDay > assaultDay || assaultDay > endDay)
            throw new IllegalArgumentException("Durées ou calendrier invalides");
        this.host = host; this.paid = paid;
        this.daySeconds = daySeconds; this.maxSeconds = maxSeconds;
        this.pvpDay = pvpDay; this.netherDay = netherDay;
        this.assaultDay = assaultDay; this.endDay = endDay;
        this.captureSeconds = captureSeconds;
        for (Map.Entry<UUID,String> entry : roster.entrySet()) {
            String id = entry.getValue();
            if (entry.getKey()==null || id==null || id.trim().isEmpty())
                throw new IllegalArgumentException("Attribution invalide");
            members.put(entry.getKey(), id);
            scores.put(id, 0);
        }
        if (scores.size() < 2 || scores.size() > 4)
            throw new IllegalArgumentException("La partie requiert 2 à 4 équipes");
    }

    public boolean kick(UUID actor, UUID target) {
        return state == State.WAITING && host.equals(actor) && !host.equals(target)
                && members.remove(target) != null;
    }
    public boolean assign(UUID actor, UUID target, String id) {
        if (state != State.WAITING || !host.equals(actor) || !members.containsKey(target)
                || id == null || !scores.containsKey(id)) return false;
        members.put(target, id);
        return true;
    }
    public boolean start(UUID actor) {
        if (state != State.WAITING || !host.equals(actor)
                || !members.values().containsAll(scores.keySet())) return false;
        state = State.RUNNING;
        return true;
    }
    public boolean pause(UUID actor) {
        if (!paid || state != State.RUNNING || !host.equals(actor)) return false;
        state = State.PAUSED;
        return true;
    }
    public boolean resume(UUID actor) {
        if (state != State.PAUSED || !host.equals(actor)) return false;
        state = State.RUNNING;
        return true;
    }
    public boolean stop(UUID actor) {
        if (!host.equals(actor) || (state != State.RUNNING && state != State.PAUSED)) return false;
        finish(Reason.STOP, null);
        return true;
    }

    public State state() { return state; }
    public Reason reason() { return reason; }
    public String winner() { return winner; }
    public int elapsedSeconds() { return elapsed; }
    public int remainingSeconds() { return maxSeconds - elapsed; }
    public int day() { return 1 + Math.min(elapsed, maxSeconds - 1) / daySeconds; }
    public boolean pvp() { return state == State.RUNNING && day() >= pvpDay; }
    public boolean nether() { return state == State.RUNNING && day() >= netherDay; }
    public boolean assault() { return state == State.RUNNING && day() >= assaultDay; }
    public boolean end() { return state == State.RUNNING && day() >= endDay; }
    public Phase phase() {
        int d = day();
        return d >= endDay ? Phase.END : d >= assaultDay ? Phase.ASSAULT :
               d >= netherDay ? Phase.NETHER : d >= pvpDay ? Phase.PVP : Phase.PREPARATION;
    }

    public String team(UUID player) { return members.get(player); }
    public Set<String> teams() { return Collections.unmodifiableSet(scores.keySet()); }
    public Map<UUID,String> roster() { return Collections.unmodifiableMap(new LinkedHashMap<>(members)); }
    public int score(String id) { return scores.getOrDefault(id, 0); }
    public List<Capture> captures() { return Collections.unmodifiableList(new ArrayList<>(captures)); }
    public boolean isSpectator(UUID player) { return eliminated.contains(player); }
    public boolean canPlay(UUID player) {
        return state == State.RUNNING && members.containsKey(player) && !eliminated.contains(player);
    }
    public boolean canPvp(UUID actor, UUID target) {
        return pvp() && canPlay(actor) && canPlay(target) && !team(actor).equals(team(target));
    }
    public boolean active(String id) {
        for (Map.Entry<UUID,String> e : members.entrySet())
            if (e.getValue().equals(id) && !eliminated.contains(e.getKey())) return true;
        return false;
    }

    /** À appeler lors de chaque entrée/changement de zone. Sortie et déconnexion : leave(). */
    public boolean occupy(UUID player, String targetTeam) {
        if (!assault() || !canPlay(player) || !active(targetTeam) || team(player).equals(targetTeam)) {
            leave(player);
            return false;
        }
        Attempt old = holding.get(player);
        if (old == null || !targetTeam.equals(old.target)) holding.put(player, new Attempt(targetTeam));
        return true;
    }
    public void leave(UUID player) { if (player != null) holding.remove(player); }
    public int progress(UUID player) {
        Attempt a = player == null ? null : holding.get(player);
        return a == null ? 0 : a.progress;
    }
    /** killer == null pour une cause environnementale. permanent vient de la règle de vies. */
    public boolean death(UUID victim, UUID killer, boolean permanent) {
        if (!canPlay(victim) || (killer != null && !canPvp(killer,victim))) return false;
        leave(victim);
        if (killer != null) add(team(killer), KILL_POINTS);
        if (permanent) {
            eliminated.add(victim);
            prune();
            resolveSurvivors(Reason.ELIMINATION);
        }
        return true;
    }
    private void add(String team, int points) {
        scores.put(team, (int)Math.min(Integer.MAX_VALUE, (long)score(team) + points));
    }
    private void prune() {
        holding.entrySet().removeIf(e -> eliminated.contains(e.getKey()) || !active(e.getValue().target));
    }

    public void tick() {
        if (state != State.RUNNING) return;
        ++elapsed;
        // Calcul simultané de toutes les prises, avant d'éliminer qui que ce soit.
        // Si deux joueurs prennent le même autel au même instant : ordre UUID stable.
        Map<String,UUID> taken = new TreeMap<>();
        for (Map.Entry<UUID,Attempt> e : holding.entrySet()) {
            Attempt a = e.getValue();
            if (++a.progress >= captureSeconds) taken.putIfAbsent(a.target,e.getKey());
        }
        if (!taken.isEmpty()) {
            for (Map.Entry<String,UUID> e : taken.entrySet()) {
                UUID actor = e.getValue();
                captures.add(new Capture(actor, team(actor), e.getKey(), elapsed));
                add(team(actor), CAPTURE_POINTS);
            }
            for (Map.Entry<UUID,String> e : members.entrySet())
                if (taken.containsKey(e.getValue())) eliminated.add(e.getKey());
            prune();
            resolveSurvivors(Reason.CAPTURE);
        }
        if (state == State.RUNNING && elapsed == maxSeconds) {
            int best = -1;
            String top = null;
            for (String id : teams()) {
                if (!active(id)) continue;
                if (score(id) > best) { best = score(id); top = id; }
                else if (score(id) == best) top = null;
            }
            finish(Reason.TIME, top);
        }
    }
    private void resolveSurvivors(Reason cause) {
        String survivor = null;
        for (String id : teams()) {
            if (!active(id)) continue;
            if (survivor != null) return;
            survivor = id;
        }
        finish(cause, survivor);
    }
    private void finish(Reason cause, String champion) {
        state = State.FINISHED;
        reason = cause;
        winner = champion;
        holding.clear();
    }
}