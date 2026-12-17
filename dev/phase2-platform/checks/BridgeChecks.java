package shop.arcadialife.fk.platform;

import java.util.UUID;
import static shop.arcadialife.fk.platform.GameBinding.*;

public final class BridgeChecks {
    static int checks;
    static final UUID A=UUID.fromString("00000000-0000-0000-0000-000000000001");
    static final UUID B=UUID.fromString("00000000-0000-0000-0000-000000000002");
    static void ok(boolean b) { if(!b) throw new AssertionError("case "+(checks+1)); checks++; }
    static class Fake implements GameBinding {
        boolean allow; boolean fail; int calls;
        double hp; String material; UUID actor,target;
        public boolean canDamage(UUID a, UUID v) { actor=a;target=v; return allow; }
        public boolean canChange(UUID a, Point p, Action ac, String type) {
            material=type;
            if(fail) throw new IllegalStateException("test");
            return allow;
        }
        public boolean canTravel(UUID a, Point from, Point to){return allow;}
        public boolean command(UUID a, Command c, UUID t, String team) { calls++; actor=a; target=t; return allow; }
        public void onDamage(UUID a, UUID v,double hp) { calls++; this.hp=hp; }
        public void onBlock(UUID a, Point p, Action ac, String type) { calls++; material=type; }
        public void onDeath(UUID v,UUID k) {}
        public void position(UUID actor, Point p){ this.actor=actor; } public void leave(UUID actor){ this.actor=null; } public void tick(){}
        public void close(){}
    }
    public static void main(String[] args) {
        Fake f=new Fake(); Bridge b=new Bridge(f,()->{});
        Point p=new Point("world", "NORMAL",-2,70,1);
        Point n=new Point("world_nether","NETHER", 2,36,-4);
        ok(!b.change(A,p,Action.BUILD,"STONE"));
        ok(!b.damage(A,B));
        ok(!b.travel(A,p,n));
        f.allow=true;
        ok(b.change(A,p,Action.BUILD,"STONE"));
        ok("STONE".equals(f.material));
        ok(b.damage(A,B) && A.equals(f.actor) && B.equals(f.target));
        ok(b.damage(null,B) && f.actor==null);
        ok(!b.damage(A,null));
        ok(!b.travel(A,p,null));
        ok(b.travel(A,p,n));
        ok(!b.change(null,p,Action.BREAK,"STONE"));
        ok(!b.change(A,null,Action.BREAK,"STONE"));
        ok(!b.change(A,p,Action.BREAK,null));
        ok(!b.command(A,new String[]{"op", "test"},name->B));
        ok(!b.command(A,new String[]{"start","extra"},name->B));
        ok(!b.command(A,new String[]{"kick"},name->B));
        ok(!b.command(A,new String[]{"kick","absent"},name->null));
        ok(!b.command(A,new String[]{"assign","test","red","extra"},name->B));
        ok(!b.command(A,new String[]{"assign","test","../red"},name->B));
        ok(!b.command(null,new String[]{"start"},name->B));
        ok(f.calls==0);
        ok(b.command(A,new String[]{"assign","test","blue-1"},name->B) && B.equals(f.target));
        ok(b.command(A,new String[]{"kick","test"},name->B));
        for (String op : new String[]{"start","PAUSE","resume","stop"}) ok(b.command(A,new String[]{op},name->null));
        ok(f.calls==6);
        f.allow=false;
        ok(!b.command(B,new String[]{"start"},name->A) && B.equals(f.actor));
        b.damageApplied(A,B,Double.NaN);b.damageApplied(A,B,Double.POSITIVE_INFINITY);
        b.damageApplied(A,B,-1);b.damageApplied(A,B,0);
        ok(f.calls==7);
        b.damageApplied(A,B,3.75);
        ok(f.calls==8 && f.hp==3.75);
        b.blockApplied(A,p,Action.BREAK,"DIAMOND_ORE");
        ok(f.calls==9 && "DIAMOND_ORE".equals(f.material));
        for(String s:new String[]{"BOAT","OAK_BOAT","MANGROVE_CHEST_BOAT","BAMBOO_RAFT","BAMBOO_CHEST_RAFT","MINECART","HOPPER_MINECART","STORAGE_MINECART"})ok(Bridge.vehicle(s));
        for(String s:new String[]{"BOAT_ITEM_FRAME","STONE","MINECART_TRACK","OAK_PLANKS"})ok(!Bridge.vehicle(s));
        b.position(A,p);ok(A.equals(f.actor));b.position(A,null);ok(f.actor==null);b.position(B,n);b.leave(B);ok(f.actor==null); f.allow=true;f.fail=true;
        ok(!b.change(A,p,Action.BUILD,"STONE"));
        ok(!b.damage(A,B) && !b.travel(A,p,n) && !b.command(A,new String[]{"start"},name->B));
        ok(!new Bridge(null,()->{}).damage(A,B));
        System.out.println("PASS "+checks+" pure bridge checks");
    }
}
