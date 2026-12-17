import org.bukkit.*;
import org.bukkit.event.*;
import org.bukkit.plugin.java.JavaPlugin;
import org.spigotmc.event.player.PlayerSpawnLocationEvent;
public class FKSpawn extends JavaPlugin implements Listener {
  @Override public void onEnable(){getServer().getPluginManager().registerEvents(this,this);}
  @EventHandler(priority=EventPriority.HIGHEST) public void spawn(PlayerSpawnLocationEvent e){
    World w=e.getSpawnLocation().getWorld();
    if(e.getPlayer().hasPlayedBefore()||w==null||!w.getName().equals("lisiere"))return;
    if(!w.loadChunk(0,0,false))throw new IllegalStateException("Lisiere spawn chunk missing");
    if(w.getBlockAt(0,69,0).getType()!=Material.STONE||w.getBlockAt(0,70,0).getType()!=Material.AIR||w.getBlockAt(0,71,0).getType()!=Material.AIR)throw new IllegalStateException("Lisiere spawn is not safe");
    e.setSpawnLocation(new Location(w,0.5,70,0.5));
    getLogger().info("LISIERE_FIRST_SPAWN_SAFE y=70");
  }
}
