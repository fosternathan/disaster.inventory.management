namespace Dims.Infrastructure.Persistence;

/// <summary>
/// The names the sample data uses, so tests, docs (docs/test-scenarios.md) and the e2e specs all point at the same records.
/// Every scenario here is built by <see cref="ScenarioSeeder"/> and covered by a test in ScenarioSeedTests.
/// </summary>
public static class SeedScenarios
{
    public const string CenterContactEmail = "lfc@example.org";
    public const string TurnedUpItem = "FOUND-0001";

    // Disaster Responses
    public const string TornadoDr = "466-22";   // open, the scoped sample user is assigned: the full equipment lifecycle
    public const string WildfireDr = "512-27";  // open, nobody assigned: proves scoping and per-DR item numbers
    public const string FloodDr = "301-26";     // closed: everything finished and returned

    // Locations (tornado DR)
    public const string LfcCode = "LFC";
    public const string HqCode = "DROHQ";
    public const string ShelterCode = "SHELTER";
    public const string ClosetCode = "CLOSET";
    public const string KitchenCode = "KITCHEN";
    public const string ClosedSiteCode = "OLDSITE";

    // 1. Loose items in stock; an item with no serial number; a retired item
    public const string LaptopWithSerial = "E547-0001";
    public const string LaptopAssetOnly = "E547-0002";
    public const string LaptopMissingAfterCount = "E547-0003";
    public const string RetiredLaptop = "E547-0009";

    // 2. A case with items packed in it, some issued
    public const string PhoneCase = "VZN-0001";
    public const string PhoneIssuedFirst = "VZN-0101";
    public const string PhoneInStock = "VZN-0110";

    // 3. Issue then return
    public const string LaptopIssuedAndReturned = "E547-0004";

    // 4. Shipment received complete, tracked per case
    public const string ReceivedCaseLaptops = "E547-C01";
    public const string ReceivedCaseHotspots = "AIHS-C01";
    public const string ReceivedLaptopTracking = "794600000011";
    public const string ReceivedHotspotTracking = "794600000012";

    // 5. Shipment partly received: one case on the shelf, one still on the truck
    public const string PartialReceivedCase = "GALT-C01";
    public const string PartialOnTruckCase = "CPK-C01";
    public const string PartialOnTruckTracking = "794600000022";

    // 6. Shipment received with a discrepancy: a hotspot missing from a case
    public const string DiscrepancyCase = "VZH5-C01";
    public const string DiscrepancyMissingItem = "VHS-0005";

    // 7. Return shipment DR to LFC, in transit
    public const string ReturnCase = "E548-C01";
    public const string ReturnTracking = "1Z999AA10123456784";

    // Outside places: one the tornado DR may ship to, holding an item sent there, and one no DR lists yet.
    public const string OutsideVendorPlace = "MSFT";
    // External vendors: each is seen on its own DR only.
    public const string TornadoVendor = "SHR";
    public const string WildfireVendor = "SGR";
    public const string SharedPlace = "SHRYARD";
    public const string OutsideChapterPlace = "SPFD-CH";
    public const string SentOutsideItem = "OUT-0001";

    // 8. Vendor returns by each method
    public const string PrinterReturnedFedExShipManager = "OKI-0001";
    public const string PrinterReturnedManually = "OKI-0002";
    public const string PrinterTransferredToWildfire = "OKI-0003";
    public const string VendorReturnTracking = "794600000033";

    // 8, continued: on the shelf and ready to go back (a case with its laptops, and a printer from a vendor with no address)
    public const string ReadyToReturnCase = "RTV-C01";
    public const string PrinterFromVendorWithNoAddress = "OKI-0004";

    // 12. Sealed cases and a maintenance issue
    public const string MaintenanceIssue = "Screen is cracked";

    // 12, continued: problems the laptop with a full history (LaptopIssuedAndReturned) has had, one typed while packing and one noted
    public const string PastMaintenanceTyped = "Hinge is loose";
    public const string PastMaintenanceNoted = "Battery does not hold a charge";
    public const string PastMaintenanceDone = "Replaced the battery";

    /// <summary>What is wrong with a case itself: the hot spot case at the tornado headquarters.</summary>
    public const string CaseMaintenanceIssue = "A latch is broken.";

    // 13. A cardboard box of mixed items
    public const string MixedBox = "BOX-0001";
    /// <summary>Its own size inside, bigger than the 18 x 14 x 12 of its item type.</summary>
    public static readonly (decimal Length, decimal Width, decimal Height) MixedBoxSize = (24, 18, 16);

    // 14. A case inside that box, and sample sizes in inches
    public const string CaseInTheBox = "VZN-C90";
    public const string PhoneInTheInnerCase = "VZN-C91";
    public static readonly (string Type, decimal Length, decimal Width, decimal Height)[] SampleSizes =
    [
        ("CASE-BOX", 18, 14, 12),
        ("CELL-VS", 6, 3, 1), ("BAR", 7, 4, 3), ("CAM-WEB", 4, 3, 3), ("LT-E5480", 14, 10, 1),
    ];

    // 15. Default accessories of two item types, which their items have too, and a laptop with a list of its own
    public static readonly (string Type, string Accessories)[] SampleAccessories =
    [
        ("LT-E5470", "Power Supply, Mouse, Cable Lock"), ("CELL-VS", "A/C Charger, Car Charger"),
    ];
    public const string LaptopWithItsOwnAccessories = LaptopAssetOnly;
    public const string ItsOwnAccessories = "Power Supply, Keyboard";

    // 9. Counts
    public const string CompletedCountName = "Weekly count: Area Chapter HQ";
    public const string OpenCountName = "Shelter spot check";
    public const string UnknownScannedNumber = "UNKNOWN-9999";

    // 11. Cases on the shelf at the LFC, ready to send; they last belonged to the closed flood DR
    public const string WarehouseLaptopCase = "LFC-C01";
    public const string WarehouseHotspotCase = "LFC-C02";

    // A radio that came back from the tornado DR and is on the shelf at the LFC, so that DR has run out of radios
    public const string ReturnedToWarehouseRadio = "RAD-0001";

    // Categories an admin added to the catalog's own: one with an item type moved into it, and one still empty
    public const string AddedCategory = "Projectors";
    public const string AddedCategoryType = "PROJ";
    public const string EmptyCategory = "Drones";

    // 10. Staff
    public const string DepartedStaffEmail = "jordan.ellis@example.org";
}
