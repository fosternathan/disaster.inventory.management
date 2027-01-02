using Dims.Api.Controllers;
using Dims.Application.Dtos;
using Dims.Domain.Entities;
using Dims.Domain.Enums;
using Dims.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using static Dims.Tests.Results;

namespace Dims.Tests.SqlServer;

/// <summary>
/// What the in-memory provider cannot show: the migrations apply to an empty server and match the model, row versions are generated and
/// enforced, and the SQL the queries translate to actually runs.
/// </summary>
[Collection(SqlServerCollection.Name)]
public class SqlServerTests(SqlServerFixture sql)
{
    [Fact]
    public async Task The_migrations_build_the_database_the_model_describes()
    {
        await using var db = await sql.CreateDatabaseAsync();

        Assert.Empty(await db.Database.GetPendingMigrationsAsync());
        Assert.False(db.Database.HasPendingModelChanges(), "The model has changes no migration covers; add a migration.");
    }

    [Fact]
    public async Task The_built_in_lookup_values_are_seeded()
    {
        await using var db = await sql.CreateDatabaseAsync();

        Assert.NotEmpty(await db.Set<Dims.Domain.Entities.LookupValue>().ToListAsync());
    }

    [Fact]
    public async Task The_dashboard_queries_run_on_the_server()
    {
        await using var db = await sql.CreateDatabaseAsync();
        await DatabaseSeeder.SeedAsync(db);
        var admin = new TestCurrentUser(AppRole.Admin);

        var overview = (await new OverviewController(db, new Dims.Infrastructure.Services.DrAccessScope(db, admin), admin).Get(default)).Value!;

        var tornado = overview.DisasterResponses.Single(d => d.DrNumber == SeedScenarios.TornadoDr);
        Assert.Equal(0, tornado.Tiles!.Single(t => t.Name == "Radios").InStock);
        Assert.DoesNotContain(tornado.Tiles!, t => t.Name == "Satellites");
    }

    [Fact]
    public async Task Scenario_281_the_SitRep_figures_are_read_and_saved_on_the_server()
    {
        await using var db = await sql.CreateDatabaseAsync();
        await DatabaseSeeder.SeedAsync(db);
        var admin = new TestCurrentUser(AppRole.Admin);
        var tornado = await db.DisasterResponses.Where(d => d.DrNumber == SeedScenarios.TornadoDr).Select(d => d.Id).SingleAsync();
        var sitreps = new SitRepsController(db, new Dims.Infrastructure.Services.DrAccessScope(db, admin), admin);
        var today = (await sitreps.GetAll(tornado, default)).Value![0];

        Assert.IsType<Microsoft.AspNetCore.Mvc.OkObjectResult>(await sitreps.Update(tornado, today.Id, today with { RefreshFigures = true }, default));

        var staff = (await sitreps.Get(tornado, today.Id, default)).Value!.Sections.Single(s => s.Title == "Staff").Lines;
        Assert.Contains(staff, l => l.StartsWith("- Morgan Lee, Supervisor, Mass Care"));
    }

    [Fact]
    public async Task A_row_version_is_generated_and_changes_on_every_save()
    {
        await using var db = await sql.CreateDatabaseAsync();
        var dr = Seed.DisasterResponse(db);
        var first = (byte[])db.Entry(dr).Property("RowVersion").CurrentValue!;

        dr.Name = "Changed";
        await db.SaveChangesAsync();
        var second = (byte[])db.Entry(dr).Property("RowVersion").CurrentValue!;

        Assert.NotEmpty(first);
        Assert.NotEqual(first, second);
    }

    [Fact]
    public async Task Saving_with_a_stale_row_version_is_refused_by_the_database()
    {
        await using var db = await sql.CreateDatabaseAsync();
        var dr = Seed.DisasterResponse(db);
        var staleToken = Convert.ToBase64String((byte[])db.Entry(dr).Property("RowVersion").CurrentValue!);

        // Someone else saves first.
        await using (var other = SqlServerFixture.Another(db))
        {
            var theirs = await other.Set<Dims.Domain.Entities.DisasterResponse>().SingleAsync(d => d.Id == dr.Id);
            theirs.Name = "Theirs";
            await other.SaveChangesAsync();
        }

        // My edit arrives on a fresh request (its own context) carrying the token I read earlier.
        await using var mine = SqlServerFixture.Another(db);
        var user = new TestCurrentUser();
        var controller = new DisasterResponsesController(mine, user, new Dims.Infrastructure.Services.DrAccessScope(mine, user));
        var result = await controller.Update(dr.Id, new UpsertDisasterResponseDto(dr.DrNumber, "Mine", DisasterResponseStatus.Open, null, null) { RowVersion = staleToken }, default);

        Assert.Equal(409, StatusOf(result));
    }

    [Fact]
    public async Task The_scoped_user_list_query_runs_in_sql()
    {
        await using var db = await sql.CreateDatabaseAsync();
        var mine = Seed.DisasterResponse(db, "100-26");
        Seed.DisasterResponse(db, "200-26");
        db.Set<Dims.Domain.Entities.DisasterResponseUser>().Add(new() { DisasterResponseId = mine.Id, UserEmail = "dana@example.org" });
        await db.SaveChangesAsync();
        var user = new TestCurrentUser(AppRole.DrUser, "dana@example.org");

        var list = ValueOf(await new DisasterResponsesController(db, user, new Dims.Infrastructure.Services.DrAccessScope(db, user)).GetAll(default));

        Assert.Equal(["100-26"], list.Select(d => d.DrNumber));
    }

    [Fact]
    public async Task The_sample_data_loads_on_SQL_Server_and_can_be_reloaded()
    {
        await using var db = await sql.CreateDatabaseAsync();

        await Dims.Infrastructure.Persistence.DatabaseSeeder.SeedAsync(db);
        var first = (await db.InventoryItems.CountAsync(), await db.ShipmentCases.CountAsync(), await db.CountLines.CountAsync());
        await Dims.Infrastructure.Persistence.DatabaseSeeder.SeedAsync(db);

        Assert.True(first.Item1 > 40);
        Assert.Equal(first, (await db.InventoryItems.CountAsync(), await db.ShipmentCases.CountAsync(), await db.CountLines.CountAsync()));
        Assert.Equal(CatalogCount(), await db.ItemTypes.CountAsync());
    }

    // Scenarios 290 to 293
    [Fact]
    public async Task A_category_is_added_filled_and_removed_and_no_equipment_is_lost()
    {
        await using var db = await sql.CreateDatabaseAsync();
        await DatabaseSeeder.SeedAsync(db);
        var groups = new ItemGroupsController(db);
        var items = await db.InventoryItems.CountAsync();
        var laptops = await db.ItemGroups.SingleAsync(g => g.Name == "Laptops");
        var types = await db.ItemTypes.Where(t => t.ItemGroupId == laptops.Id).Select(t => t.Id).ToListAsync();

        var added = (await groups.Create(new NewItemGroupDto("Computers"), default)).Value!;
        Assert.Equal(409, StatusOf((await groups.Create(new NewItemGroupDto("COMPUTERS"), default)).Result!));
        Assert.Equal(204, StatusOf(await groups.AddItemTypes(added.Id, new ItemGroupItemTypesDto(types), default)));
        Assert.Equal(204, StatusOf(await groups.Remove(laptops.Id, null, default))); // empty now
        Assert.Equal(409, StatusOf(await groups.Remove(added.Id, null, default)));
        Assert.Equal(laptops.Id, (await groups.Create(new NewItemGroupDto("Laptops"), default)).Value!.Id);
        Assert.Equal(204, StatusOf(await groups.Remove(added.Id, laptops.Id, default)));

        Assert.Equal(types.Order(), (await db.ItemTypes.Where(t => t.ItemGroupId == laptops.Id).Select(t => t.Id).ToListAsync()).Order());
        Assert.Equal(items, await db.InventoryItems.CountAsync());

        // Added back in other letters, a built-in category is still the same one at the next start, and loading the sample data restores it.
        await groups.Create(new NewItemGroupDto("Computers"), default);
        Assert.Equal(204, StatusOf(await groups.Remove(laptops.Id, added.Id, default)));
        await groups.Create(new NewItemGroupDto("laptops"), default);
        await CatalogSeeder.EnsureDefaultsAsync(db);
        Assert.Equal("laptops", (await db.ItemGroups.SingleAsync(g => g.Name == "Laptops")).Name);
        await DatabaseSeeder.SeedAsync(db);
        Assert.Equal("Laptops", (await db.ItemGroups.SingleAsync(g => g.Name == "Laptops")).Name);
    }

    [Fact]
    public async Task The_training_data_loads_on_SQL_Server_after_the_sample_data()
    {
        await using var db = await sql.CreateDatabaseAsync();
        await Dims.Infrastructure.Persistence.DatabaseSeeder.SeedAsync(db);

        await Dims.Infrastructure.Persistence.DatabaseSeeder.SeedTrainingAsync(db, 2, new DateOnly(2026, 11, 1));

        Assert.Equal(["991-27", "992-27"], await db.DisasterResponses.OrderBy(d => d.DrNumber).Select(d => d.DrNumber).ToListAsync());
        Assert.Equal(0, await db.InventoryItems.CountAsync());
    }

    [Fact]
    public async Task Cases_already_in_inventory_get_the_size_of_their_type_when_the_database_is_updated()
    {
        await using var db = await sql.CreateDatabaseAsync();
        // As it was before: a type sized by its container only, one sized by an admin, one with neither, and something that is no case.
        var group = new ItemGroup { Name = "T" };
        var container = new Container { Name = "T 1520", Length = 20, Width = 16, Depth = 8 };
        var dr = Seed.DisasterResponse(db);
        foreach (var type in new[]
        {
            new ItemType { Name = "T-CONTAINER", IsCase = true, ItemGroup = group, Container = container },
            new ItemType { Name = "T-ADMIN", IsCase = true, ItemGroup = group, Container = container, LengthInches = 12, WidthInches = 9, HeightInches = 4.5m },
            new ItemType { Name = "T-NONE", IsCase = true, ItemGroup = group },
            new ItemType { Name = "T-THING", ItemGroup = group, LengthInches = 3, WidthInches = 2, HeightInches = 1 },
        })
            db.InventoryItems.Add(new InventoryItem { DisasterResponseId = dr.Id, ItemType = type, ItemNumber = type.Name });
        await db.SaveChangesAsync();
        var all = db.Database.GetMigrations().ToList();
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync(all[all.FindIndex(m => m.EndsWith("_CaseDimensions")) - 1]);

        await migrator.MigrateAsync();

        var sizes = await db.InventoryItems.AsNoTracking().ToDictionaryAsync(i => i.ItemNumber, i => (i.LengthInches, i.WidthInches, i.HeightInches));
        Assert.Equal((20m, 16m, 8m), sizes["T-CONTAINER"]);
        Assert.Equal((12m, 9m, 4.5m), sizes["T-ADMIN"]);
        Assert.Equal((null, null, null), sizes["T-NONE"]);
        Assert.Equal((null, null, null), sizes["T-THING"]);
    }

    [Fact]
    public async Task The_database_refuses_a_duplicate_item_number_in_one_DR_but_allows_it_in_another()
    {
        await using var db = await sql.CreateDatabaseAsync();
        await Dims.Infrastructure.Persistence.CatalogSeeder.EnsureDefaultsAsync(db);
        var type = await db.ItemTypes.FirstAsync(t => !t.IsCase);
        var a = Seed.DisasterResponse(db, "100-26");
        var b = Seed.DisasterResponse(db, "200-26");
        db.InventoryItems.AddRange(
            new Dims.Domain.Entities.InventoryItem { DisasterResponseId = a.Id, ItemTypeId = type.Id, ItemNumber = "X-1", Description = "one" },
            new Dims.Domain.Entities.InventoryItem { DisasterResponseId = b.Id, ItemTypeId = type.Id, ItemNumber = "X-1", Description = "other DR" });
        await db.SaveChangesAsync();

        db.InventoryItems.Add(new Dims.Domain.Entities.InventoryItem { DisasterResponseId = a.Id, ItemTypeId = type.Id, ItemNumber = "X-1", Description = "dup" });

        await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
    }

    [Fact]
    public async Task A_disaster_response_with_records_cannot_be_deleted_by_the_database()
    {
        await using var db = await sql.CreateDatabaseAsync();
        await Dims.Infrastructure.Persistence.DatabaseSeeder.SeedAsync(db);
        // A fresh context, so nothing related is tracked and the database itself has to say no.
        await using var other = SqlServerFixture.Another(db);
        var tornado = await other.DisasterResponses.SingleAsync(d => d.DrNumber == Dims.Infrastructure.Persistence.SeedScenarios.TornadoDr);

        other.DisasterResponses.Remove(tornado);

        await Assert.ThrowsAsync<DbUpdateException>(() => other.SaveChangesAsync());
    }

    [Fact]
    public async Task The_equipment_endpoints_translate_to_SQL_and_a_count_runs_end_to_end()
    {
        await using var db = await sql.CreateDatabaseAsync();
        await DatabaseSeeder.SeedAsync(db);
        var current = new TestCurrentUser(AppRole.Admin);
        var scope = new Dims.Infrastructure.Services.DrAccessScope(db, current);
        var logger = Microsoft.Extensions.Logging.Abstractions.NullLogger<InventoryController>.Instance;
        var tornado = await db.DisasterResponses.Where(d => d.DrNumber == SeedScenarios.TornadoDr).Select(d => d.Id).SingleAsync();
        var hq = await db.Locations.Where(l => l.DisasterResponseId == tornado && l.Code == SeedScenarios.HqCode).Select(l => l.Id).SingleAsync();

        var inventory = new InventoryController(db, scope, current, logger);
        var all = ValueOf(await inventory.GetAll(tornado, null, null, null, null, null, false, default));
        var issued = ValueOf(await inventory.GetAll(tornado, ItemStatus.Issued, null, null, null, "VZN", false, default));
        var locations = ValueOf(await new LocationsController(db, scope, current, Microsoft.Extensions.Logging.Abstractions.NullLogger<LocationsController>.Instance).GetAll(tornado, default));
        var vendors = ValueOf(await new VendorsController(db, scope, current, Microsoft.Extensions.Logging.Abstractions.NullLogger<VendorsController>.Instance).GetAll(tornado, default));
        Assert.True(all.Count > 40);
        Assert.Equal(3, issued.Count);
        Assert.True(locations.Single(l => l.Id == hq).ItemCount > 10);
        Assert.Contains(vendors, v => v.Code == "NHQ");
        Assert.Equal(SeedScenarios.LaptopWithSerial, ValueOf(await inventory.Lookup(tornado, "SN-E547-0001", default)).ItemNumber);

        var counts = new CountsController(db, scope, current, Microsoft.Extensions.Logging.Abstractions.NullLogger<CountsController>.Instance);
        Assert.Equal(2, ValueOf(await counts.GetAll(tornado, default)).Count);
        var closet = await db.Locations.Where(l => l.DisasterResponseId == tornado && l.Code == SeedScenarios.ClosetCode).Select(l => l.Id).SingleAsync();
        var started = ValueOf(await counts.Start(tornado, new StartCountDto(closet), default));
        Assert.Equal(CountOutcome.Found, ValueOf(await counts.Scan(tornado, started.Session.Id, new ScanDto("SN-VHS-0001"), default)).Outcome);
        var done = ValueOf(await counts.Complete(tornado, started.Session.Id, default));
        Assert.Equal(1, done.Session.FoundCount);
        Assert.Equal(4, done.Session.NotFoundCount); // the closet holds a case and four hotspots; one was scanned
    }


    [Fact]
    public async Task The_shipment_endpoints_translate_to_SQL_and_a_case_ships_and_is_received_end_to_end()
    {
        await using var db = await sql.CreateDatabaseAsync();
        await DatabaseSeeder.SeedAsync(db);
        var current = new TestCurrentUser(AppRole.Admin);
        var scope = new Dims.Infrastructure.Services.DrAccessScope(db, current);
        var shipments = new ShipmentsController(db, scope, current, Microsoft.Extensions.Logging.Abstractions.NullLogger<ShipmentsController>.Instance);
        var tornado = await db.DisasterResponses.Where(d => d.DrNumber == SeedScenarios.TornadoDr).Select(d => d.Id).SingleAsync();
        var hq = await db.Locations.Where(l => l.DisasterResponseId == tornado && l.Code == SeedScenarios.HqCode).Select(l => l.Id).SingleAsync();
        var lfc = await db.Locations.Where(l => l.IsLogisticsCenter).Select(l => l.Id).SingleAsync();

        var list = ValueOf(await shipments.GetAll(tornado, null, null, default));
        Assert.Equal(4, list.Count);
        Assert.Single(ValueOf(await shipments.GetAll(tornado, SeedScenarios.ReceivedLaptopTracking, ShipmentStatus.Received, default)));
        var found = ValueOf(await shipments.ByTracking(tornado, SeedScenarios.PartialOnTruckTracking, default));
        Assert.Equal(2, ValueOf(await shipments.GetById(tornado, found.ShipmentId, default)).Cases.Count);

        // Ship a case that is on the shelf, then receive it at the other end.
        var phoneCase = await db.InventoryItems.Where(i => i.DisasterResponseId == tornado && i.ItemNumber == SeedScenarios.PhoneCase).Select(i => i.Id).SingleAsync();
        var draft = ValueOf(await shipments.Create(tornado, new CreateShipmentDto(hq, lfc, [new ShipCaseDto(phoneCase, "794600009901", "FedEx")]), default));
        var checkedContents = new ShipShipmentDto(null, draft.Cases.Select(c => new ShipCaseContentsDto(c.Id, c.Items.Select(i => i.ItemId).ToList())).ToList());
        var shipped = ValueOf(await shipments.Ship(tornado, draft.Shipment.Id, checkedContents, default));
        Assert.Equal(ShipmentStatus.InTransit, shipped.Shipment.Status);
        var received = ValueOf(await shipments.Receive(tornado, draft.Shipment.Id, draft.Cases.Single().Id,
            new ReceiveCaseDto(shipped.Cases.Single().Items.Select(i => i.ItemId).ToList()), default));
        Assert.Equal(ShipmentStatus.Received, received.Shipment.Status);
        Assert.Equal(lfc, (await db.InventoryItems.SingleAsync(i => i.Id == phoneCase)).LocationId);
    }

    private static int CatalogCount() => Dims.Domain.Entities.CatalogDefaults.ItemTypes.Count;

    // Scenario 223 in docs/test-scenarios.md.
    [Fact]
    public async Task A_Lodging_hotel_is_on_a_DR_once_while_typed_in_ones_are_not_limited()
    {
        await using var db = await sql.CreateDatabaseAsync();
        var dr = Seed.DisasterResponse(db).Id;
        Dims.Domain.Entities.Hotel Hotel(int? lodging) => new() { DisasterResponseId = dr, Name = "Lakeside Lodge", LodgingHotelId = lodging };
        db.Hotels.AddRange(Hotel(null), Hotel(null), Hotel(51));
        await db.SaveChangesAsync();

        db.Hotels.Add(Hotel(51));
        await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
    }

    // Scenario 254 in docs/test-scenarios.md.
    [Fact]
    public async Task Existing_vendors_and_outside_places_become_one_list_and_nothing_loses_its_vendor()
    {
        await using var db = await sql.CreateDatabaseAsync();
        await CatalogSeeder.EnsureDefaultsAsync(db);
        var a = Seed.DisasterResponse(db, "100-26").Id;
        var b = Seed.DisasterResponse(db, "200-26").Id;
        var type = await db.ItemTypes.Where(t => !t.IsCase).Select(t => t.Id).FirstAsync();
        // What the change does not touch is written while the tables match the model; then the database goes back to how it was before.
        foreach (var (drId, number) in new[] { (a, "OWN"), (b, "BORROWED"), (b, "NATIONAL"), (a, "SENT") })
            db.InventoryItems.Add(new Dims.Domain.Entities.InventoryItem { DisasterResponseId = drId, ItemTypeId = type, ItemNumber = number, Description = number });
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();
        var migrator = Microsoft.EntityFrameworkCore.Infrastructure.AccessorExtensions.GetService<Microsoft.EntityFrameworkCore.Migrations.IMigrator>(db.Database);
        await migrator.MigrateAsync("ItemNoteResolution");
        // The model is newer than the tables here, so the old rows are written in SQL, from the fixed values below.
#pragma warning disable EF1002
        const string Audit = "SYSUTCDATETIME(), 'old', SYSUTCDATETIME(), 'old'";
        async Task<int> AddAsync(string table, string columns, string values) =>
            (await db.Database.SqlQueryRaw<int>($"INSERT INTO {table} ({columns}, CreatedAtUtc, CreatedBy, ModifiedAtUtc, ModifiedBy) OUTPUT INSERTED.Id AS Value VALUES ({values}, {Audit})").ToListAsync()).Single();
        Task<int> VendorAsync(string dr, string code, string name) => AddAsync("Vendors", "DisasterResponseId, Code, CompanyName, AddressLine1, City, State, ZipCode, IsActive", $"{dr}, '{code}', '{name}', '', '', '', '', 1");
        Task<int> PlaceAsync(string code, string name, int site = 1) => AddAsync("Locations", "Code, Name, AddressLine1, AddressLine2, City, State, ZipCode, IsSite, IsLogisticsCenter, ContactEmail, ContactName, Phone, Notes",
            $"'{code}', '{name}', '', '', 'Redmond', 'WA', '', {site}, 0, 'x@example.org', 'Pat', '555', ''");
        var national = await VendorAsync("NULL", "NHQ", "National");
        var joined = await VendorAsync("NULL", "CHAP", "Chapter");
        var shared = await VendorAsync($"{a}", "SHR", "Shared Rentals");
        await VendorAsync($"{b}", "ODD", "Clashes with a place");
        await AddAsync("DrVendors", "DisasterResponseId, VendorId", $"{b}, {shared}");
        var onlyA = await PlaceAsync("ONE", "Only A sends here");
        var both = await PlaceAsync("ODD", "Both send here");
        var chapter = await PlaceAsync("CHAP", "Chapter");
        var shelf = await PlaceAsync("SHELF", "A national shelf", site: 0);
        foreach (var (dr, place) in new[] { (a, onlyA), (a, both), (b, both) }) await AddAsync("DrOutsidePlaces", "DisasterResponseId, LocationId", $"{dr}, {place}");
        Task ItemAsync(string number, string vendor, string status, string location) =>
            db.Database.ExecuteSqlRawAsync($"UPDATE InventoryItems SET VendorId = {vendor}, Status = '{status}', LocationId = {location} WHERE ItemNumber = '{number}'");
        await ItemAsync("OWN", $"{shared}", "InStock", "NULL");
        await ItemAsync("BORROWED", $"{shared}", "InStock", "NULL");
        await ItemAsync("NATIONAL", $"{national}", "InStock", "NULL");
        await ItemAsync("SENT", "NULL", "ReturnedToVendor", $"{both}");
#pragma warning restore EF1002

        await migrator.MigrateAsync();

        var vendors = await db.Vendors.AsNoTracking().ToListAsync();
        async Task<Dims.Domain.Entities.Vendor?> VendorOfAsync(string number) => (await db.InventoryItems.AsNoTracking().Include(i => i.Vendor).SingleAsync(i => i.ItemNumber == number)).Vendor;
        Assert.Equal(shared, (await VendorOfAsync("OWN"))!.Id);
        Assert.Equal(national, (await VendorOfAsync("NATIONAL"))!.Id);
        // The DR that was sharing it has its own now, under the same code and name.
        var copy = (await VendorOfAsync("BORROWED"))!;
        Assert.NotEqual(shared, copy.Id);
        Assert.Equal((b, "SHR", "Shared Rentals"), (copy.DisasterResponseId, copy.Code, copy.CompanyName));

        var one = vendors.Single(v => v.LocationId == onlyA);
        Assert.Equal(((int?)a, "ONE", true, true, "Pat", "x@example.org", "Redmond"), (one.DisasterResponseId, one.Code, one.CanShipTo, one.IsActive, one.ContactName, one.ContactEmail, one.City));
        var internalPlace = vendors.Single(v => v.LocationId == both);
        Assert.Null(internalPlace.DisasterResponseId);
        Assert.Equal($"ODD-{both}", internalPlace.Code);
        Assert.Equal(both, (await db.InventoryItems.AsNoTracking().SingleAsync(i => i.ItemNumber == "SENT")).LocationId);
        // Listed twice before, once now.
        var merged = Assert.Single(vendors, v => v.CompanyName == "Chapter");
        Assert.Equal((joined, (int?)chapter, true), (merged.Id, merged.LocationId, merged.CanShipTo));
        Assert.DoesNotContain(vendors, v => v.LocationId == shelf);

        // And it can be undone.
        await migrator.MigrateAsync("ItemNoteResolution");
    }

    // Scenario 298
    [Fact]
    public async Task Categories_from_before_they_had_an_order_start_in_order_of_name()
    {
        await using var db = sql.NewDatabase();
        var migrator = db.GetService<IMigrator>();
        var all = db.Database.GetMigrations().ToList();
        await migrator.MigrateAsync(all[all.FindIndex(m => m.EndsWith("_CategoryOrder")) - 1]);
        foreach (var name in new[] { "Tablets", "Antennas", "Laptops" })
            await db.Database.ExecuteSqlAsync($"INSERT INTO ItemGroups (Name, Description, IsActive, ShowOnDashboard, ShowOnSitrep, CreatedAtUtc, CreatedBy, ModifiedAtUtc, ModifiedBy) VALUES ({name}, '', 1, 0, 0, SYSUTCDATETIME(), 'old', SYSUTCDATETIME(), 'old')");

        await db.Database.MigrateAsync();

        var groups = new ItemGroupsController(db);
        var before = (await groups.GetAll(default)).Value!;
        Assert.Equal([("Antennas", 10), ("Laptops", 20), ("Tablets", 30)], before.Select(g => (g.Name, g.SortOrder)));
        Assert.Equal(204, StatusOf(await groups.SetOrder(new ItemGroupOrderDto([before[2].Id, before[0].Id, before[1].Id]), default)));
        Assert.Equal(["Tablets", "Antennas", "Laptops"], (await groups.GetAll(default)).Value!.Select(g => g.Name));
    }
}
