package shop.arcadialife.fk.edge;
import java.util.UUID;
class MixedAccessTest {
    static int checks;
    static void t(boolean ok) { checks++; if (!ok) throw new AssertionError(checks); }
    public static void main(String[] args) {
        var official=UUID.randomUUID();var guest=UUID.randomUUID();
        for(boolean active:new boolean[]{false,true})for(boolean auth:new boolean[]{false,true}){
            var premium=new MixedAccess.Evidence(active,true,auth,official,official,null);
            var invite=new MixedAccess.Evidence(active,false,auth,guest,null,guest);
            t(MixedAccess.match(premium)==(active&&auth));
            t(MixedAccess.staff(premium)==(active&&auth));
            t(MixedAccess.match(invite)==(active&&auth));
            t(!MixedAccess.staff(invite));
        }
        t(!MixedAccess.match(new MixedAccess.Evidence(true,false,true,official,official,null)));
        t(!MixedAccess.match(new MixedAccess.Evidence(true,true,true,guest,official,null)));
        t(!MixedAccess.match(new MixedAccess.Evidence(true,true,true,guest,null,guest)));
        t(!MixedAccess.match(new MixedAccess.Evidence(true,false,true,guest,null,null)));
        t(!MixedAccess.match(new MixedAccess.Evidence(true,false,true,guest,official,guest)));
        System.out.println("PASS "+checks+" domain tests; backend and authentication plugin not exercised");
    }
}
