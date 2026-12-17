package shop.arcadialife.fk.core.rules;

import java.util.*;

final class CheckpointChecks {
    private static final UUID H=new UUID(0,1), B=new UUID(0,2), C=new UUID(0,3), F=new UUID(0,4);
    private static int n;
    private static Match game(boolean paid) {
        Map<UUID,String> members=new HashMap<>();
        members.put(H,"red");members.put(B,"blue");members.put(C,"green");members.put(F,"green");
        return new Match(H,paid,3,40,1,1,2,2,2,members);
    }
    private static void ok(boolean b) {
        if(!b)throw new AssertionError("checkpoint #"+(n+1));
        n++;
    }
    private static void deny(Runnable r){
        try {r.run();} catch (IllegalStateException|IllegalArgumentException ex) {ok(true);return;}
        throw new AssertionError("invalid checkpoint accepted #"+(n+1));
    }
    static int run() {
        Match m=game(true);
        deny(m::checkpoint);
        m.assign(H,F,"red"); m.start(H); m.death(H,C,false);
        for(int i=0;i<3;i++)m.tick();
        m.occupy(H,"blue");m.tick();m.tick();
        m.occupy(C,"red");m.tick();
        ok(m.progress(C)==1 && m.isSpectator(B));
        deny(m::checkpoint);
        m.pause(H);
        Match.Checkpoint cp=m.checkpoint();
        ok(cp.state==Match.State.PAUSED && cp.elapsedSeconds==6 && cp.captures.size()==1);
        Match restored=game(true);restored.restore(cp);
        ok(restored.state()==Match.State.PAUSED && restored.isSpectator(B) && restored.progress(C)==0);
        ok(restored.score("red")==3 && restored.score("green")==1 && restored.captures().size()==1);
        ok(restored.team(F).equals("red"));
        deny(()->restored.restore(cp));
        deny(()->game(false).restore(cp));
        restored.tick();ok(restored.elapsedSeconds()==6 && !restored.resume(C));
        ok(restored.resume(H));restored.occupy(C,"red"); restored.tick(); restored.tick();
        ok(restored.winner().equals("green") && restored.reason()==Match.Reason.CAPTURE);
        Match fresh=game(true);
        deny(()->fresh.restore(new Match.Checkpoint(Match.State.RUNNING,6,cp.roster,cp.eliminated,cp.scores,cp.captures)));
        deny(()->fresh.restore(new Match.Checkpoint(cp.state,40,cp.roster,cp.eliminated,cp.scores,cp.captures)));
        Map<UUID,String> roster=new HashMap<>(cp.roster);roster.remove(H);
        deny(()->fresh.restore(new Match.Checkpoint(cp.state,6,roster,cp.eliminated,cp.scores,cp.captures)));
        deny(()->fresh.restore(new Match.Checkpoint(cp.state,6,cp.roster,Collections.emptySet(),cp.scores,cp.captures)));
        Map<String,Integer> scores=new HashMap<>(cp.scores); scores.put("red",2);
        deny(()->fresh.restore(new Match.Checkpoint(cp.state,6,cp.roster,cp.eliminated,scores,cp.captures)));
        List<Match.Capture> taken=new ArrayList<>(cp.captures);taken.add(taken.get(0));
        deny(()->fresh.restore(new Match.Checkpoint(cp.state,6,cp.roster,cp.eliminated,cp.scores,taken)));
        taken.clear();taken.add(new Match.Capture(H,"red","blue",1));
        deny(()->fresh.restore(new Match.Checkpoint(cp.state,6,cp.roster,cp.eliminated,cp.scores,taken)));
        ok(fresh.state()==Match.State.WAITING && fresh.score("red")==0 && fresh.team(F).equals("green"));
        return n;
    }
}