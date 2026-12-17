import java.util.*;
import java.util.stream.Stream;
import java.nio.charset.StandardCharsets;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.file.*;
import java.io.IOException;
import shop.arcadialife.fk.core.config.GameConfig;
import shop.arcadialife.fk.core.pause.MatchCheckpointBridge;
import shop.arcadialife.fk.core.rules.Match;
import shop.arcadialife.fk.core.pause.PauseStore;
import shop.arcadialife.fk.core.pause.PauseStore.*;
import shop.arcadialife.fk.core.stats.StatsBook;

public final class PauseChecks {
    private static int n;
    private static final UUID HOST = UUID.fromString("10000000-0000-4000-8000-000000000001");
    private static final UUID BLUE = UUID.fromString("10000000-0000-4000-8000-000000000003");
    private static final UUID GOLD = UUID.fromString("10000000-0000-4000-8000-000000000004");
    private static final UUID KEY = UUID.fromString("20000000-0000-4000-8000-000000000010");
    private static final String HASH = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    private static final String OTHER = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    private static void is(boolean ok) {
        ++n; if (!ok) throw new AssertionError("case " + n);
    }
    private interface Operation { void run() throws Exception; }
    private static void rejects(Operation op) throws Exception {
        try {
            op.run();
        } catch (IllegalArgumentException | IOException expected) {
            is(true); return;
        }
        throw new AssertionError("unexpected pass " + (n+1));
    }
    private static State state(GameConfig g, int second, Map<UUID,String> roster, Set<UUID> eliminated,
            Map<String,Integer> scores, List<Capture> captures, String stats) {
        return State.create(g,second,roster,eliminated,scores,captures,stats);
    }
    public static void main(String[] args) throws Exception {
        Path dir=Paths.get(args[0]);
        Path fixture=Paths.get("fixtures/game.example.json");
        String raw=new String(Files.readAllBytes(fixture),StandardCharsets.UTF_8);
        GameConfig g=GameConfig.parse(raw);
        StatsBook book=new StatsBook(g);
        book.play(HOST,3999);
        book.kill(HOST);
        book.damage(HOST,5.75);
        book.breakBlock(HOST,true);
        book.assault(HOST,false);
        String stats=book.snapshot(7,false,null);
        Set<UUID> eliminated=Collections.singleton(BLUE);
        Map<String,Integer> scores=new LinkedHashMap<>();
        scores.put("blue",0); scores.put("red",4); scores.put("gold",0);
        List<Capture> captures=Collections.singletonList(new Capture(HOST,"red","blue",4000));
        State s=state(g,4001,g.roster,eliminated,scores,captures,stats);
        Receipt r=new Receipt(KEY,2,HASH);
        PauseStore store=new PauseStore(dir);
        WriteResult result=store.save(r,s);
        is(result.created);
        Path file=result.file;
        is(file.startsWith(dir));
        is(Files.isRegularFile(file));
        State t=store.load(g,r);
        is(t.elapsedSeconds==4001 && t.gameCode.equals(g.gameCode));
        is(t.roster.equals(g.roster));
        is(t.eliminated.equals(eliminated));
        is(t.scores.equals(scores));
        is(t.captures.size()==1 && t.captures.get(0).target.equals("blue") && t.captures.get(0).second==4000);
        is(t.statsJson.contains("\"damage\":5.75") && t.statsSequence==7);
        is(t.status.equals("PAUSED"));
        try { t.roster.clear(); throw new AssertionError(); } catch(UnsupportedOperationException expected) { is(true); }
        byte[] before=Files.readAllBytes(file);
        is(!new String(before,StandardCharsets.UTF_8).contains("MOCK_ONLY"));
        is(!store.save(r,s).created);
        is(Arrays.equals(before,Files.readAllBytes(file)));
        rejects(()->store.save(new Receipt(KEY,3,HASH),s));
        rejects(()->store.load(g,new Receipt(KEY,3,HASH)));
        rejects(()->store.load(g,new Receipt(KEY,2,OTHER)));
        rejects(()->store.load(g,new Receipt(UUID.randomUUID(),2,HASH)));
        rejects(()->store.load(GameConfig.parse(raw.replace("Rouges","Rouge1")),r));
        rejects(()->store.load(GameConfig.parse(raw.replace("FK7KQ2","FK7KQ3")),r));
        is(store.load(GameConfig.parse(raw.replace("MOCK_ONLY","TEST_ONLY")),r).elapsedSeconds==4001);
        rejects(()->state(GameConfig.parse(raw.replace("\"paid\": true","\"paid\": false")),4001,g.roster,eliminated,scores,captures,stats));
        rejects(()->state(g,g.maxSeconds,g.roster,eliminated,scores,captures,stats));
        rejects(()->state(g,3900,g.roster,eliminated,scores,captures,stats));
        rejects(()->state(g,4001,g.roster,Collections.emptySet(),scores,captures,stats));
        rejects(()->state(g,4001,g.roster,new HashSet<>(Arrays.asList(BLUE,GOLD)),scores,captures,stats));
        rejects(()->state(g,4001,Collections.singletonMap(HOST,"red"),eliminated,scores,captures,stats));
        rejects(()->state(g,4001,g.roster,eliminated,Collections.emptyMap(),captures,stats));
        rejects(()->state(g,4001,g.roster,eliminated,scores,Arrays.asList(captures.get(0),captures.get(0)),stats));
        rejects(()->state(g,4001,g.roster,eliminated,scores,Collections.singletonList(new Capture(HOST,"red","red",4000)),stats));
        rejects(()->state(g,4001,g.roster,eliminated,scores,captures,stats.replace("\"ores\":1","\"ores\":2")));
        rejects(()->state(g,4001,g.roster,eliminated,scores,captures,stats.replace("\"finished\":false","\"finished\":true")));
        rejects(()->state(g,4001,g.roster,eliminated,scores,captures,stats.replace("\"sequence\":7","\"sequence\":-1")));
        rejects(()->state(g,4001,g.roster,eliminated,scores,captures,stats.replace("\"playSeconds\":3999","\"playSeconds\":4002")));
        rejects(()->state(g,4001,g.roster,eliminated,scores,captures,stats.replace("\"finalCapture\":false","\"finalCapture\":true")));
        rejects(()->new Receipt(KEY,0,HASH));
        rejects(()->new Receipt(KEY,2,"../world"));
        String json=new String(before,StandardCharsets.UTF_8);
        for (String bad : Arrays.asList(json.replace("\"elapsedSeconds\":4001","\"elapsedSeconds\":4002"),
                json.replaceFirst("\"schema\":1","\"schema\":2"),
                json.replaceFirst("\"schema\":1","\"schema\":1,\"schema\":1"),
                json.replaceFirst("\"schema\":1","\"schema\":1,\"extra\":0"),
                json.replace("\"PAUSED\"","\"RUNNING\""),"{",json + "x")) {
            Files.write(file,bad.getBytes(StandardCharsets.UTF_8));
            rejects(()->store.load(g,r));
        }
        Files.write(file,new byte[256*1024+1]);
        rejects(()->store.load(g,r));
        Files.write(file,new byte[]{(byte)0xc3,(byte)0x28});
        rejects(()->store.load(g,r));
        Files.write(file,before);
        try (Stream<Path> entries=Files.list(dir)) {
            is(entries.filter(p->p.toString().endsWith(".tmp")).count()==0);
        }
        Path orphan=dir.resolve(".pause-interrupted.tmp");
        Files.write(orphan,"partial".getBytes(StandardCharsets.UTF_8));
        rejects(()->store.load(g,new Receipt(UUID.randomUUID(),2,HASH)));
        is(store.load(g,r).elapsedSeconds==4001 && Files.isRegularFile(orphan));
        try (FileChannel fc=FileChannel.open(dir.resolve(".checkpoint.lock"),StandardOpenOption.WRITE);
                FileLock held=fc.lock()) {
            is(held.isValid());
            rejects(()->store.save(new Receipt(UUID.randomUUID(),4,HASH),s));
            is(store.load(g,r).elapsedSeconds==4001);
        }
        byte[] intact=Files.readAllBytes(file);
        rejects(()->store.load(GameConfig.parse(raw.replace("\"vehicleBuffer\": 2","\"vehicleBuffer\": 3")),r));
        is(Arrays.equals(intact,Files.readAllBytes(file)));

        Map<UUID,String> afterAssignment=new TreeMap<>(g.roster);
        UUID transfer=UUID.fromString("10000000-0000-4000-8000-000000000002");
        afterAssignment.put(transfer,"gold");
        StatsBook changed=new StatsBook(g,afterAssignment);
        Map<String,Integer> initialScores=new TreeMap<>();
        for (String id : g.teams.keySet()) initialScores.put(id,0);
        State revised=state(g,0,afterAssignment,Collections.emptySet(),initialScores,
                Collections.emptyList(),changed.snapshot(0,false,null));
        Receipt next=new Receipt(UUID.randomUUID(),3,OTHER);
        store.save(next,revised);
        is(store.load(g,next).roster.get(transfer).equals("gold"));
        is(store.load(g,r).roster.get(transfer).equals("red"));
        scores.put("red",8);
        is(t.scores.get("red")==4 && s.scores.get("red")==4);
        is(store.load(g,r).statsSequence==7);
        Match m=new Match(g.host,g.paid,g.daySeconds,g.maxSeconds,g.pvpDay,g.netherDay,g.assaultDay,
                g.endDay,g.captureSeconds,g.roster);
        is(m.start(g.host));
        for (int i=0;i<3600;i++) m.tick();
        is(m.occupy(HOST,"blue"));
        m.tick();
        is(m.progress(HOST)==1);
        is(m.pause(g.host));
        StatsBook bridgeBook=new StatsBook(g);
        bridgeBook.play(HOST,3601);
        State paused=MatchCheckpointBridge.capture(g,m,bridgeBook.snapshot(5,false,null));
        Receipt actualKey=new Receipt(UUID.randomUUID(),4,HASH);
        store.save(actualKey,paused);
        State projected=store.load(g,actualKey);
        Match rebuilt=MatchCheckpointBridge.newPausedMatch(g,projected);
        is(rebuilt.state()==Match.State.PAUSED && rebuilt.elapsedSeconds()==3601);
        is(rebuilt.progress(HOST)==0);
        rebuilt.tick();
        is(rebuilt.elapsedSeconds()==3601);
        is(projected.statsSequence==5 && projected.statsJson.contains("\"playSeconds\":3601"));
        is(rebuilt.resume(g.host));
        rebuilt.tick();
        is(rebuilt.elapsedSeconds()==3602 && rebuilt.canPvp(HOST,BLUE));
        rejects(()->MatchCheckpointBridge.newPausedMatch(GameConfig.parse(raw.replace("Rouges","Rouge1")),projected));
        Match restoredHistory=MatchCheckpointBridge.newPausedMatch(g,t);
        is(restoredHistory.isSpectator(BLUE) && restoredHistory.captures().size()==1
                && restoredHistory.score("red")==4);
        MatchCheckpointBridge.Restored together=MatchCheckpointBridge.restore(store,g,r,1,11);
        is(together.match.state()==Match.State.PAUSED && together.match.isSpectator(BLUE));
        is(together.stats.kills(HOST)==1 && together.stats.assaults(HOST)==1);
        is(together.stats.sequenceHighWater()==11 && together.stats.checkpointGeneration()==2);
        rejects(()->together.stats.snapshot(7,false,null));
        rejects(()->together.stats.snapshot(11,false,null));
        String after=together.stats.snapshotNext(false,null);
        is(after.contains("\"sequence\":12") && after.contains("\"damage\":5.75"));
        rejects(()->MatchCheckpointBridge.restore(store,g,r,2,12));
        rejects(()->MatchCheckpointBridge.restore(store,g,r,1,6));
        rejects(()->MatchCheckpointBridge.restore(store,g,new Receipt(KEY,2,OTHER),1,11));

        MatchCheckpointBridge.Restored again=MatchCheckpointBridge.restore(store,g,actualKey,3,14);
        is(again.match.elapsedSeconds()==3601 && again.stats.snapshotNext(false,null).contains("\"sequence\":15"));
        System.out.println("Pause checks: " + n + " assertions, " + System.getProperty("java.runtime.version")
                + ", dir fsync=" + result.directoryForced);
    }
}