package shop.arcadialife.fk.compat17;

import java.util.*;
import static shop.arcadialife.fk.compat17.Legacy17Policy.Decision.*;

public final class PolicyChecks {
    static int n;
    static void same(Object want,Object got,String label) {
        if(!Objects.equals(want,got))throw new AssertionError(label+" expected "+want+" got "+got);
        n++;
    }
    static Legacy17Policy.StackRef s(int id,int data){return new Legacy17Policy.StackRef(id,data,1);}

    public static void main(String[] args) {
        for(int id:new int[]{165,166,167,168,169,176,177,178,179,180,181,182,183,184,185,186,187,188,189,190,191,192,193,194,195,196,197}){
            same(BLOCK,Legacy17Policy.block(id,0),"whole block "+id);
            same(BLOCK,Legacy17Policy.item(id,0),"whole block item "+id);
        }
        for(int i=1;i<=6;i++){
            same(BLOCK,Legacy17Policy.block(1,i),"decorative stone "+i);
            same(BLOCK,Legacy17Policy.item(1,i),"decorative stone item "+i);
        }
        for(int id:new int[]{409,410,411,412,413,414,415,416,423,424,425,427,428,429,430,431})
            same(BLOCK,Legacy17Policy.item(id,0),"new item "+id);
        for(int id:new int[]{0,1,77,85,96,107,143,157,160,161,162,163,164,170,171,172,173,174,175})
            same(ALLOW,Legacy17Policy.block(id,id==77||id==143?1:0),"old block "+id);
        for(int id:new int[]{256,260,261,276,297,315,323,324,329,360,366,383,395,406,407,408,417,418,419,420,421,422,2256,2267})
            same(ALLOW,Legacy17Policy.item(id,id==383?54:0),"old item "+id);
        for(int id:new int[]{-1,198,255,426,432,999,65536})same(REVIEW,Legacy17Policy.item(id,0),"unverified ID "+id);
        same(REVIEW,Legacy17Policy.block(1,-1),"invalid block data negative");
        same(REVIEW,Legacy17Policy.block(1,16),"invalid four-bit block state");
        same(REVIEW,Legacy17Policy.item(1,32767),"recipe wildcard is not actual stack");
        same(REVIEW,Legacy17Policy.item(1,-1),"wildcard negative");
        same(ALLOW,Legacy17Policy.block(12,1),"red sand from 1.7");
        same(ALLOW,Legacy17Policy.block(3,2),"podzol retained");
        same(BLOCK,Legacy17Policy.block(3,1),"coarse dirt restricted");
        same(BLOCK,Legacy17Policy.item(3,1),"coarse dirt item restricted");
        same(BLOCK,Legacy17Policy.block(19,1),"wet sponge");
        same(ALLOW,Legacy17Policy.item(19,0),"dry sponge");
        for(int id:new int[]{77,143})for(int data:new int[]{0,5,8,13})
            same(BLOCK,Legacy17Policy.block(id,data),"floor or ceiling button");
        same(ALLOW,Legacy17Policy.item(77,0),"button items don't carry orientation");
        same(ALLOW,Legacy17Policy.block(77,9),"powered wall button");
        same(REVIEW,Legacy17Policy.block(77,15),"unrecognized button state");
        for(int id:new int[]{8203,8235,8267,16395,16427,16459})
            same(BLOCK,Legacy17Policy.item(373,id),"jump potion "+id);
        same(ALLOW,Legacy17Policy.item(373,8194),"ordinary swiftness potion");
        same(ALLOW,Legacy17Policy.item(373,16402),"ordinary splash potion");
        for(int id:new int[]{30,67,68,101})same(BLOCK,Legacy17Policy.item(383,id),"new egg payload "+id);
        same(REVIEW,Legacy17Policy.item(383,250),"unrecognized egg payload");
        for(String type:new String[]{"RABBIT","Endermite","minecraft:guardian","elder_guardian","ArmorStand","ARMOR_STAND"})
            same(BLOCK,Legacy17Policy.entity(type),"1.8 entity "+type);
        for(String type:new String[]{"cow","PIG_ZOMBIE","minecraft:pig","villager_golem","ITEM_FRAME","mushroom_cow","wither_skull","dragon","FIREWORK","EGG","LIGHTNING","WEATHER","COMPLEX_PART"})
            same(ALLOW,Legacy17Policy.entity(type),"old entity "+type);
        same(REVIEW,Legacy17Policy.entity("addon:alien"),"unqualified mod entity");
        same(REVIEW,Legacy17Policy.entity(null),"missing mob");
        same(REVIEW,Legacy17Policy.entity(" Cow ?? "),"malformed entity key");
        same(BLOCK,Legacy17Policy.enchantment(8),"depth strider");
        same(ALLOW,Legacy17Policy.enchantment(62),"lure");
        same(REVIEW,Legacy17Policy.enchantment(9),"non-1.8 enchant");
        for(String x:new String[]{"monument","ocean_monument","OceanMonument","minecraft:monument","granite_vein","diorite","andesite_patch","coarse_dirt"})
            same(BLOCK,Legacy17Policy.feature(x),"prohibited feature "+x);
        for(String x:new String[]{"ore","village","Mineshaft","stronghold","desert_pyramid","dungeon","nether_fortress"})
            same(ALLOW,Legacy17Policy.feature(x),"known old feature "+x);
        same(REVIEW,Legacy17Policy.feature("DefaultGeneration"),"default generation is unverified");
        same(false,Legacy17Policy.allowsGeneration("ore",1,3),"allowed feature, blocked decorative state");
        same(false,Legacy17Policy.allowsGeneration("monument",1,0),"blocked feature, ordinary block");
        same(true,Legacy17Policy.allowsGeneration("ore",14,0),"ordinary ore");
        same(false,Legacy17Policy.allowsRecipe(s(165,0),Arrays.asList(s(341,0))),"blocked craft output");
        same(false,Legacy17Policy.allowsRecipe(s(323,0),Arrays.asList(s(1,1))),"blocked craft input");
        same(false,Legacy17Policy.allowsRecipe(s(323,0),Arrays.asList(s(5,32767))),"wildcard not actual input");
        same(true,Legacy17Policy.allowsRecipe(s(323,0),Arrays.asList(s(5,0),null,s(280,0))),"normal craft, empty slot");
        same(false,Legacy17Policy.allowsRecipe(s(323,0),Arrays.asList(null,null)),"no ingredient");
        same(false,Legacy17Policy.allowsRecipe(s(323,0),null),"missing actual grid");
        same(false,Legacy17Policy.allowsRecipe(new Legacy17Policy.StackRef(323,0,0),Arrays.asList(s(280,0))),"empty output");
        same(false,Legacy17Policy.allowsItem(165,0),"boolean block");
        same(true,Legacy17Policy.allowsItem(280,0),"boolean allow");
        List<Legacy17Policy.StackRef> raw=Arrays.asList(new Legacy17Policy.StackRef(35,0,4),s(423,0),null,s(260,0),s(999,0));
        List<Legacy17Policy.StackRef> filtered=Legacy17Policy.filterLoot(raw);
        same(2,filtered.size(),"preserve wool and apple");
        same(4,filtered.get(0).amount,"quantity preserved");
        same(raw.get(3),filtered.get(1),"order and value preserved");
        same(5,raw.size(),"loot source untouched");
        same(false,Legacy17Policy.allowsEntity("invalid"),"review not implicitly allowed");
        same(false,Legacy17Policy.allowsEnchantment(8),"boolean enchant");
        same(false,Legacy17Policy.allowsStack(new Legacy17Policy.StackRef(313,0,1,Arrays.asList(8))),"enchanted boots reject depth strider");
        same(false,Legacy17Policy.allowsStack(new Legacy17Policy.StackRef(403,0,1,Arrays.asList(8))),"enchanted book reject depth strider");
        same(true,Legacy17Policy.allowsStack(new Legacy17Policy.StackRef(313,0,1,Arrays.asList(0,2))),"classic protective enchantments allowed");
        same(false,Legacy17Policy.allowsFeature("monument"),"boolean feature");
        System.out.println("PASS "+n+" Java8-compatible policy checks; no game server");
    }
}
