package shop.arcadialife.fk.proxy;

import com.velocitypowered.api.network.ProtocolVersion;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.*;
import shop.arcadialife.fk.common.Json;

/** Temporary, explicit test allowlist. It is not a game membership service. */
final class QaSlots {
    static final QaSlots OFF=new QaSlots(Instant.EPOCH,Set.of(),Map.of());
    private static final int MAX_BYTES=4096;
    private static final Duration MAX_LIFETIME=Duration.ofMinutes(15);
    private final Instant expires;
    private final Set<UUID> players;
    private final Map<String,String> versions;

    private QaSlots(Instant expires,Set<UUID> players,Map<String,String> versions){
        this.expires=expires;
        this.players=Set.copyOf(players);
        this.versions=Map.copyOf(versions);
    }

    static QaSlots load(String filename,Instant now){
        if(filename==null || filename.isBlank()) return OFF;
        try{
            Path p=Path.of(filename);
            if(!p.isAbsolute() || !Files.isRegularFile(p,LinkOption.NOFOLLOW_LINKS)) return OFF;
            try(var in=Files.newInputStream(p,LinkOption.NOFOLLOW_LINKS)){
                byte[] bytes=in.readNBytes(MAX_BYTES+1);
                if(bytes.length>MAX_BYTES) return OFF;
                return parse(new String(bytes,StandardCharsets.UTF_8),now);
            }
        } catch(IOException | IllegalArgumentException | SecurityException ex){
            return OFF;
        }
    }

    static QaSlots parse(String json,Instant now){
        if(json==null || json.length()>MAX_BYTES) return OFF;
        try{
            Map<String,Object> spec=Json.parseObject(json);
            if(!spec.keySet().equals(Set.of("expiresAt","players","slots"))
                    || !(spec.get("expiresAt") instanceof String expires)
                    || !(spec.get("players") instanceof List<?> players)
                    || !(spec.get("slots") instanceof Map<?,?> slots)
                    || !expires.endsWith("Z") || players.isEmpty() || players.size()>16
                    || slots.isEmpty() || slots.size()>2) return OFF;
            Instant deadline=Instant.parse(expires);
            if(!deadline.isAfter(now) || deadline.isAfter(now.plus(MAX_LIFETIME))) return OFF;
            Set<UUID> allowed=new HashSet<>();
            for(Object id:players){
                if(!(id instanceof String key)) return OFF;
                UUID uuid=UUID.fromString(key);
                if(!uuid.toString().equals(key) || !allowed.add(uuid)) return OFF;
            }
            Map<String,String> versions=new HashMap<>();
            for(var slot:slots.entrySet()){
                if(!(slot.getKey() instanceof String name) || !knownSlot(name)
                        || !(slot.getValue() instanceof String version) || protocol(version)<0) return OFF;
                versions.put(name,version);
            }
            return new QaSlots(deadline,allowed,versions);
        } catch(IllegalArgumentException | DateTimeParseException ex){
            return OFF;
        }
    }

    static boolean knownSlot(String slot) {
        return "fk-1".equals(slot) || "fk-2".equals(slot);
    }

    static boolean localBackend(InetSocketAddress target){
        return target!=null && "127.0.0.1".equals(target.getHostString())
            && (target.isUnresolved() || "127.0.0.1".equals(target.getAddress().getHostAddress()));
    }

    private static int protocol(String version){
        return switch(version){
            case "1.7.10" -> ProtocolVersion.MINECRAFT_1_7_6.getProtocol();
            case "1.8.9" -> ProtocolVersion.MINECRAFT_1_8.getProtocol();
            case "26.3" -> ProtocolVersion.MINECRAFT_26_3.getProtocol();
            default -> -1;
        };
    }

    String grant(String slot,UUID id,InetSocketAddress target,Instant now){
        String version=versions.get(slot);
        if(version==null || id==null || !players.contains(id) || !now.isBefore(expires) || !localBackend(target)) return null;
        return Json.write(Map.of("slot",slot,"uuid",id.toString(),"allowed",true,"version",version,"protocol",protocol(version)));
    }
}
