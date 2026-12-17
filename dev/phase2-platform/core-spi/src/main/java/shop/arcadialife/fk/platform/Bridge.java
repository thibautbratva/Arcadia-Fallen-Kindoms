package shop.arcadialife.fk.platform;
import java.util.Locale;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import java.util.function.Function;
import static shop.arcadialife.fk.platform.GameBinding.*;

/** Fail closed for gameplay requests without inventing phase or team policy. */
public final class Bridge {
    private final GameBinding binding;
    private final Runnable report;
    private boolean failed;
    public Bridge(GameBinding binding, Runnable report) { this.binding=binding; this.report=report; }
    private boolean call(BooleanSupplier op) {
        if(failed || binding==null) return false;
        try { return op.getAsBoolean(); }
        catch(RuntimeException e) { failed=true; report.run(); return false; }
    }
    private static boolean valid(Point p) {
        return p!=null && p.world!=null && !p.world.isEmpty() && p.environment!=null && !p.environment.isEmpty();
    }
    public boolean damage(UUID a, UUID victim) {
        return victim!=null && call(()->binding.canDamage(a,victim));
    }
    public boolean change(UUID a, Point p, Action ac, String type) {
        return a!=null && valid(p) && ac!=null && type!=null && !type.isEmpty()
              && call(()->binding.canChange(a,p,ac,type));
    }
    public boolean travel(UUID a, Point from, Point to) {
        return a!=null && valid(from) && valid(to) && call(()->binding.canTravel(a,from,to));
    }
    public boolean command(UUID actor, String[] args, Function<String,UUID> resolve) {
        if (actor==null || args==null || args.length==0 || args[0]==null) return false;
        final Command c;
        try { c=Command.valueOf(args[0].toUpperCase(Locale.ROOT)); }
        catch (IllegalArgumentException ex) { return false; }
        int count=c==Command.ASSIGN?3:c==Command.KICK?2:1;
        if(args.length!=count) return false;
        if(count>1 && (args[1]==null || !args[1].matches("[a-zA-Z0-9_]{1,16}"))) return false;
        if(count==3 && (args[2]==null || !args[2].matches("[a-zA-Z0-9_-]{1,32}"))) return false;
        return call(()->{
            UUID target=count==1?null:resolve.apply(args[1]);
            if (count>1 && target==null) return false;
            return binding.command(actor,c,target,count==3?args[2]:null);
        });
    }
    public void damageApplied(UUID a, UUID victim, double hp) {
        if(victim!=null && Double.isFinite(hp) && hp>0)
            call(()->{binding.onDamage(a,victim,hp);return true;});
    }
    public void blockApplied(UUID a, Point p, Action ac, String type) {
        if(a!=null && valid(p) && ac!=null && type!=null && !type.isEmpty())
            call(()->{binding.onBlock(a,p,ac,type);return true;});
    }
    public void died(UUID victim, UUID killer) {
        if (victim!=null) call(()->{binding.onDeath(victim,killer);return true;});
    }
    public void position(UUID player, Point point) {
        if(player==null) return;
        if(!valid(point)) { leave(player); return; }
        call(()->{binding.position(player,point);return true;});
    }
    public void leave(UUID player) {
        if(player!=null) call(()->{binding.leave(player);return true;});
    }
    public boolean isSpectator(UUID player) { return player!=null && call(()->binding.isSpectator(player)); }
    public boolean mode17() { return call(()->binding.mode17()); }
    public void tick() { call(()->{binding.tick();return true;}); }
    public static boolean vehicle(String type) {
        return type!=null && (type.equals("BOAT") || type.equals("MINECART") || type.endsWith("_BOAT") ||
            type.endsWith("_MINECART") || type.endsWith("_RAFT"));
    }
}
