import org.bukkit.Material;
import org.bukkit.entity.EntityType;
import org.bukkit.enchantments.Enchantment;
import org.bukkit.potion.PotionType;
import shop.arcadialife.fk.compat17.Legacy17Policy;

/** Read the actual Bukkit registry classes packaged by PandaSpigot; no CraftServer startup. */
public final class PandaRegistryAudit{
  static int n;
  static void check(boolean yes,String x){if(!yes)throw new AssertionError(x);n++;}
  public static void main(String[] args){
    int blockedBlocks=0,blockedItems=0,reviewedMaterials=0;
    for(Material m:Material.values()){
      int id=m.getId();
      var d=m.isBlock()?Legacy17Policy.block(id,0):Legacy17Policy.item(id,0);
      if(d==Legacy17Policy.Decision.BLOCK){
        if(!m.isBlock())blockedItems++;
        else if(Legacy17Policy.block(id,1)==Legacy17Policy.Decision.BLOCK)blockedBlocks++; // exclude button placement state
      }
      if(d==Legacy17Policy.Decision.REVIEW){
        reviewedMaterials++;
        check(id==383,"unexpected material needing a subtype "+m);
        System.out.println("REVIEW "+m+" without egg subtype; resolved by concrete egg data");
      }
    }
    for(int id:new int[]{165,166,167,168,169,176,177,178,179,180,181,182,183,184,185,186,187,188,189,190,191,192,193,194,195,196,197}){
      check(Material.getMaterial(id)!=null&&Material.getMaterial(id).isBlock(),"Panda 1.8 block "+id);
      check(!Legacy17Policy.allowsBlock(id,0),"policy block "+id);
    }
    for(int id:new int[]{409,410,411,412,413,414,415,416,423,424,425,427,428,429,430,431}){
      check(Material.getMaterial(id)!=null&&!Material.getMaterial(id).isBlock(),"Panda 1.8 item "+id);
      check(!Legacy17Policy.allowsItem(id,0),"policy item "+id);
    }
    for(int id:new int[]{30,67,68,101}){
      EntityType e=EntityType.fromId(id);
      check(e!=null&&!Legacy17Policy.allowsEntity(e.name()),"Panda spawn ID "+id);
    }
    for(EntityType e:EntityType.values()){
      var d=Legacy17Policy.entity(e.name());
      boolean newer=e==EntityType.RABBIT||e==EntityType.GUARDIAN||e==EntityType.ENDERMITE||e==EntityType.ARMOR_STAND;
      check(d==(newer?Legacy17Policy.Decision.BLOCK:e==EntityType.UNKNOWN?Legacy17Policy.Decision.REVIEW:Legacy17Policy.Decision.ALLOW),"Panda EntityType semantic: "+e);
    }
    check(Enchantment.DEPTH_STRIDER.getId()==8&&!Legacy17Policy.allowsEnchantment(8),"depth strider ID");
    check(Material.ACTIVATOR_RAIL.getId()==157&&Legacy17Policy.allowsBlock(157,0),"keep activator rail");
    check(blockedBlocks==27&&blockedItems==16&&reviewedMaterials==1,"inventory count unexpected");
    System.out.println("PASS "+n+" checks on Panda Bukkit API: "+blockedBlocks+" blocked block IDs, "+blockedItems+" blocked item IDs");
  }
}
