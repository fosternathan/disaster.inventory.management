using System.Globalization;
using System.Text.RegularExpressions;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Dims.Infrastructure.Persistence;

/// <summary>
/// Builds the sample equipment for the Test environment (`dotnet run -- seed`, or "Reset to test data"). It is never run in production.
/// Together the three DRs exercise every scenario in docs/test-scenarios.md; <see cref="SeedScenarios"/> names the records each scenario
/// uses. Item types and lookups come from the catalog (the cloud prototype reference data); the people, numbers and places are made up.
/// </summary>
public static class ScenarioSeeder
{
    private sealed class Ctx(ApplicationDbContext db, Dictionary<string, ItemType> types, DisasterResponse dr, Location lfc, DateTime now)
    {
        public ApplicationDbContext Db { get; } = db;
        public DisasterResponse Dr { get; } = dr;
        public Location Lfc { get; } = lfc;
        public DateTime Now { get; } = now;

        public Location Loc(string code, string name, string city, string state, bool isSite = true, Location? parent = null, DateOnly? opened = null, DateOnly? closed = null)
        {
            var l = new Location
            {
                DisasterResponse = Dr,
                Code = code,
                Name = name,
                AddressLine1 = $"{100 + code.Length * 7} Main Street",
                City = city,
                State = state,
                ZipCode = "40000",
                IsSite = isSite,
                ParentLocation = parent,
                DateOpened = opened,
                DateClosed = closed,
            };
            Db.Locations.Add(l);
            return l;
        }

        /// <summary>A made-up member number, the same every time for the same name.</summary>
        private static string MemberNumberFor(string first, string last) => (100000 + (first + last).Sum(ch => ch) * 7).ToString();

        public Staff Person(string first, string last, string position, string group = "DisasterServicesTechnology", bool active = true, string? email = null) =>
            Db.Staff.Add(new Staff
            {
                DisasterResponse = Dr,
                FirstName = first,
                LastName = last,
                MemberNumber = MemberNumberFor(first, last),
                Email = email ?? $"{first}.{last}@example.org".ToLowerInvariant(),
                Phone = "555-0100",
                PositionCode = position,
                PersonnelClassCode = "Volunteer",
                StaffingCategoryCode = "Visiting",
                FunctionalGroupCode = group,
                // A chief belongs to the group itself; everyone else has an activity under it.
                ActivityCode = position == "Chief" ? "" : group == "MassCare" ? "Feeding" : position == "Manager" ? "Generalist" : "Networking",
                IsActive = active,
                ArrivedOn = DateOnly.FromDateTime(Now.AddDays(-20)),
                DepartedOn = active ? null : DateOnly.FromDateTime(Now.AddDays(-3)),
            }).Entity;

        public InventoryItem Item(string type, string number, string description, Location? at, ItemStatus status = ItemStatus.InStock,
            InventoryItem? parent = null, string serial = "", string asset = "", Vendor? vendor = null, decimal? price = null,
            string manufacturer = "", string model = "", bool active = true) =>
            Db.InventoryItems.Add(new InventoryItem
            {
                DisasterResponse = Dr,
                ItemType = types[type],
                ItemNumber = number,
                Description = description,
                Accessories = SeedScenarios.SampleAccessories.FirstOrDefault(a => a.Type == type).Accessories ?? "",
                Location = at,
                Status = status,
                ParentCase = parent,
                SerialNumber = serial,
                AssetNumber = asset,
                Vendor = vendor,
                PurchasePrice = price,
                Manufacturer = manufacturer,
                ModelNumber = model,
                IsActive = active,
                DateInStockUtc = status == ItemStatus.InStock ? Now.AddDays(-10) : null,
            }).Entity;

        public IssueRecord Issue(InventoryItem item, Staff to, Location at, int daysAgo, int? returnedDaysAgo = null, string accessories = "") =>
            Db.IssueRecords.Add(new IssueRecord
            {
                DisasterResponse = Dr,
                Item = item,
                Staff = to,
                Location = at,
                ActivityCode = "Generalist",
                FunctionalGroupCode = "DisasterServicesTechnology",
                PositionCode = to.PositionCode,
                IssuedAtUtc = Now.AddDays(-daysAgo),
                IssuedBy = "unit-test",
                Accessories = accessories,
                ReturnedAtUtc = returnedDaysAgo is { } r ? Now.AddDays(-r) : null,
                ReturnedBy = returnedDaysAgo is null ? "" : "unit-test",
            }).Entity;

        public Shipment Ship(Location from, Location to, int shippedDaysAgo, int? receivedDaysAgo) =>
            Db.Shipments.Add(new Shipment
            {
                DisasterResponse = Dr,
                FromLocation = from,
                ToLocation = to,
                ShippedAtUtc = Now.AddDays(-shippedDaysAgo),
                ReceivedAtUtc = receivedDaysAgo is { } r ? Now.AddDays(-r) : null,
            }).Entity;

        /// <summary>Puts a case on a shipment with its tracking number; every child item travels with it.</summary>
        public ShipmentCase Pack(Shipment shipment, InventoryItem caseItem, string tracking, string carrier, bool shipped, bool received, string note = "")
        {
            var sc = new ShipmentCase { Shipment = shipment, CaseItem = caseItem, TrackingNumber = tracking, CarrierCode = carrier, IsShipped = shipped, IsReceived = received, ReceivingNote = note };
            shipment.Cases.Add(sc);
            foreach (var child in Db.InventoryItems.Local.Where(i => i.ParentCase == caseItem))
                sc.Items.Add(new ShipmentCaseItem { Item = child, IsReceived = received });
            return sc;
        }
    }

    /// <summary>Creates the national center and the vendors every sample DR shares, returning the center.</summary>
    private static (Location Lfc, Vendor Nhq, Vendor Misc) National(ApplicationDbContext db)
    {
        var lfc = new Location
        {
            Code = SeedScenarios.LfcCode,
            Name = "Logistics Fulfillment Center",
            AddressLine1 = "1200 Warehouse Parkway",
            City = "Springfield",
            State = "MO",
            ZipCode = "65801",
            IsSite = true,
            IsLogisticsCenter = true,
            DateOpened = new DateOnly(1990, 1, 1),
        };
        var nhq = new Vendor { Code = "NHQ", CompanyName = "Logistics National Headquarters", AddressLine1 = "8550 Arlington Blvd, Suite 106", City = "Fairfax", State = "VA", ZipCode = "22031" };
        var misc = new Vendor { Code = "MISC", CompanyName = "Unknown Vendor", State = "MO", ZipCode = "65801" };
        db.Locations.Add(lfc);
        db.Vendors.AddRange(nhq, misc);
        return (lfc, nhq, misc);
    }

    /// <summary>
    /// The dashboard and SitRep tiles: laptops are always under their lowest level, printers always have enough, cell phones run a little low on the tornado DR, tablets and
    /// the rest have no levels, radios are on the dashboard only and GPS on the SitRep only.
    /// </summary>
    private static async Task SeedTilesAsync(ApplicationDbContext db, Dictionary<string, ItemType> types, CancellationToken ct)
    {
        var groups = await db.ItemGroups.Include(g => g.StockLevels).ToDictionaryAsync(g => g.Name, StringComparer.OrdinalIgnoreCase, ct);
        foreach (var (name, dashboard, sitrep) in CatalogDefaults.ItemGroups)
        {
            groups[name].Name = name;
            (groups[name].IsActive, groups[name].ShowOnDashboard, groups[name].ShowOnSitrep) = (true, dashboard, sitrep);
            db.ItemGroupStockLevels.RemoveRange(groups[name].StockLevels);
        }
        // Every type goes back to the catalog's category, then two categories an admin might have added: one with an item type, one still empty.
        foreach (var type in CatalogDefaults.ItemTypes) types[type.Name].ItemGroup = groups[type.Group];
        foreach (var name in new[] { SeedScenarios.AddedCategory, SeedScenarios.EmptyCategory })
        {
            if (!groups.TryGetValue(name, out var added)) db.ItemGroups.Add(groups[name] = added = new ItemGroup { Name = name });
            (added.IsActive, added.ShowOnDashboard, added.ShowOnSitrep) = (true, false, false);
            db.ItemGroupStockLevels.RemoveRange(added.StockLevels);
        }
        // In order of name, except that the two added ones come last.
        var order = CatalogDefaults.ItemGroups.Select(g => g.Name).Order().Append(SeedScenarios.AddedCategory).Append(SeedScenarios.EmptyCategory).ToList();
        for (var i = 0; i < order.Count; i++) groups[order[i]].SortOrder = (i + 1) * 10;
        types[SeedScenarios.AddedCategoryType].ItemGroup = groups[SeedScenarios.AddedCategory];
        groups["GPS"].ShowOnDashboard = false;
        groups["Radios"].ShowOnSitrep = false;
        await db.SaveChangesAsync(ct);
        db.ItemGroupStockLevels.AddRange(
            new ItemGroupStockLevel { ItemGroup = groups["Laptops"], Below = 200, Color = "#ffb900" },
            new ItemGroupStockLevel { ItemGroup = groups["Laptops"], Below = 100, Color = "#d13438" },
            new ItemGroupStockLevel { ItemGroup = groups["Cell Phones"], Below = 10, Color = "#ffb900" },
            new ItemGroupStockLevel { ItemGroup = groups["Printers"], Below = 1, Color = "#d13438" });
    }

    public static async Task SeedAsync(ApplicationDbContext db, DateTime now, CancellationToken ct = default)
    {
        await CatalogSeeder.EnsureDefaultsAsync(db, ct);
        var types = await db.ItemTypes.ToDictionaryAsync(t => t.Name, ct);
        var (lfc, nhq, misc) = National(db);
        // The dashboard watches two item types: laptops, with a restock level no DR meets, and printers, in their own color.
        var laptop = types["LT-E5480"];
        (laptop.DashboardColor, laptop.RestockBelow) = ("#0f6cbd", 100);
        types["PRN-OKI"].DashboardColor = "#c239b3";
        await SeedTilesAsync(db, types, ct);

        var drs = await db.DisasterResponses.Include(d => d.Users).ToDictionaryAsync(d => d.DrNumber, ct);
        SeedTornado(new Ctx(db, types, drs[SeedScenarios.TornadoDr], lfc, now), nhq, misc);
        SeedWildfire(new Ctx(db, types, drs[SeedScenarios.WildfireDr], lfc, now), nhq);
        // A tornado location that the wildfire DR uses too, and an external vendor on each DR that the other does not see.
        var yard = new Location { DisasterResponse = drs[SeedScenarios.TornadoDr], Code = SeedScenarios.SharedPlace, Name = "Shared Staging Yard", City = "Joplin", State = "MO", IsSite = true };
        yard.AlsoOn.Add(new DrOutsidePlace { DisasterResponse = drs[SeedScenarios.WildfireDr] });
        db.Locations.Add(yard);
        db.Vendors.AddRange(
            new Vendor { DisasterResponse = drs[SeedScenarios.TornadoDr], Code = SeedScenarios.TornadoVendor, CompanyName = "Regional Radio Rentals", City = "Tulsa", State = "OK" },
            new Vendor { DisasterResponse = drs[SeedScenarios.WildfireDr], Code = SeedScenarios.WildfireVendor, CompanyName = "Sierra Generator Rentals", City = "Redding", State = "CA" });
        await db.SaveChangesAsync(ct);
        // Notes and a notification, on the tornado DR.
        var tornadoId = drs[SeedScenarios.TornadoDr].Id;
        var noted = await db.InventoryItems.Where(i => i.DisasterResponseId == tornadoId && i.IsActive).OrderBy(i => i.ItemNumber).FirstAsync(ct);
        db.ItemNotes.AddRange(
            new ItemNote { ItemId = noted.Id, DisasterResponseId = tornadoId, Text = "Loaned to the shelter overnight." },
            new ItemNote { ItemId = noted.Id, DisasterResponseId = tornadoId, Text = "Screen is cracked.", IsMaintenance = true });
        noted.MaintenanceNote = noted.MaintenanceNote.Length > 0 ? noted.MaintenanceNote : "Screen is cracked.";
        db.Notifications.Add(new Notification { DisasterResponseId = tornadoId, Title = "Welcome to DR 466-22", Body = "Notices about your equipment appear here.", Link = "/inventory", CreatedAtUtc = now, CreatedBy = "seed" });
        SeedFlood(new Ctx(db, types, drs[SeedScenarios.FloodDr], lfc, now), nhq);
        // Missing stock: the center is emailed, and something it has turned up is waiting for the site to confirm it.
        lfc.ContactEmail = SeedScenarios.CenterContactEmail;
        var tornado = drs[SeedScenarios.TornadoDr];
        var hq = db.Locations.Local.Single(l => l.DisasterResponse == tornado && l.Code == "DROHQ");
        var turnedUp = new InventoryItem
        {
            DisasterResponse = tornado,
            ItemType = types["BAR"],
            ItemNumber = SeedScenarios.TurnedUpItem,
            Description = "Scanner that turned up",
            Status = ItemStatus.InStock,
            Location = hq,
            DateInStockUtc = now,
        };
        db.InventoryItems.Add(turnedUp);
        db.ItemConfirmations.Add(new ItemConfirmation { DisasterResponse = tornado, Item = turnedUp, Location = hq });
        // Made-up sizes (inches), so there is something to suggest what fits. Sizes already entered are left alone.
        foreach (var (name, length, width, height) in SeedScenarios.SampleSizes)
            if (types.TryGetValue(name, out var type) && type.LengthInches is null)
                (type.LengthInches, type.WidthInches, type.HeightInches) = (length, width, height);
        // Two types have default accessories, unless an admin has set some, and one laptop differs from its type.
        foreach (var (name, accessories) in SeedScenarios.SampleAccessories)
            if (types.TryGetValue(name, out var type) && type.DefaultAccessories.Length == 0) type.DefaultAccessories = accessories;
        db.InventoryItems.Local.Single(i => i.DisasterResponse == tornado && i.ItemNumber == SeedScenarios.LaptopWithItsOwnAccessories).Accessories = SeedScenarios.ItsOwnAccessories;
        // Every case type gets a size (its container's, else a middling one) and, where its description says so ("6PK"), how many it holds.
        var containers = CatalogDefaults.Containers.ToDictionary(c => c.Name);
        foreach (var (name, _, isCase, _, container, _, _) in CatalogDefaults.ItemTypes)
        {
            if (!isCase || !types.TryGetValue(name, out var type)) continue;
            if (type.LengthInches is null)
            {
                var size = container is not null && containers.TryGetValue(container, out var found) && found.Length is not null
                    ? (found.Length.Value, found.Width!.Value, found.Depth!.Value) : (24d, 18d, 12d);
                (type.LengthInches, type.WidthInches, type.HeightInches) = ((decimal)size.Item1, (decimal)size.Item2, (decimal)size.Item3);
            }
            if (type.Capacity is null && name != CaseFit.BoxTypeName && Regex.Match(type.Description, @"(\d+) ?PK") is { Success: true } pack)
                type.Capacity = int.Parse(pack.Groups[1].Value, CultureInfo.InvariantCulture);
        }
        // Each case has its item type's size, but one box was measured and is bigger than the rest.
        foreach (var held in db.InventoryItems.Local.Where(i => i.ItemType is { IsCase: true })) held.TakeSizeFrom(held.ItemType!);
        var bigger = db.InventoryItems.Local.Single(i => i.DisasterResponse == tornado && i.ItemNumber == SeedScenarios.MixedBox);
        (bigger.LengthInches, bigger.WidthInches, bigger.HeightInches) = SeedScenarios.MixedBoxSize;
        await db.SaveChangesAsync(ct);
        await SeedPastAsync(db, drs[SeedScenarios.FloodDr].Id, lfc.Id, now, ct);
        await LodgeStaffAsync(db, ct);
        await SeedImportMappingsAsync(db, ct);
    }

    /// <summary>
    /// Gives one laptop on the tornado DR a past: a year on the flood DR, where a loose hinge was found and mended, then the warehouse,
    /// then the tornado DR, where its battery was replaced. Its history is read from the audit log, so that is what is written here.
    /// </summary>
    private static async Task SeedPastAsync(ApplicationDbContext db, int floodId, int warehouseId, DateTime now, CancellationToken ct)
    {
        var item = await db.InventoryItems.SingleAsync(i => i.ItemNumber == SeedScenarios.LaptopIssuedAndReturned && i.DisasterResponse!.DrNumber == SeedScenarios.TornadoDr, ct);
        var floodHq = await db.Locations.Where(l => l.DisasterResponseId == floodId && l.Code == SeedScenarios.HqCode).Select(l => l.Id).SingleAsync(ct);
        var recorded = await db.AuditLog.Where(a => a.EntityName == nameof(InventoryItem) && a.EntityId == item.Id).ToListAsync(ct);
        item.CreatedAtUtc = now.AddDays(-400);
        foreach (var entry in recorded)
        {
            entry.ChangedAtUtc = item.CreatedAtUtc;
            if (entry.FieldName == nameof(InventoryItem.DisasterResponseId)) entry.NewValue = $"{floodId}";
            if (entry.FieldName == nameof(InventoryItem.LocationId)) entry.NewValue = $"{floodHq}";
        }

        void Changed(int daysAgo, string field, object? before, object? after) => db.AuditLog.Add(new AuditLogEntry
        {
            EntityName = nameof(InventoryItem),
            EntityId = item.Id,
            FieldName = field,
            OldValue = before?.ToString(),
            NewValue = after?.ToString(),
            ChangeType = nameof(EntityState.Modified),
            ChangedBy = "seed",
            ChangedAtUtc = now.AddDays(-daysAgo),
        });
        void Status(int daysAgo, ItemStatus before, ItemStatus after) => Changed(daysAgo, nameof(InventoryItem.Status), before, after);
        void Place(int daysAgo, int? before, int? after) => Changed(daysAgo, nameof(InventoryItem.LocationId), before, after);

        Changed(350, nameof(InventoryItem.MaintenanceNote), "", SeedScenarios.PastMaintenanceTyped);
        Changed(345, nameof(InventoryItem.MaintenanceNote), SeedScenarios.PastMaintenanceTyped, "");
        Status(330, ItemStatus.InStock, ItemStatus.InTransit);
        Place(330, floodHq, null);
        Status(325, ItemStatus.InTransit, ItemStatus.InStock);
        Place(325, null, warehouseId);
        Changed(15, nameof(InventoryItem.DisasterResponseId), floodId, item.DisasterResponseId);
        Status(15, ItemStatus.InStock, ItemStatus.InTransit);
        Place(15, warehouseId, null);
        Status(12, ItemStatus.InTransit, ItemStatus.InStock);
        Place(12, null, item.LocationId);
        // Issued and returned, as its issue record says.
        Status(9, ItemStatus.InStock, ItemStatus.Issued);
        Place(9, item.LocationId, null);
        Status(4, ItemStatus.Issued, ItemStatus.InStock);
        Place(4, null, item.LocationId);
        var noted = new ItemNote
        {
            ItemId = item.Id,
            DisasterResponseId = item.DisasterResponseId,
            Text = SeedScenarios.PastMaintenanceNoted,
            IsMaintenance = true,
            ResolvedAtUtc = now.AddDays(-2),
            ResolvedBy = "seed",
            Resolution = SeedScenarios.PastMaintenanceDone,
        };
        db.ItemNotes.Add(noted);
        await db.SaveChangesAsync(ct);
        // Saving stamps a new note with the time it was saved.
        noted.CreatedAtUtc = now.AddDays(-3);
        await db.SaveChangesAsync(ct);
    }

    /// <summary>What the lines of the sample shipper file mean (docs/features/shipper-import-sample.csv).</summary>
    private static async Task SeedImportMappingsAsync(ApplicationDbContext db, CancellationToken ct)
    {
        var types = await db.ItemTypes.Where(t => t.Name == CaseFit.BoxTypeName || t.Name == "LT-E5470").ToDictionaryAsync(t => t.Name, t => t.Id, ct);
        db.ImportMappings.AddRange(
            new ImportMapping { Description = "SHIPPING BOX", ItemTypeId = types[CaseFit.BoxTypeName] },
            new ImportMapping { Description = "DELL LATITUDE E5470", ItemTypeId = types["LT-E5470"] },
            new ImportMapping { Description = "PACKING SLIP" });
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Gives one person a full GAP assignment with a hotel and a vehicle, once those have their ids.</summary>
    private static async Task LodgeStaffAsync(ApplicationDbContext db, CancellationToken ct)
    {
        var alex = await db.Staff.Include(s => s.DisasterResponse)
            .FirstOrDefaultAsync(s => s.FirstName == "Alex" && s.LastName == "Rivera" && s.DisasterResponse!.DrNumber == SeedScenarios.TornadoDr, ct);
        if (alex is null) return;
        alex.ActivityCode = "Communications";
        alex.ArrivedOn = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-9));
        alex.HotelId = await db.Hotels.Where(h => h.DisasterResponseId == alex.DisasterResponseId).OrderBy(h => h.Name).Select(h => (int?)h.Id).FirstOrDefaultAsync(ct);
        alex.VehicleId = await db.Vehicles.Where(v => v.DisasterResponseId == alex.DisasterResponseId).OrderBy(v => v.Make).Select(v => (int?)v.Id).FirstOrDefaultAsync(ct);
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Training DRs get only a headquarters location, like a freshly opened DR; trainees add the rest. The national center is shared.</summary>
    public static async Task SeedTrainingAsync(ApplicationDbContext db, IReadOnlyList<DisasterResponse> trainingDrs, CancellationToken ct = default)
    {
        National(db);
        foreach (var dr in trainingDrs)
        {
            db.Locations.Add(new Location
            {
                DisasterResponse = dr,
                Code = SeedScenarios.HqCode,
                Name = $"{dr.Name} headquarters",
                AddressLine1 = "1 Training Way",
                City = "Springfield",
                State = "IL",
                ZipCode = "62701",
                IsSite = true,
            });
        }
        await db.SaveChangesAsync(ct);
    }

    private static Vendor Sendable(DisasterResponse? dr, string code, string name, string city, string state) => new()
    {
        DisasterResponse = dr,
        Code = code,
        CompanyName = name,
        City = city,
        State = state,
        CanShipTo = true,
        Location = new Location { Code = code, Name = name, City = city, State = state, IsSite = true },
    };

    private static void SeedTornado(Ctx c, Vendor nhq, Vendor misc)
    {
        var opened = new DateOnly(2021, 12, 13);
        var hq = c.Loc(SeedScenarios.HqCode, "Mayfield Area Chapter", "Mayfield", "KY", opened: opened);
        var shelter = c.Loc(SeedScenarios.ShelterCode, "Graves County Shelter", "Mayfield", "KY", parent: hq, opened: opened.AddDays(2));
        c.Loc(SeedScenarios.KitchenCode, "Disaster Kitchen", "Wingo", "KY", opened: opened.AddDays(3));
        var closet = c.Loc(SeedScenarios.ClosetCode, "Equipment closet", "Mayfield", "KY", isSite: false, parent: hq, opened: opened);
        c.Loc(SeedScenarios.ClosedSiteCode, "Closed Brookshire Inn", "Inez", "KY", opened: opened, closed: opened.AddDays(20));
        var verizon = new Vendor { DisasterResponse = c.Dr, Code = "VZW", CompanyName = "Verizon Wireless", City = "Bedminster", State = "NJ", ZipCode = "07921" };
        c.Db.Vendors.Add(verizon);

        // 10. Staff, including someone who has left
        var alex = c.Person("Alex", "Rivera", "Chief");
        var blake = c.Person("Blake", "Nguyen", "Manager");
        var casey = c.Person("Casey", "Morgan", "ServiceAssociate");
        var drew = c.Person("Drew", "Patel", "Supervisor", "MassCare");
        // The sample DR user is on the staff as well: adding a user to a DR adds staff.
        foreach (var user in c.Dr.Users) c.Person("Dana", "Reyes", "Manager", email: user.UserEmail);
        c.Person("Jordan", "Ellis", "ServiceAssociate", active: false, email: SeedScenarios.DepartedStaffEmail);
        // Coming and going soon, for the SitRep: one flies in, one goes home.
        var today = DateOnly.FromDateTime(c.Now);
        c.Person("Morgan", "Lee", "Supervisor", "MassCare").ArrivedOn = today.AddDays(3);
        blake.DepartedOn = today.AddDays(5);

        // 1. Loose items in stock: with a serial number, with only an asset number, one that a count will not find, one retired
        c.Item("LT-E5470", SeedScenarios.LaptopWithSerial, "Laptop: Dell E5470", hq, serial: "SN-E547-0001", asset: "083001", vendor: nhq, price: 1250m, manufacturer: "Dell", model: "E5470");
        c.Item("LT-E5470", SeedScenarios.LaptopAssetOnly, "Laptop: Dell E5470", hq, asset: "083002", vendor: nhq, price: 1250m, manufacturer: "Dell", model: "E5470");
        var missing = c.Item("LT-E5470", SeedScenarios.LaptopMissingAfterCount, "Laptop: Dell E5470", hq, serial: "SN-E547-0003", vendor: nhq, price: 1250m, manufacturer: "Dell", model: "E5470");
        c.Item("LT-E5470", SeedScenarios.RetiredLaptop, "Laptop: Dell E5470 (retired)", closet, serial: "SN-E547-0009", vendor: nhq, active: false, manufacturer: "Dell", model: "E5470");

        // 2. A case holding ten phones; the first three are issued
        var phoneCase = c.Item("CASE-VZN", SeedScenarios.PhoneCase, "Verizon Smartphone - 10PK", hq, vendor: verizon, price: 6165.50m, manufacturer: "Pelican", model: "1520");
        var phones = new List<InventoryItem>();
        for (var i = 1; i <= 10; i++)
        {
            var issued = i <= 3;
            phones.Add(c.Item("CELL-VS", $"VZN-{100 + i:0000}", "Smartphone: Verizon", issued ? null : hq, issued ? ItemStatus.Issued : ItemStatus.InStock,
                parent: issued ? null : phoneCase, serial: $"SN-VZN-{100 + i:0000}", vendor: verizon, price: 600m, manufacturer: "Samsung", model: "Galaxy S7"));
        }
        c.Issue(phones[0], alex, hq, daysAgo: 6, accessories: "Charger, case");
        c.Issue(phones[1], blake, shelter, daysAgo: 5);
        c.Issue(phones[2], casey, hq, daysAgo: 2, accessories: "Charger");

        // 3. Issued, then returned: back in stock with a closed issue record
        var returned = c.Item("LT-E5470", SeedScenarios.LaptopIssuedAndReturned, "Laptop: Dell E5470", hq, serial: "SN-E547-0004", vendor: nhq, price: 1250m, manufacturer: "Dell", model: "E5470");
        c.Issue(returned, drew, hq, daysAgo: 9, returnedDaysAgo: 4);

        // Issued, then taken back by the warehouse: no longer on the DR, though it is still recorded there until it ships again
        var radio = c.Item("RAD-UHH", SeedScenarios.ReturnedToWarehouseRadio, "Radio: UHF Handheld", c.Lfc, serial: "SN-RAD-0001", vendor: nhq);
        c.Issue(radio, drew, hq, daysAgo: 9, returnedDaysAgo: 3);

        // 4. Shipment received complete, each case with its own tracking number
        var laptopCase = c.Item("CASE-LE547", SeedScenarios.ReceivedCaseLaptops, "Dell E5470 Laptop - 6PK", hq, vendor: nhq, manufacturer: "Pelican", model: "1620");
        for (var i = 1; i <= 3; i++) c.Item("LT-E5470", $"E547-{100 + i:0000}", "Laptop: Dell E5470", hq, parent: laptopCase, serial: $"SN-E547-{100 + i:0000}", vendor: nhq);
        var hotspotCase = c.Item("CASE-ATH2", SeedScenarios.ReceivedCaseHotspots, "AT&T Hot Spot - 2PK", hq, vendor: nhq);
        for (var i = 1; i <= 2; i++) c.Item("HS-A", $"AHS-{i:0000}", "Mobile Hotspot: AT&T", hq, parent: hotspotCase, serial: $"SN-AHS-{i:0000}", vendor: nhq);
        var shipA = c.Ship(c.Lfc, hq, shippedDaysAgo: 8, receivedDaysAgo: 6);
        c.Pack(shipA, laptopCase, SeedScenarios.ReceivedLaptopTracking, "FedEx", shipped: true, received: true);
        c.Pack(shipA, hotspotCase, SeedScenarios.ReceivedHotspotTracking, "FedEx", shipped: true, received: true);

        // 5. Shipment partly received: the tablet case is on the shelf, the cradlepoint kit is still on the truck
        var tabletCase = c.Item("CASE-GALT", SeedScenarios.PartialReceivedCase, "Samsung Galaxy Tablet Kit", hq, vendor: nhq);
        for (var i = 1; i <= 4; i++) c.Item("TBLT-SGAL", $"GALT-{i:0000}", "Tablet: Samsung Galaxy", hq, parent: tabletCase, serial: $"SN-GALT-{i:0000}", vendor: nhq);
        var cradleCase = c.Item("CASE-CPK", SeedScenarios.PartialOnTruckCase, "Cradlepoint Kit", null, ItemStatus.InTransit, vendor: nhq);
        for (var i = 1; i <= 2; i++) c.Item("RTR-CELL", $"CPK-{i:0000}", "Cradlepoint cellular router", null, ItemStatus.InTransit, parent: cradleCase, serial: $"SN-CPK-{i:0000}", vendor: nhq);
        var shipB = c.Ship(c.Lfc, hq, shippedDaysAgo: 2, receivedDaysAgo: null);
        c.Pack(shipB, tabletCase, "794600000021", "FedEx", shipped: true, received: true);
        c.Pack(shipB, cradleCase, SeedScenarios.PartialOnTruckTracking, "FedEx", shipped: true, received: false);

        // 6. Shipment received with a discrepancy: the case arrived but one hotspot was not in it
        var discCase = c.Item("CASE-VZH5", SeedScenarios.DiscrepancyCase, "Verizon Hot Spot - 5PK", closet, vendor: verizon);
        for (var i = 1; i <= 4; i++) c.Item("HS-V", $"VHS-{i:0000}", "Mobile Hotspot: Verizon", closet, parent: discCase, serial: $"SN-VHS-{i:0000}", vendor: verizon);
        var lost = c.Item("HS-V", SeedScenarios.DiscrepancyMissingItem, "Mobile Hotspot: Verizon", null, ItemStatus.Missing, parent: discCase, serial: "SN-VHS-0005", vendor: verizon);
        var shipC = c.Ship(c.Lfc, hq, shippedDaysAgo: 12, receivedDaysAgo: 10);
        var discShipment = c.Pack(shipC, discCase, "794600000031", "FedEx", shipped: true, received: true, note: "Only 4 of 5 hotspots in the case.");
        discShipment.Items.Single(i => i.Item == lost).IsReceived = false;

        // 7. Return shipment from the DR back to the LFC, in transit with its own tracking number
        var returnCase = c.Item("CASE-LE548", SeedScenarios.ReturnCase, "Dell E5480 Laptop - 6PK", null, ItemStatus.InTransit, vendor: nhq);
        for (var i = 1; i <= 2; i++) c.Item("LT-E5480", $"E548-{100 + i:0000}", "Laptop: Dell E5480", null, ItemStatus.InTransit, parent: returnCase, serial: $"SN-E548-{100 + i:0000}", vendor: nhq);
        var shipD = c.Ship(hq, c.Lfc, shippedDaysAgo: 1, receivedDaysAgo: null);
        c.Pack(shipD, returnCase, SeedScenarios.ReturnTracking, "Ups", shipped: true, received: false);

        // Vendors equipment is sent to: an internal one every DR can use, with an item already there, and a chapter only this DR sends to.
        var microsoft = Sendable(null, SeedScenarios.OutsideVendorPlace, "Microsoft", "Redmond", "WA");
        (microsoft.ContactName, microsoft.Phone, microsoft.ContactEmail) = ("Pat Jordan", "555-0142", "returns@example.org");
        (microsoft.Location!.ContactName, microsoft.Location.Phone, microsoft.Location.ContactEmail) = (microsoft.ContactName, microsoft.Phone, microsoft.ContactEmail);
        c.Db.Vendors.AddRange(microsoft, Sendable(c.Dr, SeedScenarios.OutsideChapterPlace, "Springfield Chapter", "Springfield", "IL"));
        c.Item("LT-E5480", SeedScenarios.SentOutsideItem, "Laptop: Dell E5480", null, ItemStatus.ReturnedToVendor, serial: "SN-OUT-0001").Location = microsoft.Location;

        // 8. Vendor returns, one per method
        var p1 = c.Item("PRN-OKI", SeedScenarios.PrinterReturnedFedExShipManager, "Okidata Laser Printer", null, ItemStatus.ReturnedToVendor, vendor: nhq, serial: "SN-OKI-0001");
        var p2 = c.Item("PRN-OKI", SeedScenarios.PrinterReturnedManually, "Okidata Laser Printer", null, ItemStatus.ReturnedToVendor, vendor: misc, serial: "SN-OKI-0002");
        var p3 = c.Item("PRN-OKI", SeedScenarios.PrinterTransferredToWildfire, "Okidata Laser Printer", null, ItemStatus.ReturnedToVendor, vendor: nhq, serial: "SN-OKI-0003");
        c.Db.VendorReturns.AddRange(
            new VendorReturn { DisasterResponse = c.Dr, Item = p1, Vendor = nhq, ReturnedAtUtc = c.Now.AddDays(-3), MethodCode = "FedExShipManager", TrackingNumber = SeedScenarios.VendorReturnTracking, Reason = "End of deployment" },
            new VendorReturn { DisasterResponse = c.Dr, Item = p2, Vendor = misc, ReturnedAtUtc = c.Now.AddDays(-3), MethodCode = "Manual", Reason = "Defective" },
            new VendorReturn { DisasterResponse = c.Dr, Item = p3, Vendor = nhq, ReturnedAtUtc = c.Now.AddDays(-2), MethodCode = "Transferred", Reason = $"Sent to DR {SeedScenarios.WildfireDr}" });

        // 8, continued: things still on the shelf that can be returned
        var rtvCase = c.Item("CASE-LE547", SeedScenarios.ReadyToReturnCase, "Dell E5470 Laptop - 6PK", hq, vendor: nhq, manufacturer: "Pelican", model: "1620");
        for (var i = 1; i <= 2; i++) c.Item("LT-E5470", $"RTV-{i:0000}", "Laptop: Dell E5470", hq, parent: rtvCase, serial: $"SN-RTV-{i:0000}", vendor: nhq);
        // 12. A received case nobody has opened yet, and an item with a maintenance issue waiting to go back
        laptopCase.IsSealed = true;
        hotspotCase.MaintenanceNote = SeedScenarios.CaseMaintenanceIssue;
        c.Db.InventoryItems.Local.Single(i => i.DisasterResponse == c.Dr && i.ItemNumber == "RTV-0001").MaintenanceNote = SeedScenarios.MaintenanceIssue;
        // 13. A box holding things that have no case of their own
        var box = c.Item("CASE-BOX", SeedScenarios.MixedBox, "Cardboard box", hq);
        c.Item("BAR", "BAR-0001", "Barcode scanner", hq, parent: box, serial: "SN-BAR-0001", vendor: nhq);
        c.Item("CAM-WEB", "WEB-0001", "USB webcam", hq, parent: box, serial: "SN-WEB-0001", vendor: nhq);
        // 14. A case packed inside that box, with a phone in it
        var inner = c.Item("CASE-VZN", SeedScenarios.CaseInTheBox, "Phone case packed in a box", hq, parent: box);
        c.Item("CELL-VS", SeedScenarios.PhoneInTheInnerCase, "Cell Phone: Verizon smartphone", hq, parent: inner, serial: "SN-VZN-C91", vendor: nhq);
        c.Item("PRN-OKI", SeedScenarios.PrinterFromVendorWithNoAddress, "Okidata Laser Printer", hq, vendor: misc, serial: "SN-OKI-0004");

        // 9. A finished count (found, not found, scanned but unknown, scanned but recorded elsewhere) and one still open
        var count = new CountSession { DisasterResponse = c.Dr, Location = hq, Name = SeedScenarios.CompletedCountName, StartedAtUtc = c.Now.AddDays(-1), CompletedAtUtc = c.Now.AddDays(-1).AddHours(1) };
        foreach (var number in new[] { SeedScenarios.LaptopWithSerial, SeedScenarios.LaptopAssetOnly, SeedScenarios.LaptopIssuedAndReturned })
            count.Lines.Add(new CountLine { Item = c.Db.InventoryItems.Local.Single(i => i.DisasterResponse == c.Dr && i.ItemNumber == number), ScannedNumber = number, Outcome = CountOutcome.Found });
        count.Lines.Add(new CountLine { Item = missing, ScannedNumber = SeedScenarios.LaptopMissingAfterCount, Outcome = CountOutcome.NotFound });
        count.Lines.Add(new CountLine { ScannedNumber = SeedScenarios.UnknownScannedNumber, Outcome = CountOutcome.Unexpected });
        count.Lines.Add(new CountLine { Item = discCase, ScannedNumber = SeedScenarios.DiscrepancyCase, Outcome = CountOutcome.Unexpected });
        missing.Status = ItemStatus.Missing;
        missing.Location = null;
        var open = new CountSession { DisasterResponse = c.Dr, Location = shelter, Name = SeedScenarios.OpenCountName, StartedAtUtc = c.Now.AddMinutes(-20) };
        open.Lines.Add(new CountLine { Item = c.Db.InventoryItems.Local.Single(i => i.DisasterResponse == c.Dr && i.ItemNumber == "VZN-0104"), ScannedNumber = "VZN-0104", Outcome = CountOutcome.Found });
        c.Db.CountSessions.AddRange(count, open);

        // Hotels, vehicles and SitReps
        c.Db.Hotels.AddRange(
            new Hotel { DisasterResponse = c.Dr, Name = "Comfort Inn Suites", AddressLine1 = "123 Main Street", City = "Mayfield", State = "KY", Phone = "555-0111" },
            new Hotel { DisasterResponse = c.Dr, Name = "Holiday Inn Express", AddressLine1 = "456 Broadway", City = "Paducah", State = "KY", Phone = "555-0112", LodgingHotelId = 9001 });
        c.Db.Vehicles.AddRange(
            new Vehicle { DisasterResponse = c.Dr, Make = "Ford", Model = "Transit", ColorCode = "White", PlateNumber = "ORG-1234", PlateState = "KY", KeyNumber = "12", HasGasCard = true, IsRedCross = true },
            new Vehicle { DisasterResponse = c.Dr, Make = "Toyota", Model = "Camry", ColorCode = "Silver", PlateNumber = "RNT-5678", PlateState = "TN", KeyNumber = "7", RentalLocation = "Paducah airport" });
        // The oldest was filed before the figures were kept. The other two have their own, different from what the DR has now.
        c.Db.SitReps.AddRange(
            new SitRep { DisasterResponse = c.Dr, ReportDate = today.AddDays(-2), Summary = "Day 1: equipment on hand reconciled; shipments tracked per case." },
            new SitRep
            {
                DisasterResponse = c.Dr,
                ReportDate = today.AddDays(-1),
                Summary = "Day 2: equipment on hand reconciled; shipments tracked per case.\nThe Graves County shelter network came up at noon.",
                Planned = "Set up the disaster kitchen in Wingo.",
                Problems = "Power at the shelter drops out in the evening.",
                StaffingNeeds = "One networking associate from Thursday.",
                InventoryNeeds = "- 10 laptops for the kitchen\n- 2 printers",
                FiguresJson = Figures(today.AddDays(-1), 41, 12),
            },
            new SitRep
            {
                DisasterResponse = c.Dr,
                ReportDate = today,
                Summary = "Day 3: equipment on hand reconciled; shipments tracked per case.",
                Planned = "Open the kitchen and move two laptops there.\nReturn the empty phone cases.",
                Problems = "One laptop could not be found in the last count.",
                StaffNotes = "Casey Morgan covers Blake Nguyen's work until a new manager arrives.",
                StaffingNeeds = "A manager to replace Blake Nguyen.",
                InventoryNeeds = "- 5 hot spots by the weekend\n- Toner for the shelter printer",
                FiguresJson = Figures(today, 40, 13),
            });

        string Figures(DateOnly asOf, int laptopsInStock, int laptopsIssued) => System.Text.Json.JsonSerializer.Serialize(new SitRepFigures(
            asOf, asOf.AddDays(-1), 6, [new("Disaster Services Technology", 5), new("Mass Care", 1)],
            [], [], [new("Morgan Lee", "Supervisor", "Mass Care", today.AddDays(3))], [new("Blake Nguyen", "Manager", "Disaster Services Technology", today.AddDays(5))],
            asOf, [new("Laptops", laptopsInStock, laptopsIssued), new("Printers", 3, 1)]));
    }

    private static void SeedWildfire(Ctx c, Vendor nhq)
    {
        var hq = c.Loc(SeedScenarios.HqCode, "Shasta Area Chapter", "Redding", "CA", opened: new DateOnly(2026, 8, 3));
        var person = c.Person("Emery", "Clark", "Manager");
        // The same item number as the tornado DR's first laptop: item numbers are unique within a DR, not across them.
        c.Item("LT-E5470", SeedScenarios.LaptopWithSerial, "Laptop: Dell E5470", hq, serial: "SN-WILD-0001", vendor: nhq, manufacturer: "Dell", model: "E5470");
        var phone = c.Item("CELL-VS", "VZN-0201", "Smartphone: Verizon", null, ItemStatus.Issued, serial: "SN-WILD-0201", vendor: nhq);
        c.Issue(phone, person, hq, daysAgo: 1);
        // Arrives by the transfer from the tornado DR (vendor return method "Transferred").
        c.Item("PRN-OKI", SeedScenarios.PrinterTransferredToWildfire, "Okidata Laser Printer", hq, serial: "SN-OKI-0003", vendor: nhq).ReceivedVia = $"Transfer from DR {SeedScenarios.TornadoDr}";
        c.Db.Hotels.Add(new Hotel { DisasterResponse = c.Dr, Name = "Redding Inn", AddressLine1 = "1 Hilltop Drive", City = "Redding", State = "CA", Phone = "555-0121" });
        c.Db.Vehicles.Add(new Vehicle { DisasterResponse = c.Dr, Make = "Chevrolet", Model = "Express", ColorCode = "White", PlateNumber = "ORG-9001", PlateState = "CA", IsRedCross = true });
        c.Db.SitReps.Add(new SitRep { DisasterResponse = c.Dr, ReportDate = DateOnly.FromDateTime(c.Now), Summary = "Opening day: headquarters set up.", Planned = "Open the first shelter.", StaffingNeeds = "Two networking associates." });
    }

    private static void SeedFlood(Ctx c, Vendor nhq)
    {
        var opened = new DateOnly(2025, 9, 1);
        var hq = c.Loc(SeedScenarios.HqCode, "Harris County Chapter", "Houston", "TX", opened: opened, closed: new DateOnly(2025, 12, 15));
        var leaver = c.Person("Frankie", "Lopez", "ServiceAssociate", active: false);
        // A closed DR: everything was issued and returned, then sent back to the vendor.
        for (var i = 1; i <= 3; i++)
        {
            var item = c.Item("LT-E5480", $"E548-{i:0000}", "Laptop: Dell E5480", null, ItemStatus.ReturnedToVendor, serial: $"SN-FLD-{i:0000}", vendor: nhq);
            c.Issue(item, leaver, hq, daysAgo: 400, returnedDaysAgo: 330);
            c.Db.VendorReturns.Add(new VendorReturn { DisasterResponse = c.Dr, Item = item, Vendor = nhq, ReturnedAtUtc = c.Now.AddDays(-320), MethodCode = "FedExOnline", TrackingNumber = $"794600001{i:000}", Reason = "End of deployment" });
        }
        // 11. Cases returned to the LFC and now on its shelf, so there is something to send from the center.
        var laptops = c.Item("CASE-LE548", SeedScenarios.WarehouseLaptopCase, "Dell E5480 Laptop - 6PK", c.Lfc, vendor: nhq, manufacturer: "Pelican", model: "1620");
        for (var i = 1; i <= 3; i++) c.Item("LT-E5480", $"LFC-LT-{i:000}", "Laptop: Dell E5480", c.Lfc, parent: laptops, serial: $"SN-LFC-LT-{i:000}", vendor: nhq);
        var hotspots = c.Item("CASE-VZH5", SeedScenarios.WarehouseHotspotCase, "Verizon Hot Spot - 5PK", c.Lfc, vendor: nhq);
        for (var i = 1; i <= 5; i++) c.Item("HS-V", $"LFC-HS-{i:000}", "Mobile Hotspot: Verizon", c.Lfc, parent: hotspots, serial: $"SN-LFC-HS-{i:000}", vendor: nhq);
        laptops.IsSealed = hotspots.IsSealed = true;
        c.Db.SitReps.Add(new SitRep { DisasterResponse = c.Dr, ReportDate = new DateOnly(2025, 12, 15), Summary = "Closing report: all equipment returned." });
    }
}
