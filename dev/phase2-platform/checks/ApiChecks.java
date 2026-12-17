package shop.arcadialife.fk.platform;
import org.bukkit.event.*;
import java.util.*;
import java.lang.reflect.Method;
import java.io.DataInputStream;

public class ApiChecks {
    static int checks;
    static void ok(boolean b) {if(!b)throw new AssertionError("case "+(checks+1));checks++;}
    public static void main(String[] args) throws Exception {
        ok(SlotPlugin.modernApi("26.3.build.277-stable"));
        ok(!SlotPlugin.modernApi("26.30.build.277-stable"));
        ok(!SlotPlugin.modernApi("26.3.1"));
        ok(!SlotPlugin.modernApi("1.8.8-R0.1"));
        ok(Sidebar.time(0).equals("00:00"));
        ok(Sidebar.time(7200).equals("120:00"));
        ok(Sidebar.trim("ABCDEFGHIJKLMNOP",9).equals("ABCDEFGHI"));
        ok(Sidebar.trim("abc\u00a7r\nHello",9).equals("abcHello"));
        ok(Sidebar.trim("12345678\ud83c\udfc1",9).equals("12345678"));
        ok(Sidebar.trim("1234567\ud83c\udfc1",9).length()==9);
        ok(Sidebar.label("ASSAULT").equals("Assaut"));
        ok(Sidebar.label("PREPARATION").equals("Preparation"));
        ok(Sidebar.label("FINISHED").equals("Termine"));
        ok(TeamLines.list("\u00a7c","Rouges","ArcFKBot7").equals("\u00a7c[R]ArcFKBot7"));
        ok(TeamLines.list("\u00a7c","Rouges","abcdefghijklmnop").equals("abcdefghijklmnop"));
        ok(TeamLines.body(new String[]{"team","un","test"}).equals("un test"));
        ok(TeamLines.body(new String[]{"team","a\nb"})==null);
        ok(TeamLines.body(new String[]{"team","a\u00a7eb"})==null);
        ok(TeamLines.body(new String[]{"team"})==null);
        ok(!TeamLines.receive(null,null,false,false));
        ok(!TeamLines.receive("red","blue",false,false));
        ok(!TeamLines.receive("red","red",true,false));
        ok(!TeamLines.receive("red","red",false,true));
        ok(TeamLines.receive("red","red",false,false));
        Map<String,Set<String>> methods=new TreeMap<>();
        for(Class<?> listener:new Class<?>[]{SlotListener.class,Spectators.class,Sidebar.class}) for(Method m:listener.getDeclaredMethods()){
            EventHandler h=m.getAnnotation(EventHandler.class);
            if(h==null) continue;
            Class<?> ev=m.getParameterTypes()[0];
            ok(Event.class.isAssignableFrom(ev));
            if(Cancellable.class.isAssignableFrom(ev)) ok(h.ignoreCancelled());
            methods.computeIfAbsent(ev.getSimpleName(),k->new HashSet<>()).add(h.priority().name());
        }
        for(String event:new String[]{"EntityDamageEvent","BlockPlaceEvent","BlockBreakEvent"}) {
            ok(methods.get(event).containsAll(Arrays.asList("HIGHEST","MONITOR")));
        }
        for(String event:new String[]{"PlayerPortalEvent","PlayerTeleportEvent","PlayerInteractEvent"}) {
            ok(methods.get(event).contains("HIGHEST"));
        }
        ok(methods.get("PlayerDeathEvent").contains("MONITOR"));
        ok(methods.get("PlayerJoinEvent").contains("MONITOR"));
        ok(methods.get("InventoryClickEvent").contains("HIGHEST"));
        ok(!ServiceLoader.load(GameBinding.Factory.class).iterator().hasNext());
        try(DataInputStream d=new DataInputStream(SlotListener.class.getResourceAsStream("SlotListener.class"))) {
            ok(d.readInt()==0xCAFEBABE); d.readUnsignedShort(); ok(d.readUnsignedShort()==Integer.parseInt(args[0]));
        }
        System.out.println("PASS "+checks+" compiled API checks, class version "+args[0]+": "+methods);
    }
}
