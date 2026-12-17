import java.nio.file.*;
import java.util.*;
import com.velocitypowered.proxy.config.VelocityConfiguration;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.constructor.SafeConstructor;
public class Offline {
  static int n;
  static void check(boolean yes, String why){ if(!yes)throw new AssertionError(why);n++; }
  static Map<?,?> yaml(Path p) throws Exception {
      var opts = new LoaderOptions(); opts.setAllowDuplicateKeys(false);
      return new Yaml(new SafeConstructor(opts)).load(Files.readString(p));
  }
  static void paper(Path dir, int port) throws Exception {
      Properties props = new Properties(); try(var r=Files.newBufferedReader(dir.resolve("server.properties"))){props.load(r);}
      for(String key:List.of("online-mode","enforce-secure-profile","enable-query","enable-rcon","enable-jmx-monitoring"))
        check("false".equals(props.getProperty(key)),dir+":"+key);
      check("127.0.0.1".equals(props.getProperty("server-ip")), "ip");
      check((""+port).equals(props.getProperty("server-port")), "port");
      check(Boolean.TRUE.equals(((Map<?,?>)yaml(dir.resolve("spigot.yml")).get("settings")).get("bungeecord")),"legacy");
      var proxies=(Map<?,?>)yaml(dir.resolve("config/paper-global.yml")).get("proxies");
      check(Boolean.TRUE.equals(((Map<?,?>)proxies.get("bungee-cord")).get("online-mode")),"online via proxy");
      check(Boolean.FALSE.equals(((Map<?,?>)proxies.get("velocity")).get("enabled")),"modern disabled");
  }
  public static void main(String[] args) throws Exception {
      Path root=Path.of(args[0]);
      Path temp=Files.createTempDirectory(Path.of("."),"conf-");
      Path cfg=Files.copy(root.resolve("servers/velocity/velocity.toml"),temp.resolve("velocity.toml"));
      String testKey=UUID.randomUUID().toString()+UUID.randomUUID();
      Files.writeString(Path.of("forwarding.secret"),testKey,StandardOpenOption.CREATE_NEW);
      Files.writeString(temp.resolve("forwarding.secret"),testKey,StandardOpenOption.CREATE_NEW);
      var v=VelocityConfiguration.read(cfg);
      check(v.validate(),"velocity");
      check(v.getBind().getHostString().equals("127.0.0.1") && v.getBind().getPort()==25565,"bind");
      check(v.isOnlineMode(),"auth"); check(!v.isQueryEnabled(),"query");
      check(v.getPlayerInfoForwardingMode().name().equals("BUNGEEGUARD"),"guard");
      check(testKey.equals(new String(v.getForwardingSecret(),java.nio.charset.StandardCharsets.UTF_8)), "test key read");
      check(v.getServers().equals(Map.of("lobby","127.0.0.1:30000","fk-1","127.0.0.1:30001","fk-2","127.0.0.1:30002")), "routing");
      check(v.getAttemptConnectionOrder().equals(List.of("lobby")),"lobby only");
      check(v.getForcedHosts().isEmpty(),"forced hosts");
      check(!v.isBungeePluginChannelEnabled(),"backend switching");
      paper(root.resolve("servers/lobby"),30000);
      for(int i=1;i<=2;i++)paper(root.resolve("servers/slots/fk-"+i),30000+i);
      System.out.println("PASS "+n+" checks Velocity parser + Paper YAML/properties, no server launched");
  }
}