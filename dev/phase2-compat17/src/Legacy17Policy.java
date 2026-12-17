package shop.arcadialife.fk.compat17;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** Content policy for a 1.7 profile on a 1.8.8 backend; no server or protocol dependencies. */
public final class Legacy17Policy {
    private Legacy17Policy() {}
    public enum Decision { ALLOW, BLOCK, REVIEW }

    /** Legacy numeric server IDs, NOT item IDs received at the protocol boundary. */
    public static final class StackRef {
        public final int id, data, amount;
        public final List<Integer> enchantments;
        public StackRef(int id,int data,int amount){this(id,data,amount,Collections.<Integer>emptyList());}
        public StackRef(int id,int data,int amount,List<Integer> enchantments){
            this.id=id;this.data=data;this.amount=amount;
            this.enchantments=enchantments==null?null:Collections.unmodifiableList(new ArrayList<Integer>(enchantments));
        }
    }

    private static Set<String> names(String[] x){return Collections.unmodifiableSet(new HashSet<String>(Arrays.asList(x)));}
    private static boolean between(int n,int a,int b){return n>=a&&n<=b;}
    private static final Set<String> BLOCKED_ENTITIES=names(new String[]{
        "armorstand","rabbit","endermite","guardian","elderguardian"
    });
    private static final Set<String> LEGACY_ENTITIES=names(new String[]{
        "player","item","droppeditem","experienceorb","leashhitch","leashknot","painting","arrow","snowball","fireball",
        "smallfireball","enderpearl","endersignal","eyeofender","thrownexpbottle","experiencebottle","itemframe",
        "witherskull","primedtnt","tnt","fallingblock","firework","fireworkrocket","boat","minecart","minecartcommand",
        "commandblockminecart","minecartchest","chestminecart","minecartfurnace","furnaceminecart","minecarttnt",
        "tntminecart","minecarthopper","hopperminecart","minecartmobspawner","spawnerminecart","creeper","skeleton",
        "spider","giant","giantzombie","zombie","slime","ghast","pigzombie","zombiepigman","enderman","cavespider",
        "silverfish","blaze","magmacube","enderdragon","dragon","wither","bat","witch","pig","sheep","cow","chicken",
        "squid","wolf","mushroomcow","mooshroom","snowman","snowgolem","ocelot","cat","irongolem","villagergolem",
        "horse","villager","endercrystal","endcrystal","fishinghook","fishhook","splashpotion","witherskeleton",
        "egg","lightning","lightningbolt","weather","complexpart",
        "zombievillager","donkey","mule","skeletonhorse","zombiehorse","chargedcreeper"
    });

    private static final Set<String> BLOCKED_FEATURES=names(new String[]{
        "monument","oceanmonument","oceanmonuments","watermonument","underwatermonument","granite","granitevein","graniteore",
        "granitepatch","diorite","dioritevein","dioriteore","dioritepatch","andesite","andesitevein","andesiteore",
        "andesitepatch","coarsedirt","coarsedirtpatch","coarsedirtvein"
    });
    private static final Set<String> LEGACY_FEATURES=names(new String[]{
        "ore","coalore","ironore","goldore","diamondore","lapisore","redstoneore","emeraldore","quartzore",
        "tree","forest","shrub","tallgrass","flower","mushroom","lake","waterlake","lavalake","dungeon","mineshaft",
        "village","stronghold","desertpyramid","deserttemple","jungletemple","junglepyramid","witchhut","swamphut",
        "netherfortress","fortress","bigmushroom","desertwell","spring","waterspring","lavaspring"
    });
    private static final Set<Integer> LEGACY_EGGS=Collections.unmodifiableSet(new HashSet<Integer>(Arrays.asList(
        50,51,52,54,55,56,57,58,59,60,61,62,65,66,90,91,92,93,94,95,96,98,100,120)));
    private static final Set<Integer> LEAPING=Collections.unmodifiableSet(new HashSet<Integer>(Arrays.asList(
        8203,8235,8267,16395,16427,16459)));

    private static String key(String input){
        if(input==null||input.length()>100)return "";
        String s=input.trim().toLowerCase(Locale.ROOT);
        if(s.startsWith("minecraft:"))s=s.substring(10);
        if(!s.matches("[a-z][a-z0-9 _-]{0,80}"))return "";
        return s.replace("_","").replace("-","").replace(" ","");
    }
    private static boolean newBlock(int id){
        return between(id,165,169)||between(id,176,197);
    }
    public static Decision block(int id,int data){
        if(!between(data,0,15))return Decision.REVIEW;
        if(newBlock(id))return Decision.BLOCK;
        switch(id){
            case 1:return data==0?Decision.ALLOW:between(data,1,6)?Decision.BLOCK:Decision.REVIEW;
            case 3:return data==0||data==2?Decision.ALLOW:data==1?Decision.BLOCK:Decision.REVIEW;
            case 19:return data==0?Decision.ALLOW:data==1?Decision.BLOCK:Decision.REVIEW;
            case 77:case 143:
                int facing=data&7;
                if(facing==0||facing==5)return Decision.BLOCK;
                return facing<=4?Decision.ALLOW:Decision.REVIEW;
            default:return between(id,0,164)||between(id,170,175)?Decision.ALLOW:Decision.REVIEW;
        }
    }
    public static Decision item(int id,int data){
        if(!between(data,0,32766))return Decision.REVIEW;
        if(newBlock(id)||between(id,409,416)||between(id,423,425)||between(id,427,431))return Decision.BLOCK;
        if(id==1||id==3||id==19)return block(id,data);
        if(id==373)return LEAPING.contains(data)?Decision.BLOCK:Decision.ALLOW;
        if(id==383){
            if(data==30||data==67||data==68||data==101)return Decision.BLOCK;
            return LEGACY_EGGS.contains(data)?Decision.ALLOW:Decision.REVIEW;
        }
        // Item damage is not a block facing (notably for buttons).
        return between(id,0,164)||between(id,170,175)||between(id,256,408)||between(id,417,422)||between(id,2256,2267)
            ?Decision.ALLOW:Decision.REVIEW;
    }
    public static Decision entity(String name){
        String k=key(name);
        return BLOCKED_ENTITIES.contains(k)?Decision.BLOCK:LEGACY_ENTITIES.contains(k)?Decision.ALLOW:Decision.REVIEW;
    }
    public static Decision enchantment(int id){
        if(id==8)return Decision.BLOCK;
        return between(id,0,7)||between(id,16,21)||between(id,32,35)||between(id,48,51)||between(id,61,62)
            ?Decision.ALLOW:Decision.REVIEW;
    }
    public static Decision feature(String name){
        String k=key(name);
        return BLOCKED_FEATURES.contains(k)?Decision.BLOCK:LEGACY_FEATURES.contains(k)?Decision.ALLOW:Decision.REVIEW;
    }
    public static boolean allowsBlock(int legacyId,int legacyData){return block(legacyId,legacyData)==Decision.ALLOW;}
    public static boolean allowsItem(int legacyId,int durability){return item(legacyId,durability)==Decision.ALLOW;}
    public static boolean allowsEntity(String key){return entity(key)==Decision.ALLOW;}
    public static boolean allowsEnchantment(int legacyId){return enchantment(legacyId)==Decision.ALLOW;}
    public static boolean allowsFeature(String key){return feature(key)==Decision.ALLOW;}
    public static boolean allowsGeneration(String feature,int legacyId,int data){return allowsFeature(feature)&&allowsBlock(legacyId,data);}
    public static boolean allowsStack(StackRef s){
        if(s==null||s.id==0||s.amount<=0||s.enchantments==null||!allowsItem(s.id,s.data))return false;
        for(Integer id:s.enchantments)if(id==null||!allowsEnchantment(id))return false;
        return true;
    }
    /** Call on the actual inventory grid of a concrete craft, never wildcard registry ingredients. */
    public static boolean allowsRecipe(StackRef result,List<StackRef> actualIngredients){
        if(!allowsStack(result)||actualIngredients==null)return false;
        boolean hasIngredient=false;
        for(StackRef s:actualIngredients){
            if(s==null||s.id==0)continue;
            if(!allowsStack(s))return false;
            hasIngredient=true;
        }
        return hasIngredient;
    }
    public static List<StackRef> filterLoot(List<StackRef> source){
        if(source==null||source.isEmpty())return Collections.emptyList();
        List<StackRef> out=new ArrayList<StackRef>();
        for(StackRef s:source)if(allowsStack(s))out.add(s);
        return Collections.unmodifiableList(out);
    }
}
