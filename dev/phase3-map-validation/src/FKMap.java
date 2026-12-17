import org.bukkit.*;
import org.bukkit.plugin.java.JavaPlugin;
import java.util.*;

public class FKMap extends JavaPlugin {
  int[] seeds={2129789,2234518,2339247,2443976};
  String[] names={"vallee","plateaux","lisiere","cote"};
  int[][] bases={{-280,-280},{280,-280},{280,280},{-280,280}};
  boolean clean(World w,int x,int z) {
    int y=w.getHighestBlockYAt(x,z);
    Material top=w.getBlockAt(x,y-1,z).getType();
    return y>=64 && (top==Material.GRASS||top==Material.DIRT||top==Material.STONE||top==Material.SAND);
  }
  int zone(World w,int x,int z,int r) {
    int score=0,lo=255,hi=0;
    for(int dx=-r;dx<=r;dx+=8)for(int dz=-r;dz<=r;dz+=8){
      if(clean(w,x+dx,z+dz))score++;
      int y=w.getHighestBlockYAt(x+dx,z+dz);lo=Math.min(lo,y);hi=Math.max(hi,y);
    }
    return score*5-(hi-lo)*2;
  }
  public void onEnable(){Bukkit.getScheduler().runTask(this,()->{
    try{
      int best=-1000000;World finalist=null;String finalName="";
      for(int i=0;i<names.length;i++){
        World w=new WorldCreator(names[i]).seed(seeds[i]).type(WorldType.NORMAL).generateStructures(false).createWorld();
        int min=1000000,max=-1000000;
        for(int[] b:bases){int s=zone(w,b[0],b[1],32);min=Math.min(min,s);max=Math.max(max,s);}
        int score=min*3-max+zone(w,0,0,16);
        getLogger().info("CANDIDATE "+names[i]+" score="+score+" min="+min+" max="+max);
        if(score>best){if(finalist!=null)Bukkit.unloadWorld(finalist,false);best=score;finalist=w;finalName=names[i];}else Bukkit.unloadWorld(w,false);
      }
      World w=finalist;
      w.getWorldBorder().setCenter(0,0);w.getWorldBorder().setSize(1200);
      int y=w.getHighestBlockYAt(0,0)+1;
      pad(w,0,y,0,4);w.setSpawnLocation(0,y+1,0);
      int n=0;
      for(int[] b:bases){
        int x=b[0],z=b[1], h=w.getHighestBlockYAt(x,z)+1;
        byte[] color={14,11,13,4};
        pad(w,x,h,z,6);
        for(int i=-6;i<=6;i++){w.getBlockAt(x+i,h+1,z-6).setTypeIdAndData(35,color[n],false);w.getBlockAt(x+i,h+1,z+6).setTypeIdAndData(35,color[n],false);}
        org.bukkit.block.Block chest=w.getBlockAt(x,h+1,z+2);
        chest.setType(Material.CHEST);
        org.bukkit.inventory.Inventory inv=((org.bukkit.block.Chest)chest.getState()).getBlockInventory();
        inv.addItem(new org.bukkit.inventory.ItemStack(Material.LOG,16),new org.bukkit.inventory.ItemStack(Material.BREAD,8),new org.bukkit.inventory.ItemStack(Material.SAPLING,2));
        if(inv.getItem(0).getAmount()!=16||inv.getItem(1).getAmount()!=8||inv.getItem(2).getAmount()!=2)throw new IllegalStateException("Inventory");
        measure(w,x,z);getLogger().info("BASE "+(++n)+" "+x+" "+(h+1)+" "+z+" starter=log16,bread8,sapling2");
      }
      if(w.getWorldBorder().getSize()!=1200||w.getSpawnLocation().getBlockY()!=y+1)throw new IllegalStateException("Spawn/border");
      w.save();getLogger().info("PASS "+finalName+" seed="+w.getSeed()+" spawn=0,"+(y+1)+",0 border=1200");
    }catch(Exception e){getLogger().severe(e.toString());e.printStackTrace();}
    finally{Bukkit.shutdown();}
  });}
  void measure(World w,int x,int z) {
    int[] count=new int[4];
    int dry=0, trees=0;
    for(int dx=-32;dx<=32;dx+=4)for(int dz=-32;dz<=32;dz+=4) {
      if(clean(w,x+dx,z+dz))dry++;
      int top=w.getHighestBlockYAt(x+dx,z+dz);
      for(int y=top-1;y>=Math.max(52,top-12);y--)if(w.getBlockAt(x+dx,y,z+dz).getType()==Material.LOG){trees++;break;}
      for(int y=5;y<=48;y++){
        Material m=w.getBlockAt(x+dx,y,z+dz).getType();
        if(m==Material.IRON_ORE)count[0]++;else if(m==Material.COAL_ORE)count[1]++;else if(m==Material.DIAMOND_ORE)count[2]++;else if(m==Material.GOLD_ORE)count[3]++;
      }
    }
    getLogger().info("SAMPLES "+x+" "+z+" columns=289 dry="+dry+" treeColumns="+trees+" ores_iron_coal_diamond_gold="+Arrays.toString(count));
  }
  void pad(World w,int x,int y,int z,int r){
    for(int dx=-r;dx<=r;dx++)for(int dz=-r;dz<=r;dz++){
      for(int i=y-4;i<=y;i++)w.getBlockAt(x+dx,i,z+dz).setType(Material.STONE);
      for(int i=y+1;i<=y+4;i++)w.getBlockAt(x+dx,i,z+dz).setType(Material.AIR);
    }
  }
}


