"""Generates api/Dims.Domain/Entities/CatalogDefaults.cs from the cloud prototype seed scripts (reference data only, no people)."""
import re, sys, io
SEED = sys.argv[1]
OUT = sys.argv[2]

def read(name):
    return open(f"{SEED}/{name}", encoding="utf-8-sig").read()

def split_rows(text):
    rows = []
    for line in text.splitlines():
        line = line.strip()
        if not line.startswith("(") or line.startswith("--"):
            continue
        line = line.rstrip(",;")
        if line.endswith(")"):
            line = line[1:-1]
        else:
            continue
        rows.append(tokens(line))
    return rows

def tokens(s):
    out, i, n = [], 0, len(s)
    while i < n:
        while i < n and s[i] in " ,":
            i += 1
        if i >= n: break
        if s[i] == "'":
            j, buf = i + 1, ""
            while j < n:
                if s[j] == "'" and j + 1 < n and s[j + 1] == "'":
                    buf += "'"; j += 2
                elif s[j] == "'":
                    break
                else:
                    buf += s[j]; j += 1
            out.append(buf); i = j + 1
        else:
            j = i
            depth = 0
            while j < n and (s[j] != "," or depth):
                if s[j] == "(": depth += 1
                if s[j] == ")": depth -= 1
                j += 1
            tok = s[i:j].strip()
            out.append(None if tok.lower() == "null" else tok); i = j
    return out

def cs(v):
    return '"' + v.replace("\\", "\\\\").replace('"', '\\"') + '"'

groups = {int(r[0]): r for r in split_rows(read("ItemGroup.sql"))}
containers = {int(r[0]): r for r in split_rows(read("Container.sql"))}
types = {int(r[0]): r for r in split_rows(read("ItemType.sql"))}
valid = split_rows(read("ItemTypeValidCase.sql"))

lines = []
w = lines.append
w("namespace Dims.Domain.Entities;")
w("")
w("/// <summary>")
w("/// The equipment catalog every Disaster Response draws from: item groups, case containers, item types and which item types may be packed")
w("/// in which case types. Taken from the cloud prototype seed scripts (reference data only). CatalogSeeder creates any that are missing.")
w("/// </summary>")
w("public static class CatalogDefaults")
w("{")
w("    /// <summary>Name, shown on the dashboard, shown on the SitRep (legacy: ItemGroups).</summary>")
w("    public static readonly IReadOnlyList<(string Name, bool ShowOnDashboard, bool ShowOnSitrep)> ItemGroups =")
w("    [")
for g in sorted(groups):
    r = groups[g]  # Id, Active, Name, Description, ShowOnDashboard, ShowOnSitrep
    w(f"        ({cs(r[2])}, {'true' if r[4]=='1' else 'false'}, {'true' if r[5]=='1' else 'false'}),")
w("    ];")
w("")
w("    /// <summary>Shipping case containers: name and size in inches (length, width, depth), where known.</summary>")
w("    public static readonly IReadOnlyList<(string Name, double? Length, double? Width, double? Depth)> Containers =")
w("    [")
def num(v): return "null" if v is None else f"{float(v):g}"
seen_c=set()
for c in sorted(containers):
    r = containers[c]  # Id, Active, Depth, Length, Name, Width
    if r[4] in seen_c: continue
    seen_c.add(r[4])
    w(f"        ({cs(r[4])}, {num(r[3])}, {num(r[5])}, {num(r[2])}),")
w("    ];")
w("")
w("    /// <summary>Item types. Kind: 1 = case (holds other items), 2 = single item. Legacy: ItemTypes.</summary>")
w("    public static readonly IReadOnlyList<(string Name, string Description, bool IsCase, string Group, string? Container, string Prefix, bool NameRequiredForIssue)> ItemTypes =")
w("    [")
seen=set(); skipped=[]
for t in sorted(types):
    r = types[t]  # Id, Active, Description, Type, ItemGroupId, CB, CD, MB, MD, ContainerId, Name, NameRequired, Prefix
    name = r[10]
    if name in seen: skipped.append(name); continue
    seen.add(name)
    cont = containers[int(r[9])][4] if r[9] else None
    prefix = r[12] or ""
    w(f"        ({cs(name)}, {cs(r[2] or '')}, {'true' if r[3]=='1' else 'false'}, {cs(groups[int(r[4])][2])}, {cs(cont) if cont else 'null'}, {cs(prefix)}, {'true' if r[11]=='1' else 'false'}),")
w("    ];")
w("")
w("    /// <summary>Which case types an item type may be packed into: (item type name, case type name). Legacy: ItemTypeValidCases.</summary>")
w("    public static readonly IReadOnlyList<(string ItemType, string CaseType)> ValidCases =")
w("    [")
pairs=set()
for r in valid:
    a, b = int(r[1]), int(r[2])
    if a in types and b in types and (types[a][10], types[b][10]) not in pairs:
        pairs.add((types[a][10], types[b][10]))
        w(f"        ({cs(types[a][10])}, {cs(types[b][10])}),")
w("    ];")
w("")
w("    /// <summary>Lookup lists from the cloud prototype `Lookups` table that the staff, issue and vehicle screens use. Codes are the PascalCase name.</summary>")
w("    public static readonly IReadOnlyList<(LookupCategory Category, string Code, string Name)> LookupExtras =")
w("    [")
CATS = {1: "Activity", 2: "FunctionalGroup", 3: "PersonnelClass", 4: "StaffPosition", 5: "StaffingCategory", 7: "VehicleColor", 9: "DocumentType"}
used=set()
for r in split_rows(read("Lookup.sql")):
    # Id, Active, Description, Type, Name, ShortName, ...
    if len(r) < 6 or r[3] is None or not r[3].isdigit() or int(r[3]) not in CATS:
        continue
    cat = CATS[int(r[3])]
    code = re.sub(r"[^A-Za-z0-9]", "", r[4].title().replace(" ", ""))[:50]
    if (cat, code) in used: continue
    used.add((cat, code))
    w(f"        (LookupCategory.{cat}, {cs(code)}, {cs(r[4])}),")
w("    ];")
w("}")
open(OUT, "w", encoding="utf-8", newline="\n").write("\n".join(lines) + "\n")
print(len(groups), len(containers), len(types) - len(skipped), len(pairs), "skipped dup:", skipped)
