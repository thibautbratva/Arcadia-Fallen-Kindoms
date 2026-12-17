package shop.arcadialife.fk.platform;

final class SlotPermissionTest {
    private static int n;
    private static void denied(boolean e,String p,String b,int actual,boolean online,boolean g) {
        try { SlotPermission.require(e,p,b,actual,online,g); }
        catch(IllegalStateException expected){ n++; return; }
        throw new AssertionError("private slot guard permitted invalid profile");
    }
    public static void main(String[] args) {
        SlotPermission.require(true,"30001","127.0.0.1",30001,false,true); n++;
        SlotPermission.require(true,"30002","127.0.0.1",30002,false,true); n++;
        denied(false,"30001","127.0.0.1",30001,false,true);
        denied(true,null,"127.0.0.1",30001,false,true);
        denied(true,"30002","127.0.0.1",30001,false,true);
        denied(true,"25565","127.0.0.1",25565,false,true);
        denied(true,"30001","0.0.0.0",30001,false,true);
        denied(true,"30001","",30001,false,true);
        denied(true,"30001","127.0.0.1",30001,true,true);
        denied(true,"30001","127.0.0.1",30001,false,false);
        System.out.println("PASS "+n+" slot activation cases");
    }
}
