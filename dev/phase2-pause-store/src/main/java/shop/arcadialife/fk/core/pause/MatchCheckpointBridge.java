package shop.arcadialife.fk.core.pause;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import shop.arcadialife.fk.core.config.GameConfig;
import shop.arcadialife.fk.core.rules.Match;
import shop.arcadialife.fk.core.stats.StatsBook;
import shop.arcadialife.fk.core.pause.PauseStore.State;

/** Projection for the pure Phase 2 rules engine; never opens or resumes a server. */
public final class MatchCheckpointBridge {
    private MatchCheckpointBridge() {}

    public static State capture(GameConfig config,Match sameMatch,String statsJson) {
        Match.Checkpoint cp=sameMatch.checkpoint();
        if (cp.state!=Match.State.PAUSED) throw new IllegalArgumentException("Match must be paused");
        List<PauseStore.Capture> history=new ArrayList<>();
        for (Match.Capture c : cp.captures)
            history.add(new PauseStore.Capture(c.player,c.attacker,c.target,c.second));
        return State.create(config,cp.elapsedSeconds,cp.roster,cp.eliminated,cp.scores,history,statsJson);
    }

    /** Restore onto a new PAUSED engine, using the matching validated game.json. */
    public static Match newPausedMatch(GameConfig game,State checked) {
        State verified=State.create(game,checked.elapsedSeconds,checked.roster,checked.eliminated,
                checked.scores,checked.captures,checked.statsJson);
        if (!verified.configSha256.equals(checked.configSha256))
            throw new IllegalArgumentException("Checkpoint configuration changed");
        List<Match.Capture> captures=new ArrayList<>();
        for (PauseStore.Capture c : checked.captures)
            captures.add(new Match.Capture(c.player,c.attacker,c.target,c.second));
        Match rebuilt=new Match(game.host,game.paid,game.daySeconds,game.maxSeconds,game.pvpDay,
                game.netherDay,game.assaultDay,game.endDay,game.captureSeconds,game.roster);
        rebuilt.restore(new Match.Checkpoint(Match.State.PAUSED,checked.elapsedSeconds,checked.roster,
                checked.eliminated,checked.scores,captures));
        return rebuilt;
    }

    public static final class Restored {
        public final Match match;
        public final StatsBook stats;
        public final State checkpoint;
        private Restored(Match match,StatsBook stats,State checkpoint) {
            this.match=match; this.stats=stats; this.checkpoint=checkpoint;
        }
    }

    /**
     * Caller supplies trusted manifest plus durable registry floors acquired under a resume lease.
     * No partial references are exposed; the returned engine is still paused.
     */
    public static Restored restore(PauseStore store,GameConfig game,PauseStore.Receipt expected,
                                   long consumedGenerationFloor,long durableSequenceFloor) throws IOException {
        State state=store.load(game,expected);
        StatsBook stats=StatsBook.restore(game,state.roster,state.statsJson,state.elapsedSeconds,
                expected.generation,consumedGenerationFloor,durableSequenceFloor);
        return new Restored(newPausedMatch(game,state),stats,state);
    }
}