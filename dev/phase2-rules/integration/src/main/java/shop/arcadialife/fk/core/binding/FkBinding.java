package shop.arcadialife.fk.core.binding;

import java.util.*;
import shop.arcadialife.fk.core.config.GameConfig;
import shop.arcadialife.fk.core.rules.BaseZones;
import shop.arcadialife.fk.core.rules.Match;
import shop.arcadialife.fk.core.stats.StatsBook;
import shop.arcadialife.fk.platform.GameBinding;

/** Liaison Java pure, sans entrée-sortie lors d'un événement du jeu. */
public final class FkBinding implements GameBinding {
    private final GameConfig game;
    private final Match match;
    private final BaseZones zones;
    private final Set<UUID> online = new HashSet<>();
    private final Map<UUID,String> onAltar = new HashMap<>();
    private StatsBook stats;
    private boolean closed;

    FkBinding(GameConfig g) {
        this.game = g;
        match = new Match(g.host, g.paid, g.daySeconds, g.maxSeconds, g.pvpDay, g.netherDay,
                g.assaultDay, g.endDay, g.captureSeconds, g.roster);
        Map<String,BaseZones.Base> map = new HashMap<>();
        for (GameConfig.Team t : g.teams.values())
            map.put(t.id, new BaseZones.Base(t.world, t.x, t.y, t.z, t.radius));
        zones = new BaseZones(match, g.allowTnt, g.vehicleBuffer, map);
    }

    public String stateName() { return match.state().name(); }
    public String winnerTeam() { return match.winner(); }
    public String finishReason() { return match.reason()==null ? null : match.reason().name(); }
    public int day() { return match.day(); }
    public String phaseName() { return match.phase().name(); }

    public int remainingSeconds() { return match.remainingSeconds(); }
    public int elapsedSeconds() { return match.elapsedSeconds(); }
    public Set<String> teamIds() { return match.teams(); }
    public String teamId(UUID actor) { return match.team(actor); }
    public boolean teamActive(String id) { return match.active(id); }
    public int teamScore(String id) { return id == null ? 0 : match.score(id); }
    public String teamName(String id) {
        GameConfig.Team t = id == null ? null : game.teams.get(id);
        return t == null ? null : t.name;
    }
    public String teamColor(String id) {
        GameConfig.Team t = id == null ? null : game.teams.get(id);
        return t == null ? null : t.color;
    }

    public boolean mode17() { return game.mode17; }
    public boolean isSpectator(UUID actor) { return !closed && match.isSpectator(actor); }
    public boolean canDamage(UUID a, UUID victim) {
        return !closed && (a == null ? match.canPlay(victim) : match.canPvp(a, victim));
    }

    public boolean canChange(UUID player, Point at, Action action, String material) {
        if (closed || at == null || action == null || material == null || material.isEmpty()) return false;
        BaseZones.Action change;
        switch (action) {
            case VEHICLE: change = BaseZones.Action.VEHICLE; break;
            case BREAK: change = BaseZones.Action.BREAK; break;
            case BUILD: change = "TNT".equals(material) ? BaseZones.Action.TNT : BaseZones.Action.BUILD; break;
            default: return false;
        }
        return zones.canChange(player, at.world, at.x, at.z, change);
    }

    public boolean canTravel(UUID actor, Point origin, Point destination) {
        if (closed || !match.canPlay(actor) || origin == null || destination == null) return false;
        if ("NORMAL".equals(destination.environment)) return game.world.equals(destination.world);
        if ("NETHER".equals(destination.environment)) return match.nether();
        return "THE_END".equals(destination.environment) && match.end();
    }

    public boolean command(UUID actor, Command cmd, UUID target, String team) {
        if (closed || cmd == null) return false;
        switch (cmd) {
            case START:
                if (!match.start(actor)) return false;
                stats = new StatsBook(game, match.roster());
                return true;
            case STOP: return match.stop(actor);
            case PAUSE: return match.pause(actor);
            case RESUME: return match.resume(actor);
            case KICK:
                if (!match.kick(actor, target)) return false;
                leave(target); return true;
            case ASSIGN: return match.assign(actor, target, team);
            default: return false;
        }
    }

    public void onDamage(UUID a, UUID victim, double hp) {
        if (a != null && canDamage(a, victim) && Double.isFinite(hp) && hp > 0) stats.damage(a, hp);
    }
    public void onBlock(UUID actor, Point at, Action action, String type) {
        if (!canChange(actor, at, action, type)) return;
        if (action == Action.BUILD) stats.place(actor);
        if (action == Action.BREAK)
            stats.breakBlock(actor, type.endsWith("_ORE") || "ANCIENT_DEBRIS".equals(type));
    }

    public void onDeath(UUID victim, UUID killer) {
        if (closed || !match.canPlay(victim)) return;
        // Aucun dernier coup valide : compter la mort mais n'attribuer aucun point.
        UUID credited = match.canPvp(killer, victim) ? killer : null;
        if (!match.death(victim, credited, false)) return;
        onAltar.remove(victim);
        stats.death(victim);
        if (credited != null) stats.kill(credited);
    }

    public void position(UUID actor, Point at) {
        if (closed) return;
        if (at == null || match.team(actor) == null) { leave(actor); return; }
        online.add(actor);
        String altar = zones.altar(at.world, at.x, at.y, at.z);
        if (altar == null || altar.equals(match.team(actor))) {
            onAltar.remove(actor);
            match.leave(actor);
        } else if (!altar.equals(onAltar.put(actor, altar))) {
            match.leave(actor);
        }
    }
    public void leave(UUID actor) {
        onAltar.remove(actor);
        online.remove(actor);
        match.leave(actor);
    }

    public void tick() {
        if (closed || match.state() != Match.State.RUNNING) return;
        for (UUID actor : online) if (match.canPlay(actor)) stats.play(actor,1);
        int start = match.captures().size();
        match.tick();
        List<Match.Capture> list = match.captures();
        int last = -1;
        if (match.reason() == Match.Reason.CAPTURE && match.winner() != null) {
            for (int i = start; i < list.size(); i++)
                if (list.get(i).attacker.equals(match.winner())) last = i;
        }
        for (int i = start; i < list.size(); i++) stats.assault(list.get(i).player, i == last);
        // Créditer uniquement les secondes complètes : une première position
        // observée juste avant ce tick ne compte pas encore.
        if (match.assault())
            for (Map.Entry<UUID,String> e : onAltar.entrySet()) match.occupy(e.getKey(),e.getValue());
    }

    public Match.Checkpoint checkpoint() {
        if (closed) throw new IllegalStateException("Partie fermée");
        return match.checkpoint();
    }

    /** Utilisé uniquement sur la liaison neuve et non publiée de FkFactory.bindPaused(). */
    void restore(Match.Checkpoint cp, String originalSnapshot, long generation,
                 long consumedGenerationFloor, long durableSequenceFloor) {
        if (closed || match.state()!=Match.State.WAITING || cp==null)
            throw new IllegalStateException("Reprise indisponible");
        match.restore(cp);
        StatsBook restored = StatsBook.restore(game, cp.roster, originalSnapshot,
                cp.elapsedSeconds, generation, consumedGenerationFloor, durableSequenceFloor);
        Map<UUID,Integer> captures = new HashMap<>();
        for (Match.Capture c : cp.captures)
            captures.put(c.player, captures.getOrDefault(c.player, 0) + 1);
        Map<String,Integer> expected = new HashMap<>();
        for (String id : cp.scores.keySet()) expected.put(id, 0);
        long kills=0, deaths=0;
        for (Map.Entry<UUID,String> row : cp.roster.entrySet()) {
            UUID actor=row.getKey();
            String id=row.getValue();
            if (restored.assaults(actor)!=captures.getOrDefault(actor,0))
                throw new IllegalArgumentException("Historique des prises incompatible");
            kills=Math.addExact(kills, restored.kills(actor));
            deaths=Math.addExact(deaths, restored.deaths(actor));
            long points=Math.min(Integer.MAX_VALUE, restored.kills(actor))*Match.KILL_POINTS
                      + restored.assaults(actor)*Match.CAPTURE_POINTS;
            expected.put(id, (int)Math.min(Integer.MAX_VALUE, expected.get(id)+points));
        }
        if (kills > deaths || !expected.equals(cp.scores))
            throw new IllegalArgumentException("Les points ne correspondent pas aux statistiques");
        stats=restored;
    }

    public String snapshot(long sequence) {
        if (stats == null) throw new IllegalStateException("Partie non démarrée");
        return stats.snapshot(sequence, match.state()==Match.State.FINISHED, match.winner());
    }
    public void close() {
        closed = true;
        online.clear();
        onAltar.clear();
    }
}