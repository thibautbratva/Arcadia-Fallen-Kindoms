package shop.arcadialife.fk.compat17;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.bukkit.Material;
import org.bukkit.block.Block;
import org.bukkit.block.BlockState;
import org.bukkit.enchantments.Enchantment;
import org.bukkit.entity.EntityType;
import org.bukkit.entity.Item;
import org.bukkit.event.Event;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.block.Action;
import org.bukkit.event.block.BlockMultiPlaceEvent;
import org.bukkit.event.block.BlockPlaceEvent;
import org.bukkit.event.enchantment.EnchantItemEvent;
import org.bukkit.event.entity.CreatureSpawnEvent;
import org.bukkit.event.entity.EntityDeathEvent;
import org.bukkit.event.entity.EntitySpawnEvent;
import org.bukkit.event.entity.ItemSpawnEvent;
import org.bukkit.event.inventory.BrewEvent;
import org.bukkit.event.inventory.CraftItemEvent;
import org.bukkit.event.inventory.FurnaceSmeltEvent;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.event.inventory.InventoryType;
import org.bukkit.event.inventory.PrepareItemCraftEvent;
import org.bukkit.event.player.PlayerFishEvent;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.event.player.PlayerItemConsumeEvent;
import org.bukkit.inventory.CraftingInventory;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.EnchantmentStorageMeta;
import org.bukkit.inventory.meta.ItemMeta;
import org.bukkit.inventory.meta.PotionMeta;
import org.bukkit.potion.PotionEffect;
import org.bukkit.potion.PotionEffectType;

/** The platform must register this listener only for an explicitly selected FK 1.7 profile. */
public final class Legacy17Listener implements Listener {
    public Legacy17Listener() {}

    private static boolean empty(ItemStack stack){
        return stack==null||stack.getType()==Material.AIR;
    }
    private static void collectEnchants(List<Integer> out,Map<Enchantment,Integer> keys){
        if(keys==null)return;
        for(Enchantment enchant:keys.keySet())out.add(enchant==null?null:enchant.getId());
    }
    private static Legacy17Policy.StackRef stack(ItemStack in){
        if(empty(in))return null;
        List<Integer> ids=new ArrayList<Integer>();
        collectEnchants(ids,in.getEnchantments());
        ItemMeta meta=in.hasItemMeta()?in.getItemMeta():null;
        if(meta instanceof EnchantmentStorageMeta){
            collectEnchants(ids,((EnchantmentStorageMeta)meta).getStoredEnchants());
        }
        if(meta instanceof PotionMeta){
            for(PotionEffect effect:((PotionMeta)meta).getCustomEffects()){
                if(effect.getType().getId()==PotionEffectType.JUMP.getId()){
                    // No loss of source metadata: select a known forbidden policy variant.
                    return new Legacy17Policy.StackRef(373,8203,in.getAmount(),ids);
                }
            }
        }
        return new Legacy17Policy.StackRef(in.getTypeId(),in.getDurability()&0xffff,in.getAmount(),ids);
    }
    private static boolean forbidden(ItemStack in){return !empty(in)&&!Legacy17Policy.allowsStack(stack(in));}
    private static boolean placeAllowed(Block placed){
        return placed!=null&&Legacy17Policy.allowsBlock(placed.getTypeId(),placed.getData()&0xff);
    }
    private static boolean validCraft(ItemStack output,CraftingInventory inventory){
        if(inventory==null||inventory.getMatrix()==null)return false;
        List<Legacy17Policy.StackRef> inputs=new ArrayList<Legacy17Policy.StackRef>();
        for(ItemStack item:inventory.getMatrix())inputs.add(stack(item));
        return Legacy17Policy.allowsRecipe(stack(output),inputs);
    }

    @EventHandler(priority=EventPriority.HIGHEST,ignoreCancelled=true)
    public void place(BlockPlaceEvent event){
        if(!placeAllowed(event.getBlockPlaced())||forbidden(event.getItemInHand())){
            event.setCancelled(true);return;
        }
        if(event instanceof BlockMultiPlaceEvent){
            for(BlockState prior:((BlockMultiPlaceEvent)event).getReplacedBlockStates()){
                if(prior==null||!placeAllowed(prior.getBlock())){event.setCancelled(true);return;}
            }
        }
    }
    @EventHandler(priority=EventPriority.HIGHEST)
    public void prepareCraft(PrepareItemCraftEvent event){
        CraftingInventory inventory=event.getInventory();
        if(inventory!=null&&!empty(inventory.getResult())&&!validCraft(inventory.getResult(),inventory)){
            inventory.setResult(null);
        }
    }
    @EventHandler(priority=EventPriority.HIGHEST,ignoreCancelled=true)
    public void craft(CraftItemEvent event){
        // Re-evaluate the actual craft on both normal and shift clicks, not the recipe registry ID.
        if(!validCraft(event.getCurrentItem(),event.getInventory()))event.setCancelled(true);
    }
    @EventHandler(priority=EventPriority.HIGHEST,ignoreCancelled=true)
    public void takeResult(InventoryClickEvent event){
        // In 1.8.8 there is no PrepareAnvilEvent. Do not edit the inventory or consume items/XP.
        if(event.getSlotType()==InventoryType.SlotType.RESULT&&forbidden(event.getCurrentItem()))event.setCancelled(true);
    }
    @EventHandler(priority=EventPriority.HIGHEST,ignoreCancelled=true)
    public void spawn(EntitySpawnEvent event){
        if(event instanceof ItemSpawnEvent){
            Item drop=((ItemSpawnEvent)event).getEntity();
            if(drop!=null&&forbidden(drop.getItemStack()))event.setCancelled(true);
            return;
        }
        EntityType type=event.getEntityType();
        Legacy17Policy.Decision rule=Legacy17Policy.entity(type==null?null:type.name());
        if(rule==Legacy17Policy.Decision.BLOCK||(rule==Legacy17Policy.Decision.REVIEW&&event instanceof CreatureSpawnEvent)){
            event.setCancelled(true);
        }
    }
    @EventHandler(priority=EventPriority.HIGHEST)
    public void death(EntityDeathEvent event){
        // Keep the original retained stacks (NBT, amount and order) and leave XP unchanged.
        event.getDrops().removeIf(Legacy17Listener::forbidden);
    }
    @EventHandler(priority=EventPriority.HIGHEST,ignoreCancelled=true)
    public void smelt(FurnaceSmeltEvent event){
        if(forbidden(event.getSource())||forbidden(event.getResult()))event.setCancelled(true);
    }
    @EventHandler(priority=EventPriority.HIGHEST,ignoreCancelled=true)
    public void brew(BrewEvent event){
        if(forbidden(event.getContents().getIngredient())){event.setCancelled(true);return;}
        for(ItemStack stack:event.getContents().getContents()){
            if(forbidden(stack)){event.setCancelled(true);return;}
        }
    }
    @EventHandler(priority=EventPriority.HIGHEST,ignoreCancelled=true)
    public void fish(PlayerFishEvent event){
        if(event.getState()==PlayerFishEvent.State.CAUGHT_FISH&&event.getCaught() instanceof Item&&
           forbidden(((Item)event.getCaught()).getItemStack()))event.setCancelled(true);
    }
    @EventHandler(priority=EventPriority.HIGHEST)
    public void useItem(PlayerInteractEvent event){
        // Bukkit treats right-click-air as cancelled for BLOCK use; item use is a separate result.
        Action action=event.getAction();
        if((action==Action.RIGHT_CLICK_AIR||action==Action.RIGHT_CLICK_BLOCK)&&forbidden(event.getItem())){
            event.setUseItemInHand(Event.Result.DENY);
        }
    }
    @EventHandler(priority=EventPriority.HIGHEST,ignoreCancelled=true)
    public void consume(PlayerItemConsumeEvent event){
        if(forbidden(event.getItem()))event.setCancelled(true);
    }
    @EventHandler(priority=EventPriority.HIGHEST,ignoreCancelled=true)
    public void enchant(EnchantItemEvent event){
        if(forbidden(event.getItem())){event.setCancelled(true);return;}
        for(Enchantment e:event.getEnchantsToAdd().keySet()){
            if(e==null||!Legacy17Policy.allowsEnchantment(e.getId())){event.setCancelled(true);return;}
        }
    }
}
