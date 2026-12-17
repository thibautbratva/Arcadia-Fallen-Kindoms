package shop.arcadialife.fk.qa;
import java.util.UUID;
class RecetteChecks {
    public static void main(String[] args) {
        UUID a=new UUID(0,1),b=new UUID(0,2);
        if (!Recette.accepts(a,5,true,true,a,5)||!Recette.accepts(a,47,true,true,a,47)||
            Recette.accepts(a,5,true,true,a,47)||Recette.accepts(a,47,true,true,b,47)||
            Recette.accepts(a,47,false,true,a,47)||Recette.accepts(a,47,true,false,a,47)||
            Recette.accepts(null,47,true,true,a,47)||Recette.accepts(a,777,true,true,a,777))
            throw new AssertionError("protocol gate");
        System.out.println("PASS 8 offline checks (real Velocity API linkage; no live auth)");
    }
}
