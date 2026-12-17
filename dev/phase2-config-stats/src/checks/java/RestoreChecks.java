import java.util.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import shop.arcadialife.fk.common.Json;
import shop.arcadialife.fk.core.config.GameConfig;
import shop.arcadialife.fk.core.stats.StatsBook;

public final class RestoreChecks {
    private static int n;
    private static void is(boolean ok) {
        ++n; if (!ok) throw new AssertionError("case " + n);
    }
    private static void rejects(Runnable r) {
        try {
            r.run();
        } catch (IllegalArgumentException ex) {
            is(true); return;
        }
        throw new AssertionError("accepted " + (n+1));
    }
    private static Map<?,?> row(String data,UUID id) {
        for (Object player : (List<?>)Json.parseObject(data).get("players")) {
            Map<?,?> row=(Map<?,?>)player;
            if (id.toString().equals(row.get("uuid"))) return row;
        }
        throw new AssertionError("no player");
    }
    public static void main(String[] args) throws Exception {
        String raw=new String(Files.readAllBytes(Paths.get("fixtures/game.example.json")),StandardCharsets.UTF_8);
        GameConfig g=GameConfig.parse(raw.replace("\"paid\": false","\"paid\": true"));
        UUID p=g.host;
        UUID blue=UUID.fromString("10000000-0000-4000-8000-000000000003");
        UUID red=UUID.fromString("10000000-0000-4000-8000-000000000002");
        Map<UUID,String> roster=new LinkedHashMap<>(g.roster);
        roster.put(red,"blue");
        StatsBook s=new StatsBook(g,roster);
        s.kill(p); s.death(blue); s.damage(p,21.5); s.play(p,239);
        s.place(p); s.breakBlock(p,true); s.breakBlock(p,false); s.assault(p,false);
        String snapshot=s.snapshot(7,false,null);
        StatsBook r=StatsBook.restore(g,roster,snapshot,240,3,2,9);
        is(r.checkpointGeneration()==3 && r.sequenceHighWater()==9);
        is(StatsBook.validateCheckpointSnapshot(g,roster,snapshot,240)==7);
        is(r.kills(p)==1 && r.deaths(blue)==1 && r.assaults(p)==1);
        rejects(()->r.snapshot(7,false,null));
        rejects(()->r.snapshot(8,false,null));
        rejects(()->r.snapshot(9,false,null));
        r.kill(p);
        r.damage(p,5.25);
        r.play(p,1);
        String next=r.snapshotNext(false,null);
        is(Json.parseObject(next).get("sequence").equals(10L));
        is(r.sequenceHighWater()==10 && r.kills(p)==2 && r.deaths(blue)==1);
        Map<?,?> original=row(snapshot,p);
        Map<?,?> continued=row(next,p);
        for (String key : Arrays.asList("uuid","team","blocksPlaced","blocksBroken","ores","assaults","won","finalCapture")) {
            is(original.get(key).equals(continued.get(key)));
        }
        is(continued.get("damage").equals(26.75d));
        is(continued.get("playSeconds").equals(240L));
        is(row(next,red).get("team").equals("blue"));
        is(next.equals(r.snapshot(10,false,null)));
        r.place(p);
        rejects(()->r.snapshot(10,false,null));
        rejects(()->r.snapshot(9,false,null));
        is(Json.parseObject(r.snapshotNext(false,null)).get("sequence").equals(11L));
        rejects(()->StatsBook.restore(g,roster,snapshot,240,3,3,9));
        rejects(()->StatsBook.restore(g,roster,snapshot,240,3,4,9));
        rejects(()->StatsBook.restore(g,roster,snapshot,240,0,0,9));
        rejects(()->StatsBook.restore(g,roster,snapshot,240,3,1,-1));
        rejects(()->StatsBook.restore(g,roster,snapshot,240,3,2,9007199254740991L));
        rejects(()->StatsBook.restore(g,roster,snapshot,240,3,2,4L)); // durable high-water cannot predate the issued snapshot
        rejects(()->StatsBook.restore(GameConfig.parse(raw),roster,snapshot,240,3,2,9));
        rejects(()->StatsBook.restore(g,g.roster,snapshot,240,3,2,9));
        rejects(()->StatsBook.restore(g,Collections.singletonMap(p,"red"),snapshot,240,3,2,9));
        rejects(()->StatsBook.restore(g,roster,snapshot,238,3,2,9));
        rejects(()->StatsBook.restore(g,roster,snapshot,7200,3,2,9));
        String[] nonfinalRejected={
            snapshot.replace("\"schema\":1","\"schema\":2"),
            snapshot.replace("\"schema\":1","\"schema\":1,\"schema\":1"),
            snapshot.replace("\"finished\":false","\"finished\":true"),
            snapshot.replace("\"winnerTeam\":null","\"winnerTeam\":\"red\""),
            snapshot.replace("\"finalCapture\":false","\"finalCapture\":true"),
            snapshot.replace("\"won\":false","\"won\":true"),
            snapshot.replace("\"kills\":1","\"kills\":-1"),
            snapshot.replace("\"kills\":1","\"kills\":9007199254740992"),
            snapshot.replace("\"kills\":1","\"kills\":1.0"),
            snapshot.replace("\"damage\":21.5","\"damage\":-21.5"),
            snapshot.replace("\"damage\":21.5","\"damage\":1e309"),
            snapshot.replace("\"ores\":1","\"ores\":3"),
            snapshot.replace("\"sequence\":7","\"sequence\":-1"),
            snapshot.replace("\"sequence\":7","\"sequence\":8,\"unknown\":0"),
            snapshot.replace(red.toString(),blue.toString()),
            snapshot.replace(red.toString(),UUID.randomUUID().toString()),
            snapshot.replace(g.gameCode,"NOPE")
        };
        for (String bad : nonfinalRejected) rejects(()->StatsBook.restore(g,roster,bad,240,3,2,9));
        StatsBook sealed=StatsBook.restore(g,roster,snapshot,240,3,2,9007199254740990L);
        is(Json.parseObject(sealed.snapshotNext(false,null)).get("sequence").equals(9007199254740991L));
        rejects(()->sealed.snapshotNext(false,null));
        is(s.sequenceHighWater()==7 && s.kills(p)==1 && s.snapshot(7,false,null).equals(snapshot));
        System.out.println("Stats restore checks: " + n + " assertions, " + System.getProperty("java.runtime.version"));
    }
}