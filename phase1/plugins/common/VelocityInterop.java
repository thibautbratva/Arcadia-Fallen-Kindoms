import com.velocitypowered.api.network.ProtocolVersion;
import com.velocitypowered.api.util.GameProfile;
import com.velocitypowered.proxy.connection.PlayerDataForwarding;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.UUID;
import shop.arcadialife.fk.common.AccessPolicy;
import shop.arcadialife.fk.common.ForwardingGuard;

/** Exercises the encoder from the real proxy jar, without starting a server. */
public final class VelocityInterop {
    public static void main(String[] args) {
        UUID id = UUID.fromString("12345678-4321-1234-8012-bbbbccccdddd");
        GameProfile p = new GameProfile(id,"FKTest",Collections.singletonList(
            new GameProfile.Property("textures","fixture","")));
        String key = "test-only-" + UUID.randomUUID().toString();
        String wire = PlayerDataForwarding.createBungeeGuardForwardingAddress(
            "play.example.org", "127.0.0.1", p, key.getBytes(StandardCharsets.UTF_8));
        if (!ForwardingGuard.verify(wire, key)) throw new AssertionError("Velocity wire");
        if (ForwardingGuard.verify(wire, key+"x")) throw new AssertionError("bad key");
        if (ForwardingGuard.verify(PlayerDataForwarding.createLegacyForwardingAddress(
                "play.example.org","127.0.0.1",p),key)) throw new AssertionError("missing token");
        System.out.println("OK: Velocity BungeeGuard + token mismatch + unsigned legacy rejected");
        String[] versions = {"1.7.10","1.8.9","26.3"};
        int[] ids = { ProtocolVersion.MINECRAFT_1_7_6.getProtocol(),
                    ProtocolVersion.MINECRAFT_1_8.getProtocol(), ProtocolVersion.MINECRAFT_26_3.getProtocol() };
        for (int i=0;i<ids.length;i++) {
            String grant = "{\"slot\":\"fk-1\",\"uuid\":\""+id+"\",\"allowed\":true,\"version\":\""
                    + versions[i] + "\",\"protocol\":" + ids[i] + "}";
            for (int j=0;j<ids.length;j++)
                if (AccessPolicy.check("fk-1",id,ids[j],grant).allowed != (i==j))
                    throw new AssertionError("Version mismatch "+i+"/"+j);
            System.out.println("OK: access "+versions[i]+" / "+ids[i]+" x3");
        }
    }
}
