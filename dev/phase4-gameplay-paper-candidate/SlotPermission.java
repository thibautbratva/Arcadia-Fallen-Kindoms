package shop.arcadialife.fk.platform;

final class SlotPermission {
    private SlotPermission() {}
    static void require(boolean enabled,String requested,String bind,int actual,boolean onlineMode,boolean guard) {
        if(!enabled || !guard || onlineMode || !"127.0.0.1".equals(bind)
             || (actual!=30001 && actual!=30002) || !Integer.toString(actual).equals(requested))
            throw new IllegalStateException("Private FK slot not explicitly enabled");
    }
}
