package shop.arcadialife.fk.compat17;

import org.bukkit.Material;
import org.bukkit.block.Block;
import org.bukkit.block.BlockFace;
import org.bukkit.enchantments.Enchantment;
import org.bukkit.block.BlockState;
import org.bukkit.entity.*;
import org.bukkit.event.*;
import org.bukkit.event.block.*;
import org.bukkit.event.enchantment.EnchantItemEvent;
import org.bukkit.event.entity.*;
import org.bukkit.event.inventory.*;
import org.bukkit.event.player.*;
import org.bukkit.inventory.*;
import org.bukkit.inventory.meta.*;
import org.bukkit.potion.*;
import java.util.*;
import java.lang.reflect.Proxy;
import java.lang.reflect.Method;

public final class HookChecks {
    static int n;
    static final Legacy17Listener listener = new Legacy17Listener();
    static void same(Object want,Object got,String label){
        if(!Objects.equals(want,got))throw new AssertionError(label+" expected "+want+" got "+got);
        n++;
    }
    static Object zero(Class<?> t){
        if(t==boolean.class)return false;if(t==byte.class)return (byte)0;
        if(t==short.class)return (short)0;if(t==int.class)return 0;
        if(t==long.class)return 0L;if(t==float.class)return 0F;if(t==double.class)return 0D;
        return null;
    }
    @SuppressWarnings("unchecked")
    static <T> T stub(Class<T> type,Map<String,Object> methods){
        return (T)Proxy.newProxyInstance(type.getClassLoader(),new Class<?>[]{type},(proxy,m,args)->{
            if("hashCode".equals(m.getName()))return System.identityHashCode(proxy);
            if("equals".equals(m.getName()))return proxy==args[0];
            if("toString".equals(m.getName()))return "fixture-"+type.getSimpleName();
            return methods.containsKey(m.getName())?methods.get(m.getName()):zero(m.getReturnType());
        });
    }
    static Map<String,Object> map(Object... kv){
        Map<String,Object> r=new HashMap<>();
        for(int i=0;i<kv.length;i+=2)r.put((String)kv[i],kv[i+1]);
        return r;
    }
    static final class Stack extends ItemStack {
        final ItemMeta meta;
        final Map<Enchantment,Integer> enchantments;
        Stack(Material m,int count,int data){this(m,count,data,null,Collections.<Enchantment,Integer>emptyMap());}
        Stack(Material m,int count,int data,ItemMeta meta,Map<Enchantment,Integer> enchantments){
            super(m,count,(short)data);this.meta=meta;this.enchantments=enchantments;
        }
        @Override public boolean hasItemMeta(){return meta!=null;}
        @Override public ItemMeta getItemMeta(){return meta;}
        @Override public Map<Enchantment,Integer> getEnchantments(){return enchantments;}
    }
    static Stack s(Material m){return new Stack(m,1,0);}
    static Block block(Material m,int data){
        return stub(Block.class,map("getType",m,"getTypeId",m.getId(),"getData",(byte)data));
    }
    static CreatureSpawnEvent creature(EntityType type){
        return new CreatureSpawnEvent(null,CreatureSpawnEvent.SpawnReason.NATURAL){
            @Override public EntityType getEntityType(){ return type; }
        };
    }
    static Item dropped(ItemStack s){
        return stub(Item.class,map("getType",EntityType.DROPPED_ITEM,"getItemStack",s));
    }
    static final Player player=null; // Fixture handlers do not read player/server state.
    static final class CraftGrid {
        final ItemStack[] result=new ItemStack[1];
        final ItemStack[] matrix;
        final CraftingInventory inventory;
        final InventoryView view;
        CraftGrid(ItemStack output,ItemStack... inputs){
            result[0]=output;matrix=inputs;
            inventory=(CraftingInventory)Proxy.newProxyInstance(CraftingInventory.class.getClassLoader(),new Class<?>[]{CraftingInventory.class},(p,m,a)->{
                switch(m.getName()){
                    case "getType": return InventoryType.CRAFTING;
                    case "getSize": return 5;
                    case "getResult":return result[0];
                    case "getMatrix":return matrix;
                    case "setResult":result[0]=(ItemStack)a[0];return null;
                    default:return zero(m.getReturnType());
                }
            });
            view=new InventoryView(){
                @Override public Inventory getTopInventory(){return inventory;}
                @Override public Inventory getBottomInventory(){return null;}
                @Override public HumanEntity getPlayer(){return player;}
                @Override public InventoryType getType(){return InventoryType.CRAFTING;}
                @Override public ItemStack getItem(int slot){return slot==0?result[0]:matrix[slot-1];}
            };
        }
        PrepareItemCraftEvent prepare(){return new PrepareItemCraftEvent(inventory,view,false);}
        CraftItemEvent commit(ClickType click){return new CraftItemEvent(null,view,InventoryType.SlotType.RESULT,0,click,InventoryAction.MOVE_TO_OTHER_INVENTORY);}
    }

    static void use(String profile,Runnable hook){if("1.7.10".equals(profile))hook.run();}
    public static void main(String[] args) {
        for(String profile:new String[]{"1.7.10","1.8.9"}){
            boolean blocked=profile.equals("1.7.10");
            CraftGrid slimeRecipe=new CraftGrid(s(Material.SLIME_BLOCK),s(Material.SLIME_BALL));
            use(profile,()->listener.prepareCraft(slimeRecipe.prepare()));
            same(blocked?null:Material.SLIME_BLOCK,slimeRecipe.result[0]==null?null:slimeRecipe.result[0].getType(),"preview "+profile);
            for(ClickType click:new ClickType[]{ClickType.LEFT,ClickType.SHIFT_LEFT}){
                CraftItemEvent craft=new CraftGrid(s(Material.SLIME_BLOCK),s(Material.SLIME_BALL)).commit(click);
                use(profile,()->listener.craft(craft));same(blocked,craft.isCancelled(),"craft "+profile+" "+click);
            }
            CreatureSpawnEvent rabbit=creature(EntityType.RABBIT);
            use(profile,()->listener.spawn(rabbit));same(blocked,rabbit.isCancelled(),"rabbit "+profile);
            ItemSpawnEvent mutton=new ItemSpawnEvent(dropped(s(Material.MUTTON)));
            use(profile,()->listener.spawn(mutton));same(blocked,mutton.isCancelled(),"mutton item "+profile);
        }
        CreatureSpawnEvent cow=creature(EntityType.COW);
        listener.spawn(cow);same(false,cow.isCancelled(),"cow unchanged");
        EntitySpawnEvent stand=new EntitySpawnEvent(stub(Entity.class,map("getType",EntityType.ARMOR_STAND)));
        listener.spawn(stand);same(true,stand.isCancelled(),"generic armor stand suppressed");
        ItemSpawnEvent activator=new ItemSpawnEvent(dropped(s(Material.ACTIVATOR_RAIL)));
        listener.spawn(activator);same(false,activator.isCancelled(),"activator item unchanged");
        BlockPlaceEvent placeRail=new BlockPlaceEvent(block(Material.ACTIVATOR_RAIL,0),null,null,s(Material.ACTIVATOR_RAIL),player,true);
        listener.place(placeRail);same(false,placeRail.isCancelled(),"activator rail can be placed");
        BlockPlaceEvent placeButton=new BlockPlaceEvent(block(Material.STONE_BUTTON,5),null,null,s(Material.STONE_BUTTON),player,true);
        listener.place(placeButton);same(true,placeButton.isCancelled(),"floor button blocked");
        BlockPlaceEvent placeWall=new BlockPlaceEvent(block(Material.STONE_BUTTON,1),null,null,s(Material.STONE_BUTTON),player,true);
        listener.place(placeWall);same(false,placeWall.isCancelled(),"wall button allowed");
        BlockPlaceEvent placeDiorite=new BlockPlaceEvent(block(Material.STONE,3),null,null,new Stack(Material.STONE,1,3),player,true);
        listener.place(placeDiorite);same(true,placeDiorite.isCancelled(),"diorite blocked");
        CraftGrid bread=new CraftGrid(s(Material.BREAD),s(Material.WHEAT),s(Material.WHEAT),s(Material.WHEAT));
        listener.prepareCraft(bread.prepare());same(Material.BREAD,bread.result[0].getType(),"normal craft preview");
        CraftItemEvent normal=bread.commit(ClickType.SHIFT_LEFT);listener.craft(normal);
        same(false,normal.isCancelled(),"normal shift-craft allowed");
        CraftItemEvent unknown=new CraftGrid(s(Material.BREAD),new Stack(Material.STONE,1,32767)).commit(ClickType.SHIFT_LEFT);
        listener.craft(unknown);same(true,unknown.isCancelled(),"non-concrete input fails closed");
        Stack wool=new Stack(Material.WOOL,3,7), apple=s(Material.APPLE);
        ArrayList<ItemStack> loot=new ArrayList<>(Arrays.asList(wool,s(Material.MUTTON),apple));
        EntityDeathEvent sheep=new EntityDeathEvent(null,loot,4);
        listener.death(sheep);same(Arrays.asList(wool,apple),loot,"loot retains original stacks in order");
        same(3,wool.getAmount(),"loot quantity unchanged");same((short)7,wool.getDurability(),"loot metadata unchanged");
        same(4,sheep.getDroppedExp(),"XP unchanged");
        FurnaceSmeltEvent rawRabbit=new FurnaceSmeltEvent(block(Material.FURNACE,0),s(Material.RABBIT),s(Material.COOKED_RABBIT));
        listener.smelt(rawRabbit);same(true,rawRabbit.isCancelled(),"furnace block rabbit");
        FurnaceSmeltEvent iron=new FurnaceSmeltEvent(block(Material.FURNACE,0),s(Material.IRON_ORE),s(Material.IRON_INGOT));
        listener.smelt(iron);same(false,iron.isCancelled(),"furnace positive");
        PlayerFishEvent rodBad=new PlayerFishEvent(player,dropped(s(Material.RABBIT_HIDE)),null,PlayerFishEvent.State.CAUGHT_FISH);
        listener.fish(rodBad);same(true,rodBad.isCancelled(),"illegal catch cancelled");
        PlayerFishEvent rodGood=new PlayerFishEvent(player,dropped(s(Material.RAW_FISH)),null,PlayerFishEvent.State.CAUGHT_FISH);
        listener.fish(rodGood);same(false,rodGood.isCancelled(),"usual fish retained");
        PlayerInteractEvent egg=new PlayerInteractEvent(player,Action.RIGHT_CLICK_AIR,new Stack(Material.MONSTER_EGG,1,101),null,BlockFace.SELF);
        listener.useItem(egg);same(Event.Result.DENY,egg.useItemInHand(),"right click air denies new egg");
        PlayerInteractEvent potion=new PlayerInteractEvent(player,Action.RIGHT_CLICK_AIR,new Stack(Material.POTION,1,16395),null,BlockFace.SELF);
        listener.useItem(potion);same(Event.Result.DENY,potion.useItemInHand(),"right click air denies jump splash");
        PlayerInteractEvent blockedChest=new PlayerInteractEvent(player,Action.RIGHT_CLICK_BLOCK,s(Material.ARMOR_STAND),block(Material.CHEST,0),BlockFace.UP);
        Event.Result oldBlock=blockedChest.useInteractedBlock();listener.useItem(blockedChest);
        same(Event.Result.DENY,blockedChest.useItemInHand(),"forbidden item cannot be used against chest");
        same(oldBlock,blockedChest.useInteractedBlock(),"does not override chest block interaction");
        EnchantmentStorageMeta stored=stub(EnchantmentStorageMeta.class,map("getStoredEnchants",Collections.singletonMap(Enchantment.DEPTH_STRIDER,1)));
        ItemSpawnEvent book=new ItemSpawnEvent(dropped(new Stack(Material.ENCHANTED_BOOK,1,0,stored,Collections.<Enchantment,Integer>emptyMap())));
        listener.spawn(book);same(true,book.isCancelled(),"depth strider stored book blocked");
        EnchantItemEvent enchant=new EnchantItemEvent(player,bread.view,block(Material.ENCHANTMENT_TABLE,0),s(Material.DIAMOND_BOOTS),5,Collections.singletonMap(Enchantment.DEPTH_STRIDER,1),0);
        listener.enchant(enchant);same(true,enchant.isCancelled(),"new enchant cancelled without XP change");
        same(5,enchant.getExpLevelCost(),"cost untouched");
        EnchantItemEvent protection=new EnchantItemEvent(player,bread.view,block(Material.ENCHANTMENT_TABLE,0),s(Material.DIAMOND_BOOTS),5,Collections.singletonMap(Enchantment.PROTECTION_ENVIRONMENTAL,1),0);
        listener.enchant(protection);same(false,protection.isCancelled(),"native legacy enchant kept");
        for(Method m:Legacy17Listener.class.getDeclaredMethods())if(m.getAnnotation(EventHandler.class)!=null)
            same(false,m.getParameterTypes()[0].getSimpleName().toLowerCase(Locale.ROOT).contains("chat"),"legacy chat is not intercepted "+m.getName());
        System.out.println("PASS "+n+" real Bukkit event-fixture assertions; profile comparison via register/non-register fixture; no server or event bus started");
    }
}
