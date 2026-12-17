package shop.arcadialife.fk.platform;
import java.nio.file.*;
import java.util.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static shop.arcadialife.fk.platform.GameBinding.*;

public final class AssemblyChecks {
    static int checks;
    static void ok(boolean b) { if(!b) throw new AssertionError("case "+(checks+1)); checks++; }
    public static void main(String[] args) throws Exception {
        boolean legacy=args[0].equals("legacy");
        Iterator<Factory> providers=ServiceLoader.load(Factory.class).iterator();
        ok(providers.hasNext());
        Factory factory=providers.next();
        ok(!providers.hasNext());
        ok(factory.getClass().getName().equals("shop.arcadialife.fk.core.binding.FkFactory"));
        String s=new String(Files.readAllBytes(Paths.get(args[1])),UTF_8);
        Path dir=Files.createDirectories(Paths.get(args[2]));
        Path file=dir.resolve("game.json");
        UUID host=UUID.fromString("10000000-0000-4000-8000-000000000001");
        UUID blue=UUID.fromString("10000000-0000-4000-8000-000000000003");
        for(String v:new String[]{"1.7.10","1.8.9","26.3"}){
            String json=s.replace("1.8.9",v).replace("\"mode17\": false","\"mode17\": "+v.equals("1.7.10"));
            Files.write(file,json.getBytes(UTF_8));
            if (legacy==v.equals("26.3")) {
                try(GameBinding ignored=factory.open(file,legacy)) { throw new AssertionError("wrong version accepted"); }
                catch(IllegalArgumentException expected){ checks++; }
                continue;
            }
            try(GameBinding binding=factory.open(file,legacy)) {
                Bridge b=new Bridge(binding,()->{throw new AssertionError("runtime failure");});
                ok(b.mode17()==v.equals("1.7.10"));
                ok(!b.command(blue,new String[]{"start"},name->null));
                ok(b.command(host,new String[]{"start"},name->null));
                Point redBase=new Point("world","NORMAL",-150,72,40);
                Point blueBase=new Point("world","NORMAL",150,69,40);
                ok(!b.damage(host,blue));
                ok(b.change(host,redBase,Action.BUILD,"STONE"));
                ok(!b.change(host,blueBase,Action.BREAK,"STONE"));
                ok(!b.travel(host,redBase,new Point("world_nether","NETHER",0,70,0)));
                b.position(host,redBase); b.position(blue,blueBase);
                for(int i=0;i<1200;i++) b.tick();
                ok(b.damage(host,blue));
                b.damageApplied(host,blue,3.0);
                b.blockApplied(host,redBase,Action.BREAK,"COAL_ORE");
                b.leave(blue);
                ok(b.command(host,new String[]{"stop"},name->null));
                ok(!b.damage(host,blue));
            }
        }
        System.out.println("PASS "+checks+" isolated QA service checks "+args[0]+", JVM "+System.getProperty("java.version"));
    }
}
