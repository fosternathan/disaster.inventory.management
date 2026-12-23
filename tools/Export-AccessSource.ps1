param([string]$Db, [string]$Out)
$ErrorActionPreference = 'Continue'
New-Item -ItemType Directory -Force "$Out\forms","$Out\reports","$Out\queries","$Out\macros","$Out\modules" | Out-Null
$app = New-Object -ComObject Access.Application
$app.Visible = $false
try { $app.AutomationSecurity = 3 } catch {}   # disable macros on open
$app.OpenCurrentDatabase($Db, $false)
$p = $app.CurrentProject
$kinds = @(
  @{n='forms';   t=2; c=$p.AllForms},
  @{n='reports'; t=3; c=$p.AllReports},
  @{n='macros';  t=4; c=$p.AllMacros},
  @{n='modules'; t=5; c=$p.AllModules}
)
foreach ($k in $kinds) {
  foreach ($o in $k.c) {
    $safe = $o.Name -replace '[\\/:*?"<>|]','_'
    try { $app.SaveAsText($k.t, $o.Name, "$Out\$($k.n)\$safe.txt") } catch { "FAIL $($k.n) $($o.Name): $($_.Exception.Message)" | Add-Content "$Out\errors.txt" }
  }
}
foreach ($q in $app.CurrentDb().QueryDefs) {
  if ($q.Name -like '~*') { continue }
  $safe = $q.Name -replace '[\\/:*?"<>|]','_'
  Set-Content "$Out\queries\$safe.sql" $q.SQL
}
$rel = foreach ($r in $app.CurrentDb().Relations) {
  $f = ($r.Fields | ForEach-Object { "$($_.Name)->$($_.ForeignName)" }) -join ','
  "$($r.Name)`t$($r.Table)`t$($r.ForeignTable)`t$f`t$($r.Attributes)"
}
$rel | Set-Content "$Out\relationships.tsv"
# startup form and linked tables
$sf = try { "StartupForm=" + $app.CurrentDb().Properties('StartUpForm').Value } catch { "StartupForm=(none)" }
$sf | Set-Content "$Out\startup.txt"
$linked = foreach ($t in $app.CurrentDb().TableDefs) { if ($t.Connect) { "$($t.Name)`t$($t.Connect)" } }
$linked | Set-Content "$Out\linked-tables.txt"
$app.CloseCurrentDatabase()
$app.Quit()
"done"
