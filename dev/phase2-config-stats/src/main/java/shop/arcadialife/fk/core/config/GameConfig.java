package shop.arcadialife.fk.core.config;

import shop.arcadialife.fk.common.Json;
import java.io.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;

/** Schema 1 for a fresh match. Fail closed: no implicit repair, no secret in errors. */
public final class GameConfig {
    private static final int LIMIT = 65536;
    private static final List<String> COLORS = Arrays.asList(
        "BLACK","DARK_BLUE","DARK_GREEN","DARK_AQUA","DARK_RED","DARK_PURPLE","GOLD","GRAY",
        "DARK_GRAY","BLUE","GREEN","AQUA","RED","LIGHT_PURPLE","YELLOW","WHITE");
    public final String gameCode, version, mapId, world;
    public final boolean paid, mode17, allowTnt;
    public final int daySeconds, maxSeconds, pvpDay, netherDay, assaultDay, endDay, captureSeconds;
    public final int borderRadius, vehicleBuffer;
    public final UUID host;
    public final Map<UUID,String> roster;
    public final Map<String,Team> teams;
    private final String token;

    public static final class Team {
        public final String id, name, color, world;
        public final int x, y, z, radius;
        public final Set<UUID> members;
        private Team(Object input, String world, int border, boolean modern) {
            Map<?,?> team = object(input,"id","name","color","members","base");
            id = string(team,"id","[a-z][a-z0-9_-]{0,15}");
            name = string(team,"name","[\\p{L}\\p{N}][\\p{L}\\p{N} _-]{0,23}");
            require(name.equals(name.trim()),"name");
            color = string(team,"color","[A-Z_]{1,16}");
            require(COLORS.contains(color),"color");
            this.world = world;
            Map<?,?> b = object(team.get("base"),"x","y","z","radius");
            radius = number(b,"radius",1,border-1);
            int reach = border - radius - 1;
            x = number(b,"x",-reach,reach);
            z = number(b,"z",-reach,reach);
            y = number(b,"y",modern ? -64 : 0,modern ? 317 : 253);
            Set<UUID> users = new LinkedHashSet<>();
            for (Object member : list(team,"members",1,16)) {
                require(users.add(uuid(member)),"duplicate member");
            }
            members = Collections.unmodifiableSet(users);
        }
    }

    /** At most 64 KiB, strictly UTF-8. Never follow a final-component symlink. */
    public static GameConfig read(Path file) throws IOException {
        if (!Files.isRegularFile(file,LinkOption.NOFOLLOW_LINKS)) throw new IOException("Missing game.json");
        ByteArrayOutputStream data = new ByteArrayOutputStream();
        try (InputStream in = Files.newInputStream(file,StandardOpenOption.READ,LinkOption.NOFOLLOW_LINKS)) {
            byte[] buf = new byte[4096];
            for (int n; (n=in.read(buf))!=-1;) {
                require(data.size()+n <= LIMIT,"size");
                data.write(buf,0,n);
            }
        }
        return parse(StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(data.toByteArray())).toString());
    }

    public static GameConfig parse(String text) {
        require(text != null && text.length() <= LIMIT && text.getBytes(StandardCharsets.UTF_8).length <= LIMIT,"size");
        Object parsed;
        try { parsed=Json.parse(text); }
        catch (IllegalArgumentException ex) { throw new IllegalArgumentException("Invalid game.json syntax"); }
        return new GameConfig(parsed);
    }

    private GameConfig(Object input) {
        Map<?,?> root = object(input,"schema","gameCode","version","mode17","host","paid","map","rules","teams","api");
        number(root,"schema",1,1);
        gameCode = string(root,"gameCode","[A-Z0-9]{4,16}");
        version = string(root,"version","1\\.7\\.10|1\\.8\\.9|26\\.3");
        paid = bool(root,"paid");
        mode17 = bool(root,"mode17");
        require(mode17 == "1.7.10".equals(version),"mode17");
        host = uuid(root.get("host"));
        Map<?,?> map = object(root.get("map"),"id","world","borderRadius");
        mapId = string(map,"id","[a-zA-Z0-9_-]{1,64}");
        world = string(map,"world","[a-zA-Z0-9_-]{1,64}");
        borderRadius = number(map,"borderRadius",4,29999984);
        Map<?,?> r = object(root.get("rules"),"daySeconds","maxSeconds","pvpDay","netherDay",
                            "assaultDay","endDay","captureSeconds","allowTnt","vehicleBuffer");
        maxSeconds=number(r,"maxSeconds",1,paid ? 21600 : 7200);
        daySeconds=number(r,"daySeconds",1,86400);
        pvpDay=number(r,"pvpDay",1,100000);
        netherDay=number(r,"netherDay",pvpDay,100000);
        assaultDay=number(r,"assaultDay",netherDay,100000);
        endDay=number(r,"endDay",assaultDay,100000);
        captureSeconds=number(r,"captureSeconds",1,maxSeconds);
        allowTnt=bool(r,"allowTnt");
        vehicleBuffer=number(r,"vehicleBuffer",0,128);
        Map<String,Team> groups = new LinkedHashMap<>();
        Map<UUID,String> ids = new LinkedHashMap<>();
        for (Object t : list(root,"teams",2,4)) {
            Team team = new Team(t,world,borderRadius,"26.3".equals(version));
            for (Team other : groups.values()) {
                require(!other.color.equals(team.color) && !other.name.equalsIgnoreCase(team.name),"team identity");
                int spacing = Math.max(Math.abs(team.x-other.x),Math.abs(team.z-other.z));
                require(spacing>team.radius+other.radius+vehicleBuffer,"overlapping bases");
            }
            require(groups.put(team.id,team)==null,"duplicate team");
            for (UUID id : team.members) require(ids.put(id,team.id)==null,"duplicate player");
        }
        require(ids.containsKey(host),"host not registered");
        require(ids.size() <= (paid ? 16 : 8),"player cap");
        teams=Collections.unmodifiableMap(groups);
        roster=Collections.unmodifiableMap(ids);
        Map<?,?> api=object(root.get("api"),"url","token");
        string(api,"url","http://127\\.0\\.0\\.1:30100");
        token=string(api,"token","[A-Za-z0-9_-]{32,128}");
    }

    // Package-private: only the loopback transport should access the per-game token.
    String gameToken() { return token; }

    private static Map<?,?> object(Object value,String... fields) {
        require(value instanceof Map,"object");
        Map<?,?> obj=(Map<?,?>)value;
        require(obj.size()==fields.length && obj.keySet().containsAll(Arrays.asList(fields)),"schema");
        return obj;
    }
    private static List<?> list(Map<?,?> m,String field,int min,int max) {
        Object v=m.get(field);
        require(v instanceof List,field);
        List<?> items=(List<?>)v;
        require(items.size()>=min && items.size()<=max,field);
        return items;
    }
    private static int number(Map<?,?> m,String field,int min,int max) {
        Object v=m.get(field);
        require(v instanceof Long && (Long)v>=min && (Long)v<=max,field);
        return ((Long)v).intValue();
    }
    private static boolean bool(Map<?,?> m,String field) {
        Object v=m.get(field);
        require(v instanceof Boolean,field);
        return (Boolean)v;
    }
    private static String string(Map<?,?> m,String field,String pattern) {
        Object v=m.get(field);
        require(v instanceof String && ((String)v).matches(pattern),field);
        return (String)v;
    }
    private static UUID uuid(Object value) {
        require(value instanceof String && ((String)value).matches(
            "(?i)[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}"),"uuid");
        UUID id=UUID.fromString((String)value);
        require(!id.equals(new UUID(0,0)),"zero uuid");
        return id;
    }
    private static void require(boolean valid,String field) {
        if(!valid) throw new IllegalArgumentException("Invalid game.json: "+field);
    }
}