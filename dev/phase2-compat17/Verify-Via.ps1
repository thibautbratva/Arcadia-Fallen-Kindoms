param([string]$ViaJar='C:\MinecraftFK\downloads\ViaRewind-4.2.1.jar')
$ErrorActionPreference='Stop'
$root=$PSScriptRoot
$reader=Get-Command tar.exe
$mapping='assets/viarewind/data/item-mappings-1.8.json'
$archive=& $reader.Source -xOf $ViaJar $mapping
if($LASTEXITCODE){throw 'Unable to read ViaRewind mapping from the official local JAR'}
$data=($archive -join [Environment]::NewLine)|ConvertFrom-Json -AsHashtable
if(-not $data){throw 'Empty mapping'}
$expected=@{
 'items'=@('409','410','411','412','413','414','415','416','423','424','425','19:1','373:8203','373:8235','373:8267','373:16395','373:16427','373:16459','383:30','383:67','383:68','383:101');
 'block-items'=@('157','165','166','167','169','180','181','183','184','185','186','187','188','189','190','191','192','427','428','429','430','431','1:1','1:2','1:3','1:4','1:5','1:6','168:0','168:1','168:2','179:0','179:1','179:2');
 'blocks'=@('176','177','178','193','194','195','196','197','77:0','77:5','77:8','77:13','143:0','143:5','143:8','143:13','182:0','182:8')
}
$count=0
foreach($section in $expected.Keys){
  foreach($id in $expected[$section]){
    if(-not $data[$section].ContainsKey($id)){throw "ViaRewind mapping missing $section $id"}
    $count++
  }
}
Write-Output "PASS $count keys in local ViaRewind 4.2.1 mapping; 157 retained by policy (pre-1.8); this is not a game test"
Get-FileHash -LiteralPath $ViaJar|Format-List Hash
