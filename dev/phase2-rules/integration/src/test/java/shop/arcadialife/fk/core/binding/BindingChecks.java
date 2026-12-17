package shop.arcadialife.fk.core.binding;

import java.util.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import shop.arcadialife.fk.platform.GameBinding;
import shop.arcadialife.fk.platform.GameBinding.*;
import shop.arcadialife.fk.core.config.GameConfig;
import shop.arcadialife.fk.common.Json;

public final class BindingChecks {
    static int checks;
    static void ok(boolean v) { if(!v) throw new AssertionError("case "+(checks+1)); ++checks; }
    static void denied(Runnable r) {
        try { r.run(); } catch(IllegalArgumentException ex) { ok(true); return; }
        throw new AssertionError("accepted wrong platform");
    }
    static void run(GameConfig g,boolean legacy) {
        FkFactory factory = new FkFactory();
        denied(()->factory.bind(g,!legacy));
        FkBinding fk=factory.bind(g,legacy);
        Point red=new Point("world","NORMAL",-150,72,40), blue=new Point("world","NORMAL",150,69,40),
              nether=new Point("world_nether","NETHER",0,70,0), end=new Point("world_the_end","THE_END",0,70,0);
        UUID h=g.host, b=g.teams.get("blue").members.iterator().next();
        ok(fk.mode17()==g.mode17);
        ok(fk.remainingSeconds()==g.maxSeconds && fk.elapsedSeconds()==0);
        ok(fk.teamIds().equals(g.teams.keySet()) && "red".equals(fk.teamId(h)) && "blue".equals(fk.teamId(b)));
        ok("Rouges".equals(fk.teamName("red")) && "BLUE".equals(fk.teamColor("blue")));
        ok(fk.teamId(new UUID(0,0))==null && fk.teamName("absent")==null && fk.teamColor("absent")==null);
        ok(!fk.teamActive(null) && !fk.teamActive("absent") && fk.teamScore(null)==0 && fk.teamScore("absent")==0);
        ok(fk.teamActive("red") && fk.teamActive("blue") && fk.teamScore("blue")==0);
        ok("WAITING".equals(fk.stateName()) && fk.finishReason()==null && fk.winnerTeam()==null);
        ok(fk.day()==1 && "PREPARATION".equals(fk.phaseName()));
        ok(!fk.command(b,Command.START,null,null) && fk.command(h,Command.START,null,null));
        ok(fk.canChange(h,red,Action.BUILD,"WOOD") && !fk.canChange(h,blue,Action.BREAK,"STONE"));
        ok(!fk.canDamage(h,b) && !fk.canTravel(h,red,nether) && !fk.canChange(h,blue,Action.BUILD,"TNT"));
        fk.position(h,red); fk.position(b,blue);
        fk.onBlock(h,red,Action.BREAK,"DIAMOND_ORE");
        for(int i=0;i<g.daySeconds;i++)fk.tick();
        ok(fk.canDamage(h,b) && !fk.canTravel(h,red,nether));
        fk.onDamage(h,b,5.5); fk.onDeath(b,h);
        for(int i=0;i<g.daySeconds;i++)fk.tick();
        ok(fk.canTravel(h,red,nether) && !fk.canTravel(h,red,end));
        for(int i=0;i<g.daySeconds;i++)fk.tick();
        ok(fk.canChange(h,blue,Action.BUILD,"TNT") && !fk.canChange(h,blue,Action.VEHICLE,"BOAT"));
        fk.position(h,blue);
        for(int i=0;i<g.captureSeconds;i++)fk.tick();
        ok(!fk.isSpectator(b)); // première observation jamais créditée comme une seconde entière
        fk.leave(h); fk.tick(); fk.position(h,blue);
        for(int i=0;i<=g.captureSeconds;i++)fk.tick();
        ok(fk.isSpectator(b) && !fk.canDamage(h,b));
        ok(fk.teamActive("red") && !fk.teamActive("blue") && fk.teamScore("red")==4);
        ok(fk.elapsedSeconds()==g.daySeconds*3+2*g.captureSeconds+2 && fk.remainingSeconds()==g.maxSeconds-fk.elapsedSeconds());
        ok("FINISHED".equals(fk.stateName()) && "red".equals(fk.winnerTeam()) && "CAPTURE".equals(fk.finishReason()));
        Map<?,?> doc=(Map<?,?>)Json.parse(fk.snapshot(1));
        ok(Boolean.TRUE.equals(doc.get("finished")) && "red".equals(doc.get("winnerTeam")));
        Map<?,?> row=(Map<?,?>)((List<?>)doc.get("players")).get(0);
        ok(row.get("kills").equals(1L) && row.get("ores").equals(1L) && Boolean.TRUE.equals(row.get("finalCapture")));
        ok(row.get("assaults").equals(1L) && row.get("damage").equals(5.5));
        fk.close(); ok(!fk.canChange(h,red,Action.BUILD,"WOOD"));
    }
    public static void main(String[] args) throws Exception {
        Path p=Paths.get(args[0]);
        try(GameBinding b=new FkFactory().open(p,true)) { ok(!b.mode17()); }
        String text=new String(Files.readAllBytes(p),StandardCharsets.UTF_8);
        checks += PauseBindingChecks.run(text);
        run(GameConfig.read(p),true);
        run(GameConfig.parse(text.replace("1.8.9","1.7.10").replace("\"mode17\": false","\"mode17\": true")),true);
        run(GameConfig.parse(text.replace("1.8.9","26.3")),false);
        System.out.println("PASS "+checks+" binding checks on Java "+System.getProperty("java.version"));
    }
}