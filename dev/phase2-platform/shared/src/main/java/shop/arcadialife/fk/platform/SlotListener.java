package shop.arcadialife.fk.platform;

import java.util.UUID;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.block.BlockState;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.entity.Projectile;
import org.bukkit.event.*;
import org.bukkit.event.block.*;
import org.bukkit.event.entity.*;
import org.bukkit.event.player.*;
import org.bukkit.inventory.ItemStack;
import static org.bukkit.event.EventPriority.*;
import static shop.arcadialife.fk.platform.GameBinding.Point;

/** Compiled separately against each platform, without sharing Bukkit bytecode. */
public final class SlotListener implements Listener {
    private final Bridge bridge;
    public SlotListener(Bridge bridge) { this.bridge=bridge; }
    static Point point(Location p) {
        if(p==null) return null;
        World w=p.getWorld();
        return w==null?null:new Point(w.getName(), w.getEnvironment().name(),
                                      p.getBlockX(),p.getBlockY(),p.getBlockZ());
    }
    private static UUID id(Object obj) { return obj instanceof Player?((Player)obj).getUniqueId():null; }
    private static UUID attacker(EntityDamageEvent e) {
        if(!(e instanceof EntityDamageByEntityEvent)) return null;
        Entity source=((EntityDamageByEntityEvent)e).getDamager();
        return id(source instanceof Projectile?((Projectile)source).getShooter():source);
    }
    @EventHandler(priority=HIGHEST,ignoreCancelled=true)
    public void damage(EntityDamageEvent e) {
        if(e.getEntity() instanceof Player && !bridge.damage(attacker(e),id(e.getEntity()))) e.setCancelled(true);
    }
    @EventHandler(priority=MONITOR,ignoreCancelled=true)
    public void damageApplied(EntityDamageEvent e) {
        if(e.getEntity() instanceof Player) bridge.damageApplied(attacker(e),id(e.getEntity()),e.getFinalDamage());
    }
    @EventHandler(priority=MONITOR,ignoreCancelled=true)
    public void death(PlayerDeathEvent e) { bridge.died(id(e.getEntity()),id(e.getEntity().getKiller())); }
    private boolean mayPlace(UUID who,Block block) {
        return bridge.change(who,point(block.getLocation()),GameBinding.Action.BUILD,block.getType().name());
    }
    @EventHandler(priority=HIGHEST,ignoreCancelled=true)
    public void place(BlockPlaceEvent e) {
        UUID who=id(e.getPlayer());
        if(!mayPlace(who,e.getBlockPlaced())) {e.setCancelled(true); return;}
        if(e instanceof BlockMultiPlaceEvent) {
            for(BlockState previous:((BlockMultiPlaceEvent)e).getReplacedBlockStates())
                if(!mayPlace(who,previous.getBlock())) {e.setCancelled(true); return;}
        }
    }
    @EventHandler(priority=MONITOR,ignoreCancelled=true)
    public void placed(BlockPlaceEvent e) {
        if(e.canBuild()) bridge.blockApplied(id(e.getPlayer()),point(e.getBlockPlaced().getLocation()),
                                  GameBinding.Action.BUILD,e.getBlockPlaced().getType().name());
    }
    @EventHandler(priority=HIGHEST,ignoreCancelled=true)
    public void destroy(BlockBreakEvent e) {
        if(!bridge.change(id(e.getPlayer()),point(e.getBlock().getLocation()),GameBinding.Action.BREAK,
                       e.getBlock().getType().name())) e.setCancelled(true);
    }
    @EventHandler(priority=MONITOR,ignoreCancelled=true)
    public void destroyed(BlockBreakEvent e) {
        bridge.blockApplied(id(e.getPlayer()),point(e.getBlock().getLocation()),GameBinding.Action.BREAK,
                         e.getBlock().getType().name());
    }
    @EventHandler(priority=HIGHEST,ignoreCancelled=true)
    public void vehicle(PlayerInteractEvent e) {
        if(e.getAction()!=Action.RIGHT_CLICK_BLOCK || e.getClickedBlock()==null) return;
        ItemStack held=e.getItem();
        if(held==null || !Bridge.vehicle(held.getType().name())) return;
        String material=held.getType().name();
        Block clicked=e.getClickedBlock();
        UUID who=id(e.getPlayer());
        if(!bridge.change(who,point(clicked.getLocation()),GameBinding.Action.VEHICLE,material)
                || !bridge.change(who,point(clicked.getRelative(e.getBlockFace()).getLocation()),GameBinding.Action.VEHICLE,material))
            e.setCancelled(true);
    }
    @EventHandler(priority=HIGHEST,ignoreCancelled=true)
    public void teleport(PlayerTeleportEvent e) {
        Point to=point(e.getTo()), from=point(e.getFrom());
        if(to==null || from==null || (!from.world.equals(to.world) &&
                !bridge.travel(id(e.getPlayer()),from,to))) e.setCancelled(true);
    }
    // Portals have a distinct Bukkit HandlerList on Panda 1.8.8 and Paper 26.3.
    @EventHandler(priority=HIGHEST,ignoreCancelled=true)
    public void portal(PlayerPortalEvent e) { teleport(e); }
    @EventHandler(priority=MONITOR,ignoreCancelled=true)
    public void moved(PlayerMoveEvent e) {
        Location a=e.getFrom(), b=e.getTo();
        if(b==null || a.getWorld()!=b.getWorld() || a.getBlockX()!=b.getBlockX() ||
            a.getBlockY()!=b.getBlockY() || a.getBlockZ()!=b.getBlockZ())
            bridge.position(id(e.getPlayer()),point(b));
    }
    @EventHandler(priority=MONITOR,ignoreCancelled=true)
    public void teleported(PlayerTeleportEvent e) { bridge.position(id(e.getPlayer()),point(e.getTo())); }
    @EventHandler(priority=MONITOR,ignoreCancelled=true)
    public void viaPortal(PlayerPortalEvent e) { teleported(e); }
    @EventHandler(priority=MONITOR,ignoreCancelled=true)
    public void quit(PlayerQuitEvent e) { bridge.leave(id(e.getPlayer())); }
}
