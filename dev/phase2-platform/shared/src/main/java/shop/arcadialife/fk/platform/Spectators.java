package shop.arcadialife.fk.platform;
import org.bukkit.GameMode;
import org.bukkit.entity.Player;
import org.bukkit.event.*;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.event.player.*;
import java.util.*;
import static org.bukkit.event.EventPriority.*;

/** Only for a disposable FK slot. Previous state restored before logout or shutdown. */
@SuppressWarnings("deprecation")
final class Spectators implements Listener {
    private final Bridge bridge;
    private final Map<UUID,Previous> prior=new HashMap<>();
    static final class Previous {
        final GameMode mode;
        final boolean allow, flying;
        final Set<UUID> hiddenFrom=new HashSet<>();
        Previous(Player p) { mode=p.getGameMode(); allow=p.getAllowFlight(); flying=p.isFlying(); }
    }
    Spectators(Bridge b){bridge=b;}
    void update(Player p) {
        UUID id=p.getUniqueId();
        if(!bridge.isSpectator(id)) {restore(p);return;}
        if(p.isDead()) return;
        boolean first=!prior.containsKey(id);
        Previous prev=prior.computeIfAbsent(id,key->new Previous(p));
        if(!bridge.mode17()) {
            if(p.getGameMode()!=GameMode.SPECTATOR) p.setGameMode(GameMode.SPECTATOR); if(first) note(p);
            return;
        }
        if(p.getGameMode()!=GameMode.ADVENTURE) p.setGameMode(GameMode.ADVENTURE);
        if(!p.getAllowFlight()) {p.setAllowFlight(true);p.setFlying(true);}
        for (Player viewer:p.getServer().getOnlinePlayers())
            if(!viewer.getUniqueId().equals(id) && viewer.canSee(p)) {
                viewer.hidePlayer(p);
                prev.hiddenFrom.add(viewer.getUniqueId());
            }
        if(first) note(p);
    }
    private void note(Player p){p.getServer().getLogger().info("FK_SPECTATOR mode="+p.getGameMode().name()+" allowFlight="+p.getAllowFlight());}
    void restore(Player p) {
        Previous prev=prior.remove(p.getUniqueId());
        if(prev==null) return;
        p.setGameMode(prev.mode);
        p.setAllowFlight(prev.allow);
        if(prev.allow) p.setFlying(prev.flying);
        for(Player viewer:p.getServer().getOnlinePlayers())
            if(prev.hiddenFrom.contains(viewer.getUniqueId())) viewer.showPlayer(p);
    }
    @EventHandler(priority=HIGHEST,ignoreCancelled=true)
    public void interact(PlayerInteractEvent e) {if(bridge.isSpectator(e.getPlayer().getUniqueId()))e.setCancelled(true);}
    @EventHandler(priority=HIGHEST,ignoreCancelled=true)
    public void entity(PlayerInteractEntityEvent e) {if(bridge.isSpectator(e.getPlayer().getUniqueId()))e.setCancelled(true);}
    @EventHandler(priority=HIGHEST,ignoreCancelled=true)
    public void drop(PlayerDropItemEvent e) {if(bridge.isSpectator(e.getPlayer().getUniqueId()))e.setCancelled(true);}
    @EventHandler(priority=HIGHEST,ignoreCancelled=true)
    public void pickup(PlayerPickupItemEvent e) {if(bridge.isSpectator(e.getPlayer().getUniqueId()))e.setCancelled(true);}
    @EventHandler(priority=HIGHEST,ignoreCancelled=true)
    public void click(InventoryClickEvent e) {if(bridge.isSpectator(e.getWhoClicked().getUniqueId()))e.setCancelled(true);}
    @EventHandler(priority=MONITOR)
    public void quit(PlayerQuitEvent e) { restore(e.getPlayer()); }
    @EventHandler(priority=MONITOR)
    public void joined(PlayerJoinEvent e) { update(e.getPlayer()); }
}
