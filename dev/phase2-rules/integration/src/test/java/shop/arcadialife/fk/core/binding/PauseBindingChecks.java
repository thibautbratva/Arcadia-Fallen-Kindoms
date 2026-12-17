package shop.arcadialife.fk.core.binding;

import java.util.*;
import shop.arcadialife.fk.common.Json;
import shop.arcadialife.fk.core.config.GameConfig;
import shop.arcadialife.fk.core.rules.Match;
import shop.arcadialife.fk.platform.GameBinding.*;

final class PauseBindingChecks {
    private static int n;
    private static void ok(boolean b) {
        if (!b) throw new AssertionError("Pause binding #"+(n+1));
        n++;
    }
    private static void denied(Runnable attempt) {
        try { attempt.run(); } catch (IllegalStateException|IllegalArgumentException ex) { ok(true); return; }
        throw new AssertionError("Unexpected restore #"+(n+1));
    }
    static int run(String text) {
        GameConfig g=GameConfig.parse(text.replace("\"paid\": false","\"paid\": true"));
        UUID h=g.host, b=g.teams.get("blue").members.iterator().next();
        FkFactory factory=new FkFactory();
        FkBinding fk=factory.bind(g,true);
        Point red=new Point("world","NORMAL",-150,72,40), blue=new Point("world","NORMAL",150,69,40);
        denied(fk::checkpoint);
        ok(fk.command(h,Command.START,null,null));
        fk.position(h,red); fk.position(b,blue);
        for(int i=0;i<g.daySeconds*3;i++) fk.tick();
        fk.onDeath(b,h); fk.position(h,blue);
        for (int i=0;i<g.captureSeconds;i++) fk.tick();
        ok(fk.command(h,Command.PAUSE,null,null));
        Match.Checkpoint cp=fk.checkpoint();
        String stats=fk.snapshot(4);
        fk.close();
        denied(fk::checkpoint);
        denied(()->factory.bindPaused(g,false,cp,stats,5,4,6));
        denied(()->factory.bindPaused(GameConfig.parse(text),true,cp,stats,5,4,6));
        denied(()->factory.bindPaused(g,true,cp,stats.replace("\"kills\":1" ,"\"kills\":0"),5,4,6));
        denied(()->factory.bindPaused(g,true,cp,stats,5,5,6));
        FkBinding restored=factory.bindPaused(g,true,cp,stats,5,4,6);
        ok("PAUSED".equals(restored.stateName()) && restored.elapsedSeconds()==cp.elapsedSeconds);
        denied(()->restored.snapshot(6));
        ok(restored.teamScore("red")==1 && restored.command(h,Command.RESUME,null,null));
        // Aucune présence héritée : pas de capture ni de temps de jeu sans nouvelle position.
        restored.tick(); restored.tick();
        ok("RUNNING".equals(restored.stateName()));
        restored.position(h,blue);
        for (int i=0;i<g.captureSeconds;i++) restored.tick();
        ok(!restored.isSpectator(b));
        restored.tick();
        ok(restored.isSpectator(b) && "red".equals(restored.winnerTeam()) && restored.teamScore("red")==4);
        Map<?,?> doc=(Map<?,?>)Json.parse(restored.snapshot(7));
        Map<?,?> host=(Map<?,?>)((List<?>)doc.get("players")).get(0);
        ok(host.get("kills").equals(1L) && host.get("assaults").equals(1L) && Boolean.TRUE.equals(host.get("finalCapture")));
        ok(host.get("playSeconds").equals((long)cp.elapsedSeconds + g.captureSeconds + 1));
        restored.close();
        // Deux prises séparées par une sauvegarde : conserver le premier résultat, pas la présence.
        int teamsEnd=text.lastIndexOf(']',text.indexOf("\"api\""));
        String third=",{\"id\":\"green\",\"name\":\"Verts\",\"color\":\"GREEN\","
                +"\"base\":{\"x\":0,\"y\":72,\"z\":110,\"radius\":16},"
                +"\"members\":[\"10000000-0000-4000-8000-000000000004\"]}";
        String tri=text.substring(0,teamsEnd)+third+text.substring(teamsEnd);
        GameConfig three=GameConfig.parse(tri.replace("\"paid\": false","\"paid\": true"));
        FkBinding first=factory.bind(three,true);
        ok(first.command(h,Command.START,null,null));
        first.position(h,blue);
        for (int i=0;i<3*g.daySeconds+g.captureSeconds;i++) first.tick();
        ok(first.isSpectator(b) && first.teamScore("red")==3 && first.command(h,Command.PAUSE,null,null));
        Match.Checkpoint taken=first.checkpoint();
        String completed=first.snapshot(1);
        first.close();
        denied(()->factory.bindPaused(three,true,taken,completed.replace("\"assaults\":1","\"assaults\":0"),1,0,1));
        FkBinding second=factory.bindPaused(three,true,taken,completed,1,0,1);
        ok(second.isSpectator(b) && second.teamScore("red")==3 && second.command(h,Command.RESUME,null,null));
        second.position(h,new Point("world","NORMAL",0,72,110));
        for (int i=0;i<=g.captureSeconds;i++) second.tick();
        ok("red".equals(second.winnerTeam()) && second.teamScore("red")==6);
        Map<?,?> doc2=(Map<?,?>)Json.parse(second.snapshot(2));
        Map<?,?> row2=(Map<?,?>)((List<?>)doc2.get("players")).get(0);
        ok(row2.get("assaults").equals(2L) && Boolean.TRUE.equals(row2.get("finalCapture")));
        second.close();

        return n;
    }
}
