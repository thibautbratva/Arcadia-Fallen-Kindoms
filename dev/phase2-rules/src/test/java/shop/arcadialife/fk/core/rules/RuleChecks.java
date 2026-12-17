package shop.arcadialife.fk.core.rules;

import java.util.*;

public final class RuleChecks {
    private static int n;
    private static final UUID H = new UUID(0, 1), A = new UUID(0, 2), B = new UUID(0, 3),
            C = new UUID(0, 4), X = new UUID(0, 5);
    private static Map<UUID,String> roster(){
        Map<UUID,String> r=new LinkedHashMap<>();
        r.put(H,"red"); r.put(A,"red"); r.put(B,"blue"); r.put(C,"green");
        return r;
    }
    private static Match game(boolean paid) {
        return new Match(H, paid, 3, 18, 2, 3, 4, 5, 2, roster());
    }
    private static void ok(boolean v) {
        n++;
        if (!v) throw new AssertionError("case "+n);
    }
    private static void reject(Runnable r){
        try { r.run(); } catch(IllegalArgumentException ex) { ok(true); return; }
        throw new AssertionError("expected rejection after case "+n);
    }
    private static void ticks(Match m,int count){for(int i=0;i<count;i++)m.tick();}
    private static void lifecycle(){
        Match m=game(true);
        ok(m.state()==Match.State.WAITING && !m.canPlay(H));
        ok(!m.start(A) && !m.kick(B,A) && !m.assign(B,H,"green"));
        ok(!m.kick(H,H) && !m.assign(H,X,"red") && !m.assign(H,A,"orange"));
        ok(m.assign(H,A,"blue") && "blue".equals(m.team(A)));
        ok(m.kick(H,A) && m.team(A)==null && !m.canPlay(A));
        ok(m.start(H) && !m.start(H) && !m.assign(H,H,"blue") && !m.kick(H,C));
        ok(m.canPlay(H) && !m.canPlay(X) && !m.pause(B));
        ok(m.pause(H) && !m.canPlay(H) && !m.resume(B));
        ticks(m,100);
        ok(m.day()==1 && m.elapsedSeconds()==0 && m.remainingSeconds()==18);
        ok(m.resume(H) && !m.resume(H) && !m.stop(B));
        ok(m.stop(H) && !m.stop(H) && m.state()==Match.State.FINISHED && m.winner()==null);
        Match f=game(false);
        ok(f.start(H) && !f.pause(H));
        Match under=game(true);
        ok(under.kick(H,C) && !under.start(H));
        Map<UUID,String> r=roster();
        reject(()->new Match(H,true,0,20,1,1,1,1,1,r));
        reject(()->new Match(H,true,2,20,3,2,4,5,1,r));
        reject(()->new Match(X,true,2,20,1,2,3,4,1,r));
        r.put(A,"white"); r.put(X,"orange");
        reject(()->new Match(H,true,2,20,1,2,3,4,1,r));
    }
    private static void phases(){
        Match m=game(false);
        m.start(H);
        ok(!m.pvp() && !m.nether() && !m.assault() && !m.end());
        ticks(m,2); ok(m.day()==1 && !m.canPvp(H,B));
        m.tick(); ok(m.day()==2 && m.canPvp(H,B) && !m.canPvp(H,A) && !m.canPvp(H,X));
        ticks(m,3); ok(m.nether() && !m.assault() && !m.occupy(H,"blue"));
        ticks(m,3); ok(m.assault() && !m.end());
        ticks(m,3); ok(m.end() && m.remainingSeconds()==6);
        ticks(m,20); ok(m.day()==6 && m.elapsedSeconds()==18 && m.remainingSeconds()==0);
        ok(m.winner()==null && m.reason()==Match.Reason.TIME && !m.canPvp(H,B));
        ok(!m.start(H) && !m.occupy(H,"blue") && !m.death(B,H,true));
    }
    private static void victories(){
        Match m=game(true); m.start(H); ticks(m,9);
        ok(!m.occupy(A,"red") && !m.occupy(X,"red") && !m.occupy(A,"yellow"));
        ok(m.occupy(H,"blue")); m.tick(); m.leave(H); m.tick(); ok(!m.isSpectator(B));
        m.occupy(H,"blue"); m.tick(); ok(m.death(H,B,false)); m.tick();
        ok(!m.isSpectator(B) && m.score("blue")==1);
        m.occupy(H,"blue"); m.tick(); m.occupy(H,"blue"); m.tick();
        ok(m.isSpectator(B) && !m.canPlay(B) && !m.canPvp(B,C) && !m.occupy(B,"green"));
        ok(m.score("red")==3 && !m.occupy(H,"blue") && m.occupy(A,"green"));
        ticks(m,2);
        ok("red".equals(m.winner()) && m.reason()==Match.Reason.CAPTURE && m.score("red")==6);
        ok(m.captures().size()==2 && m.captures().get(1).player.equals(A));
        Match e=game(false); e.start(H);
        ok(!e.death(B,H,true)); ticks(e,3);
        ok(e.death(B,H,true) && !e.death(B,H,true) && e.isSpectator(B));
        ok(!e.death(H,A,true) && e.death(H,null,true) && !e.isSpectator(A));
        ok(e.death(A,C,true) && "green".equals(e.winner()) && e.reason()==Match.Reason.ELIMINATION);
        Match t=game(false); t.start(H); ticks(t,3); t.death(H,C,false); ticks(t,15);
        ok("green".equals(t.winner()) && t.reason()==Match.Reason.TIME);
        Match tie=game(false); tie.start(H); ticks(tie,9);
        tie.occupy(B,"red"); tie.occupy(C,"blue"); tie.occupy(H,"green"); ticks(tie,2);
        ok(tie.state()==Match.State.FINISHED && tie.winner()==null && tie.captures().size()==3);
    }
    private static void bases(){
        Match m=game(true); Map<String,BaseZones.Base> b = new HashMap<>();
        b.put("red",new BaseZones.Base("world",0,64,0,4));
        b.put("blue",new BaseZones.Base("world",16,64,0,4));
        b.put("green",new BaseZones.Base("world",-16,64,0,4));
        BaseZones z=new BaseZones(m,true,2,b);
        ok(!z.canChange(H,"world",0,0,BaseZones.Action.BUILD));
        m.start(H);
        ok(z.canChange(H,"world",4,4,BaseZones.Action.BREAK));
        ok(!z.canChange(H,"world",12,-4,BaseZones.Action.BUILD));
        ok(z.canChange(H,"world",11,-4,BaseZones.Action.BUILD));
        ok(!z.canChange(H,"world",10,0,BaseZones.Action.VEHICLE));
        ok(z.canChange(H,"world",9,0,BaseZones.Action.VEHICLE));
        ok(!z.canChange(X,"world",9,0,BaseZones.Action.BUILD));
        ok(z.canChange(H,"other",16,0,BaseZones.Action.BUILD));
        ok(!z.canChange(H,"world",16,0,BaseZones.Action.TNT));
        ticks(m,9); ok(z.canChange(H,"world",16,0,BaseZones.Action.TNT));
        ok(!new BaseZones(m,false,2,b).canChange(H,"world",16,0,BaseZones.Action.TNT));
        ok("blue".equals(z.altar("world",17,66,1)) && z.altar("world",18,64,0)==null);
        ok(z.altar("world",16,67,0)==null && z.altar("world",16,63,0)==null);
        b.put("blue",new BaseZones.Base("world",9,64,0,4));
        reject(()->new BaseZones(m,true,2,b));
        ok("blue".equals(z.altar("world",16,65,0)));
    }
    public static void main(String[] args) {
        lifecycle(); phases(); victories(); bases(); n += CheckpointChecks.run();
        System.out.println("PASS "+n+" checks on Java "+System.getProperty("java.version"));
    }
}