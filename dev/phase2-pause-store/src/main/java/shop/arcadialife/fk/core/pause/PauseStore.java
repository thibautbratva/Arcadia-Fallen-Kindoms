package shop.arcadialife.fk.core.pause;

import shop.arcadialife.fk.common.Json;
import shop.arcadialife.fk.core.config.GameConfig;
import shop.arcadialife.fk.core.stats.StatsBook;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.nio.file.attribute.BasicFileAttributes;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;

/** Versioned, immutable PAUSED checkpoints for one trusted local directory; no world I/O. */
public final class PauseStore {
    private static final int MAX_BYTES=256*1024;
    private static final long SAFE_INTEGER=9007199254740991L;
    private final Path root;

    public PauseStore(Path privateDirectory) throws IOException {
        if (privateDirectory==null) throw new IllegalArgumentException("Invalid checkpoint directory");
        BasicFileAttributes a=Files.readAttributes(privateDirectory,BasicFileAttributes.class,LinkOption.NOFOLLOW_LINKS);
        if (!a.isDirectory() || a.isOther() || a.isSymbolicLink())
            throw new IOException("Checkpoint directory must be a real directory");
        root=privateDirectory.toRealPath();
    }

    /** Must be supplied from a separate, verified world manifest, not from untrusted checkpoint JSON. */
    public static final class Receipt {
        public final UUID checkpointId;
        public final long generation;
        public final String worldManifestSha256;
        public Receipt(UUID id,long generation,String hash) {
            require(id!=null && !id.equals(new UUID(0,0)),"checkpointId");
            require(generation>0 && generation<=SAFE_INTEGER,"generation");
            require(hash!=null && hash.matches("[a-f0-9]{64}"),"worldManifestSha256");
            this.checkpointId=id; this.generation=generation; this.worldManifestSha256=hash;
        }
    }

    public static final class Capture {
        public final UUID player;
        public final String attacker,target;
        public final int second;
        public Capture(UUID player,String attacker,String target,int second) {
            this.player=player; this.attacker=attacker; this.target=target; this.second=second;
        }
    }

    public static final class State {
        public final String status="PAUSED";
        public final String gameCode,configSha256,statsJson;
        public final int elapsedSeconds;
        public final long statsSequence;
        public final Map<UUID,String> roster;
        public final Set<UUID> eliminated;
        public final Map<String,Integer> scores;
        public final List<Capture> captures;

        public static State create(GameConfig g,int elapsed,Map<UUID,String> roster,Set<UUID> eliminated,
                                   Map<String,Integer> scores,List<Capture> captures,String statsJson) {
            return new State(g,elapsed,roster,eliminated,scores,captures,statsJson);
        }

        private State(GameConfig g,int elapsed,Map<UUID,String> roster,Set<UUID> eliminated,
                      Map<String,Integer> scores,List<Capture> captures,String statsJson) {
            require(g!=null && g.paid,"paid only");
            require(elapsed>=0 && elapsed<g.maxSeconds,"elapsedSeconds");
            require(roster!=null && roster.size()<=16
                    && roster.containsKey(g.host) && g.roster.keySet().containsAll(roster.keySet())
                    && new HashSet<>(roster.values()).equals(g.teams.keySet()),"roster");
            require(eliminated!=null && eliminated.size()<=16 && roster.keySet().containsAll(eliminated),"eliminated");
            require(scores!=null && g.teams.keySet().equals(scores.keySet()),"scores");
            for (Integer score : scores.values()) require(score!=null && score>=0,"scores");
            require(captures!=null && captures.size()<=g.teams.size()-2,"captures");
            Set<String> active=new HashSet<>();
            for (Map.Entry<UUID,String> entry : roster.entrySet()) {
                if (!eliminated.contains(entry.getKey())) active.add(entry.getValue());
            }
            require(active.size()>=2,"active teams");
            Map<String,Integer> takenAt=new HashMap<>();
            Map<String,Integer> minScores=new HashMap<>();
            int prior=0;
            for (Capture c : captures) {
                require(c!=null && roster.containsKey(c.player) && roster.get(c.player).equals(c.attacker)
                        && scores.containsKey(c.target) && !c.attacker.equals(c.target)
                        && c.second>0 && c.second>=prior && c.second<=elapsed
                        && 1+(c.second-1)/g.daySeconds>=g.assaultDay
                        && !active.contains(c.target)
                        && takenAt.put(c.target,c.second)==null,"capture");
                minScores.put(c.attacker,minScores.getOrDefault(c.attacker,0)+3);
                prior=c.second;
            }
            for (Capture c : captures) {
                Integer when=takenAt.get(c.attacker);
                require(when==null || when>=c.second,"eliminated attacker");
            }
            for (Map.Entry<String,Integer> min : minScores.entrySet())
                require(scores.get(min.getKey())>=min.getValue(),"capture score");

            statsSequence=StatsBook.validateCheckpointSnapshot(g,roster,statsJson,elapsed);
            gameCode=g.gameCode;
            configSha256=configHash(g);
            elapsedSeconds=elapsed;
            this.roster=Collections.unmodifiableMap(new TreeMap<>(roster));
            this.eliminated=Collections.unmodifiableSet(new TreeSet<>(eliminated));
            this.scores=Collections.unmodifiableMap(new TreeMap<>(scores));
            this.captures=Collections.unmodifiableList(new ArrayList<>(captures));
            this.statsJson=statsJson;
        }
    }

    public static final class WriteResult {
        public final Path file;
        public final boolean created,directoryForced;
        private WriteResult(Path p,boolean created,boolean dirForced) {
            this.file=p; this.created=created; this.directoryForced=dirForced;
        }
    }

    /** Stages on the same volume, flushes data, commits with ATOMIC_MOVE; never falls back to copying. */
    public WriteResult save(Receipt receipt,State state) throws IOException {
        if (receipt==null || state==null) throw new IllegalArgumentException("Missing checkpoint");
        Path target=file(state.gameCode,receipt);
        Map<String,Object> data=data(receipt,state);
        byte[] bytes=Json.write(fields("schema",1,"sha256",hash(Json.write(data)),"state",data))
                .getBytes(StandardCharsets.UTF_8);
        if (bytes.length>MAX_BYTES) throw new IOException("Checkpoint too large");
        Path lockPath=root.resolve(".checkpoint.lock");
        try (FileChannel fc=FileChannel.open(lockPath,StandardOpenOption.CREATE,StandardOpenOption.WRITE,LinkOption.NOFOLLOW_LINKS);
             FileLock fileLock=fc.tryLock()) {
            if (fileLock==null) throw new IOException("Checkpoint writer busy");
            if (Files.exists(target,LinkOption.NOFOLLOW_LINKS)) {
                if (!Arrays.equals(bytes,read(target))) throw new IOException("Checkpoint identity already used");
                return new WriteResult(target,false,forceDirectory());
            }
            Path tmp=Files.createTempFile(root,".pause-",".tmp");
            try {
                try (FileChannel out=FileChannel.open(tmp,StandardOpenOption.WRITE,LinkOption.NOFOLLOW_LINKS)) {
                    ByteBuffer b=ByteBuffer.wrap(bytes);
                    while (b.hasRemaining()) out.write(b);
                    out.force(true);
                }
                Files.move(tmp,target,StandardCopyOption.ATOMIC_MOVE);
                return new WriteResult(target,true,forceDirectory());
            } finally {
                Files.deleteIfExists(tmp);
            }
        } catch (java.nio.channels.OverlappingFileLockException ex) {
            throw new IOException("Checkpoint writer busy",ex);
        }
    }

    /** Caller independently supplies the expected identity, configuration and saved world receipt. */
    public State load(GameConfig g,Receipt receipt) throws IOException {
        require(g!=null && g.paid && receipt!=null,"missing paid game or receipt");
        byte[] bytes=read(file(g.gameCode,receipt));
        String json=StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
        try {
            Map<?,?> doc=object(Json.parse(json),"schema","sha256","state");
            require(integer(doc.get("schema"),1,1)==1,"schema");
            Map<?,?> data=object(doc.get("state"),"gameCode","checkpointId","generation","worldManifestSha256",
                    "configSha256","status","elapsedSeconds","roster","eliminated","scores","captures","stats");
            require("PAUSED".equals(data.get("status")) && g.gameCode.equals(data.get("gameCode")),"game identity");
            require(receipt.checkpointId.equals(uuid(data.get("checkpointId")))
                    && receipt.generation==integer(data.get("generation"),1,SAFE_INTEGER)
                    && receipt.worldManifestSha256.equals(data.get("worldManifestSha256")),"world receipt");
            require(configHash(g).equals(data.get("configSha256")),"configuration");
            int elapsed=(int)integer(data.get("elapsedSeconds"),0,g.maxSeconds-1);
            Map<UUID,String> roster=new TreeMap<>();
            Map<?,?> rawRoster=map(data.get("roster"),16);
            for (Map.Entry<?,?> e : rawRoster.entrySet()) roster.put(uuid(e.getKey()),text(e.getValue()));
            Set<UUID> eliminated=new TreeSet<>();
            for (Object id : list(data.get("eliminated"),16)) require(eliminated.add(uuid(id)),"duplicate elimination");
            Map<String,Integer> scores=new TreeMap<>();
            for (Map.Entry<?,?> e : map(data.get("scores"),4).entrySet())
                scores.put(text(e.getKey()),(int)integer(e.getValue(),0,Integer.MAX_VALUE));
            List<Capture> captures=new ArrayList<>();
            for (Object row : list(data.get("captures"),4)) {
                Map<?,?> c=object(row,"player","attacker","target","second");
                captures.add(new Capture(uuid(c.get("player")),text(c.get("attacker")),text(c.get("target")),
                        (int)integer(c.get("second"),1,elapsed)));
            }
            State state=new State(g,elapsed,roster,eliminated,scores,captures,text(data.get("stats")));
            require(hash(Json.write(data(receipt,state))).equals(doc.get("sha256")),"checksum");
            return state;
        } catch (IllegalArgumentException ex) {
            throw new IOException("Invalid or incompatible pause checkpoint",ex);
        }
    }

    private Path file(String code,Receipt r) {
        require(code.matches("[A-Z0-9]{4,16}"),"gameCode");
        return root.resolve(code+"-"+r.checkpointId+".pause.json");
    }

    private static byte[] read(Path p) throws IOException {
        if (!Files.isRegularFile(p,LinkOption.NOFOLLOW_LINKS)) throw new IOException("No regular pause checkpoint");
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        try (InputStream in=Files.newInputStream(p,StandardOpenOption.READ,LinkOption.NOFOLLOW_LINKS)) {
            byte[] buf=new byte[4096];
            for (int n; (n=in.read(buf))!=-1;) {
                if (out.size()+n>MAX_BYTES) throw new IOException("Checkpoint too large");
                out.write(buf,0,n);
            }
        }
        return out.toByteArray();
    }

    private boolean forceDirectory() {
        try (FileChannel dir=FileChannel.open(root,StandardOpenOption.READ)) {
            dir.force(true); return true;
        } catch (IOException | UnsupportedOperationException ex) {
            return false;
        }
    }

    private static Map<String,Object> data(Receipt receipt,State state) {
        List<Map<String,Object>> captures=new ArrayList<>();
        for (Capture c : state.captures) captures.add(fields("player",c.player.toString(),
                "attacker",c.attacker,"target",c.target,"second",c.second));
        List<String> eliminated=new ArrayList<>();
        for (UUID id : state.eliminated) eliminated.add(id.toString());
        return fields("gameCode",state.gameCode,"checkpointId",receipt.checkpointId.toString(),
                "generation",receipt.generation,"worldManifestSha256",receipt.worldManifestSha256,
                "configSha256",state.configSha256,"status",state.status,"elapsedSeconds",state.elapsedSeconds,
                "roster",stringRoster(state.roster),"eliminated",eliminated,
                "scores",state.scores,"captures",captures,"stats",state.statsJson);
    }

    private static String configHash(GameConfig g) {
        Map<String,Object> teams=new TreeMap<>();
        for (GameConfig.Team t : g.teams.values()) teams.put(t.id,
                fields("name",t.name,"color",t.color,"world",t.world,
                        "x",t.x,"y",t.y,"z",t.z,"radius",t.radius));
        return hash(Json.write(fields("gameCode",g.gameCode,"host",g.host.toString(),"paid",g.paid,
                "version",g.version,"mode17",g.mode17,"mapId",g.mapId,"world",g.world,"borderRadius",g.borderRadius,
                "daySeconds",g.daySeconds,"maxSeconds",g.maxSeconds,"pvpDay",g.pvpDay,"netherDay",g.netherDay,
                "assaultDay",g.assaultDay,"endDay",g.endDay,"allowTnt",g.allowTnt,"vehicleBuffer",g.vehicleBuffer,
                "captureSeconds",g.captureSeconds,"teams",teams,"originalRoster",stringRoster(g.roster))));
    }

    private static Map<String,Object> fields(Object... kv) {
        Map<String,Object> obj=new LinkedHashMap<>();
        for (int i=0;i<kv.length;i+=2) obj.put((String)kv[i],kv[i+1]);
        return obj;
    }

    private static Map<String,String> stringRoster(Map<UUID,String> roster) {
        Map<String,String> out=new TreeMap<>();
        for (Map.Entry<UUID,String> e : roster.entrySet()) out.put(e.getKey().toString(),e.getValue());
        return out;
    }

    private static String hash(String payload) {
        try {
            byte[] bytes=MessageDigest.getInstance("SHA-256").digest(payload.getBytes(StandardCharsets.UTF_8));
            StringBuilder h=new StringBuilder(64);
            for (byte b : bytes) {
                h.append(Character.forDigit((b & 255) >>> 4,16));
                h.append(Character.forDigit(b & 15,16));
            }
            return h.toString();
        } catch (NoSuchAlgorithmException ex) {
            throw new AssertionError(ex);
        }
    }

    private static Map<?,?> object(Object value,String... fields) {
        Map<?,?> m=map(value,fields.length);
        require(m.size()==fields.length && m.keySet().containsAll(Arrays.asList(fields)),"fields");
        return m;
    }

    private static Map<?,?> map(Object value,int max) {
        require(value instanceof Map && ((Map<?,?>)value).size()<=max,"object");
        return (Map<?,?>)value;
    }

    private static List<?> list(Object value,int max) {
        require(value instanceof List && ((List<?>)value).size()<=max,"array");
        return (List<?>)value;
    }

    private static long integer(Object value,long min,long max) {
        require(value instanceof Long || value instanceof Integer,"integer");
        long n=((Number)value).longValue();
        require(n>=min && n<=max,"range");
        return n;
    }

    private static String text(Object value) {
        require(value instanceof String,"text");
        return (String)value;
    }

    private static UUID uuid(Object value) {
        String id=text(value);
        require(id.matches("[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}"),"uuid");
        return UUID.fromString(id);
    }

    private static void require(boolean valid,String field) {
        if (!valid) throw new IllegalArgumentException("Invalid checkpoint field: "+field);
    }
}