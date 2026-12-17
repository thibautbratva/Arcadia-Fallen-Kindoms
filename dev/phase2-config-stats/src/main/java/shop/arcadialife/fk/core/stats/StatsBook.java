package shop.arcadialife.fk.core.stats;

import java.util.*;
import shop.arcadialife.fk.common.Json;
import shop.arcadialife.fk.core.config.GameConfig;

/**
 * Match-thread only; build snapshots here, send their immutable strings off-thread.
 * Call after host changes and before the first live tick, never count cancelled events.
 */
public final class StatsBook {
    private static final long MAX_SEQUENCE = 9007199254740991L;
    private static final int SNAPSHOT_BYTES = 65536;
    private final String gameCode;
    private final int maxSeconds;
    private final Map<UUID,Row> rows=new LinkedHashMap<>();
    private final Set<String> teams;
    private UUID finalCaptor;
    private long checkpointGeneration;
    private long sequenceHighWater=-1;
    private String lastIssuedJson;

    public StatsBook(GameConfig game) { this(game,game==null?null:game.roster); }

    /** Freeze current assignment (including approved pre-match kicks or transfers). */
    public StatsBook(GameConfig game, Map<UUID,String> active) {
        require(game!=null && active!=null && active.size()<=16,"match roster");
        gameCode=game.gameCode;
        maxSeconds=game.maxSeconds;
        teams=game.teams.keySet();
        if (!active.containsKey(game.host) || !game.roster.keySet().containsAll(active.keySet())
                || !new HashSet<>(active.values()).equals(teams))
            throw new IllegalArgumentException("Invalid match roster");
        for (UUID id:game.roster.keySet()) {
            if (active.containsKey(id)) rows.put(id,new Row(active.get(id)));
        }
    }

    private Row get(UUID player) {
        Row r=rows.get(player);
        if (r==null) throw new IllegalArgumentException("Unknown player");
        return r;
    }

    public long kills(UUID player) { return get(player).kills; }
    public long deaths(UUID player) { return get(player).deaths; }
    public long assaults(UUID player) { return get(player).assaults; }

    public void kill(UUID player) { Row r=get(player); r.kills=increment(r.kills); }
    public void death(UUID player) { Row r=get(player); r.deaths=increment(r.deaths); }
    public void damage(UUID player,double hp) {
        Row row=get(player);
        if (!Double.isFinite(hp) || hp<0 || !Double.isFinite(row.damage+hp))
            throw new IllegalArgumentException("Invalid damage");
        row.damage+=hp;
    }
    public void place(UUID player) { Row r=get(player); r.blocksPlaced=increment(r.blocksPlaced); }
    public void breakBlock(UUID player,boolean ore) {
        Row row=get(player);
        long blocks=increment(row.blocksBroken);
        long ores=ore?increment(row.ores):row.ores;
        row.blocksBroken=blocks;
        row.ores=ores;
    }
    public void play(UUID player,int seconds) {
        Row row=get(player);
        if(seconds<0 || seconds>maxSeconds-row.playSeconds)
            throw new IllegalArgumentException("Time outside match");
        row.playSeconds+=seconds;
    }
    public void assault(UUID player,boolean finalCapture) {
        Row row=get(player);
        if (finalCapture && finalCaptor!=null) throw new IllegalArgumentException("Duplicate final capture");
        row.assaults=increment(row.assaults);
        if (finalCapture) finalCaptor=player;
    }

    /** Snapshot generator high-water for this instance, or -1 on a fresh book. */
    public long sequenceHighWater() { return sequenceHighWater; }

    /** Source checkpoint generation (0 on a fresh match). Never supplies the service's durable lease. */
    public long checkpointGeneration() { return checkpointGeneration; }

    /** New snapshot ID. Reserve this ID durably before any external publication. */
    public String snapshotNext(boolean finished,String winnerTeam) {
        return snapshot(sequenceHighWater+1,finished,winnerTeam);
    }

    /**
     * Full snapshots (never deltas). The sequence is monotone regardless of destination.
     * Only the last issued snapshot can be regenerated in this instance when byte-identical.
     * Transport retries otherwise reuse the already captured JSON, never generate it again.
     */
    public String snapshot(long sequence,boolean finished,String winnerTeam) {
        if (sequence<0 || sequence>MAX_SEQUENCE
                || (winnerTeam!=null && (!finished || !teams.contains(winnerTeam)))
                || (finished && finalCaptor!=null && !get(finalCaptor).team.equals(winnerTeam)))
            throw new IllegalArgumentException("Invalid stats envelope");
        Map<String,Object> doc=new LinkedHashMap<>();
        doc.put("schema",1);
        doc.put("gameCode",gameCode);
        doc.put("sequence",sequence);
        doc.put("finished",finished);
        doc.put("winnerTeam",winnerTeam);
        List<Map<String,Object>> players=new ArrayList<>();
        for(Map.Entry<UUID,Row> entry:rows.entrySet()) {
            UUID id=entry.getKey();
            Row r=entry.getValue();
            Map<String,Object> row=new LinkedHashMap<>();
            row.put("uuid",id.toString());
            row.put("team",r.team);
            row.put("kills",r.kills);
            row.put("deaths",r.deaths);
            row.put("damage",r.damage);
            row.put("blocksPlaced",r.blocksPlaced);
            row.put("blocksBroken",r.blocksBroken);
            row.put("ores",r.ores);
            row.put("playSeconds",r.playSeconds);
            row.put("assaults",r.assaults);
            row.put("finalCapture",id.equals(finalCaptor));
            row.put("won",r.team.equals(winnerTeam));
            players.add(row);
        }
        doc.put("players",players);
        String json=Json.write(doc);
        require(sequence>sequenceHighWater || (sequence==sequenceHighWater && json.equals(lastIssuedJson)),
                "sequence already reserved or issued");
        sequenceHighWater=sequence;
        lastIssuedJson=json;
        return json;
    }

    /**
     * Restore atomically into a previously unexposed instance. Caller must obtain both floors
     * from the durable game registry under an exclusive lease, not from this checkpoint.
     * Sequence floor covers all previously reserved/issued IDs, including unacknowledged sends.
     */
    public static StatsBook restore(GameConfig game,Map<UUID,String> active,String snapshot,
                                    int elapsedSeconds,long checkpointGeneration,
                                    long consumedGenerationFloor,long durableSequenceFloor) {
        require(consumedGenerationFloor>=0 && checkpointGeneration>consumedGenerationFloor
                && checkpointGeneration<=MAX_SEQUENCE,"stale checkpoint generation");
        require(durableSequenceFloor>=0 && durableSequenceFloor<MAX_SEQUENCE,"durable sequence floor");
        StatsBook book=readCheckpoint(game,active,snapshot,elapsedSeconds);
        require(durableSequenceFloor>=book.sequenceHighWater,"durable sequence floor predates saved snapshot");
        book.checkpointGeneration=checkpointGeneration;
        book.sequenceHighWater=durableSequenceFloor;
        return book;
    }

    /** Exact same nonfinal/roster/counter validation without creating a runtime checkpoint. */
    public static long validateCheckpointSnapshot(GameConfig game,Map<UUID,String> active,String snapshot,int elapsedSeconds) {
        return readCheckpoint(game,active,snapshot,elapsedSeconds).sequenceHighWater;
    }

    private static StatsBook readCheckpoint(GameConfig game,Map<UUID,String> active,String snap,int elapsedSeconds) {
        require(game!=null && game.paid && elapsedSeconds>=0 && elapsedSeconds<game.maxSeconds,"checkpoint match");
        require(snap!=null && snap.length()<=SNAPSHOT_BYTES
                && snap.getBytes(java.nio.charset.StandardCharsets.UTF_8).length<=SNAPSHOT_BYTES,"checkpoint size");
        StatsBook book=new StatsBook(game,active);
        Map<?,?> doc=object(Json.parse(snap),"schema","gameCode","sequence","finished","winnerTeam","players");
        integer(doc.get("schema"),1,1);
        require(game.gameCode.equals(doc.get("gameCode")) && Boolean.FALSE.equals(doc.get("finished"))
                && doc.get("winnerTeam")==null,"nonfinal stats");
        book.sequenceHighWater=integer(doc.get("sequence"),0,MAX_SEQUENCE);
        Object input=doc.get("players");
        require(input instanceof List && ((List<?>)input).size()==book.rows.size(),"checkpoint roster size");
        Set<UUID> seen=new HashSet<>();
        for (Object entry : (List<?>)input) {
            Map<?,?> value=object(entry,"uuid","team","kills","deaths","damage","blocksPlaced","blocksBroken",
                    "ores","playSeconds","assaults","finalCapture","won");
            Object id=value.get("uuid");
            require(id instanceof String && ((String)id).matches("[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}"),
                    "checkpoint player uuid");
            UUID player=UUID.fromString((String)id);
            Row row=book.get(player);
            require(seen.add(player) && row.team.equals(value.get("team")),"checkpoint roster");
            require(Boolean.FALSE.equals(value.get("finalCapture"))&&Boolean.FALSE.equals(value.get("won")),"nonfinal player");
            row.kills=counter(value,"kills");
            row.deaths=counter(value,"deaths");
            row.blocksPlaced=counter(value,"blocksPlaced");
            row.blocksBroken=counter(value,"blocksBroken");
            row.ores=integer(value.get("ores"),0,row.blocksBroken);
            row.assaults=counter(value,"assaults");
            row.playSeconds=(int)integer(value.get("playSeconds"),0,elapsedSeconds);
            Object damage=value.get("damage");
            require(damage instanceof Number,"damage");
            row.damage=((Number)damage).doubleValue();
            require(Double.isFinite(row.damage) && row.damage>=0,"damage");
        }
        require(seen.equals(book.rows.keySet()),"checkpoint roster");
        return book;
    }

    private static long increment(long counter) {
        require(counter<MAX_SEQUENCE,"counter exhausted");
        return counter+1;
    }

    private static long counter(Map<?,?> row,String key) { return integer(row.get(key),0,MAX_SEQUENCE); }

    private static long integer(Object value,long min,long max) {
        require(value instanceof Long,"integer expected");
        long out=(Long)value;
        require(out>=min && out<=max,"integer range");
        return out;
    }

    private static Map<?,?> object(Object value,String... fields) {
        require(value instanceof Map,"object expected");
        Map<?,?> map=(Map<?,?>)value;
        require(map.size()==fields.length && map.keySet().containsAll(Arrays.asList(fields)),"unexpected stats fields");
        return map;
    }

    private static void require(boolean valid,String message) {
        if (!valid) throw new IllegalArgumentException("Invalid stats: "+message);
    }

    private static final class Row {
        final String team;
        long kills,deaths,blocksPlaced,blocksBroken,ores,assaults;
        int playSeconds;
        double damage;
        Row(String team) { this.team=team; }
    }
}