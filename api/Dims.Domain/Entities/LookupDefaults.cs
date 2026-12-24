namespace Dims.Domain.Entities;

/// <summary>The built-in lookup values. LookupSeeder creates any that are missing.</summary>
public static class LookupDefaults
{
    /// <summary>
    /// Values whose codes the application logic refers to (web or API). An admin can rename or reorder
    /// them, but not hide them.
    /// </summary>
    private static readonly HashSet<(LookupCategory Category, string Code)> RequiredByApp =
    [
        (LookupCategory.ReturnMethod, "FedExShipManager"),
        (LookupCategory.ReturnMethod, "FedExOnline"),
        (LookupCategory.ReturnMethod, "Manual"),
        (LookupCategory.ReturnMethod, "Transferred"),
    ];

    public static bool IsRequiredByApp(LookupCategory category, string code) => RequiredByApp.Contains((category, code));

    public static readonly IReadOnlyList<(LookupCategory Category, string Code, string Name)> All =
    [
        // Legacy: `Carriers` table (SIM and network carriers for phones and data terminals).
        (LookupCategory.SimCarrier, "ATT", "AT&T"),
        (LookupCategory.SimCarrier, "Sprint", "Sprint"),
        (LookupCategory.SimCarrier, "Verizon", "Verizon"),
        (LookupCategory.SimCarrier, "Iridium", "Iridium"),
        (LookupCategory.SimCarrier, "NoSimCard", "No SIM card"),
        (LookupCategory.SimCarrier, "Bgan", "BGAN"),
        (LookupCategory.SimCarrier, "VerizonVoip", "Verizon VoIP"),

        // Carriers a shipment or return can go with. Tracking numbers are recorded per case.
        (LookupCategory.Accessory, "Power Supply", "Power Supply"),
        (LookupCategory.Accessory, "Mouse", "Mouse"),
        (LookupCategory.Accessory, "Mouse Pad", "Mouse Pad"),
        (LookupCategory.Accessory, "Cable Lock", "Cable Lock"),
        (LookupCategory.Accessory, "Keyboard", "Keyboard"),
        (LookupCategory.Accessory, "Case", "Case"),
        (LookupCategory.Accessory, "A/C Charger", "A/C Charger"),
        (LookupCategory.Accessory, "Car Charger", "Car Charger"),
        (LookupCategory.Accessory, "Charging Block", "Charging Block"),
        (LookupCategory.Accessory, "USB Cable", "USB Cable"),
        (LookupCategory.Accessory, "Charging Base", "Charging Base"),
        (LookupCategory.Accessory, "Antenna", "Antenna"),
        (LookupCategory.Accessory, "Battery", "Battery"),
        (LookupCategory.ShippingCarrier, "FedEx", "FedEx"),
        (LookupCategory.ShippingCarrier, "Ups", "UPS"),
        (LookupCategory.ShippingCarrier, "Usps", "USPS"),
        (LookupCategory.ShippingCarrier, "Other", "Other"),

        // Legacy: the return methods on `Return To Vendor` (mdlReturnToVendor constants).
        (LookupCategory.ReturnMethod, "FedExShipManager", "FedEx Ship Manager"),
        (LookupCategory.ReturnMethod, "FedExOnline", "FedEx Online"),
        (LookupCategory.ReturnMethod, "Manual", "Manually shipped"),
        (LookupCategory.ReturnMethod, "BoxTruck", "Via box truck"),
        (LookupCategory.ReturnMethod, "Delivered", "Delivered"),
        (LookupCategory.ReturnMethod, "VendorPickedUp", "Vendor picked up"),
        (LookupCategory.ReturnMethod, "BySite", "By site"),
        (LookupCategory.ReturnMethod, "Transferred", "Transferred to another DR"),
        (LookupCategory.ReturnMethod, "Other", "Other method"),

        // US states, the District of Columbia and the territories, alphabetical by name (the seeder derives sort order from this order).
        // Codes are the 2-letter USPS abbreviations.
        (LookupCategory.State, "AL", "Alabama"),
        (LookupCategory.State, "AK", "Alaska"),
        (LookupCategory.State, "AS", "American Samoa"),
        (LookupCategory.State, "AZ", "Arizona"),
        (LookupCategory.State, "AR", "Arkansas"),
        (LookupCategory.State, "CA", "California"),
        (LookupCategory.State, "CO", "Colorado"),
        (LookupCategory.State, "CT", "Connecticut"),
        (LookupCategory.State, "DE", "Delaware"),
        (LookupCategory.State, "DC", "District of Columbia"),
        (LookupCategory.State, "FL", "Florida"),
        (LookupCategory.State, "GA", "Georgia"),
        (LookupCategory.State, "GU", "Guam"),
        (LookupCategory.State, "HI", "Hawaii"),
        (LookupCategory.State, "ID", "Idaho"),
        (LookupCategory.State, "IL", "Illinois"),
        (LookupCategory.State, "IN", "Indiana"),
        (LookupCategory.State, "IA", "Iowa"),
        (LookupCategory.State, "KS", "Kansas"),
        (LookupCategory.State, "KY", "Kentucky"),
        (LookupCategory.State, "LA", "Louisiana"),
        (LookupCategory.State, "ME", "Maine"),
        (LookupCategory.State, "MD", "Maryland"),
        (LookupCategory.State, "MA", "Massachusetts"),
        (LookupCategory.State, "MI", "Michigan"),
        (LookupCategory.State, "MN", "Minnesota"),
        (LookupCategory.State, "MS", "Mississippi"),
        (LookupCategory.State, "MO", "Missouri"),
        (LookupCategory.State, "MT", "Montana"),
        (LookupCategory.State, "NE", "Nebraska"),
        (LookupCategory.State, "NV", "Nevada"),
        (LookupCategory.State, "NH", "New Hampshire"),
        (LookupCategory.State, "NJ", "New Jersey"),
        (LookupCategory.State, "NM", "New Mexico"),
        (LookupCategory.State, "NY", "New York"),
        (LookupCategory.State, "NC", "North Carolina"),
        (LookupCategory.State, "ND", "North Dakota"),
        (LookupCategory.State, "MP", "Northern Mariana Islands"),
        (LookupCategory.State, "OH", "Ohio"),
        (LookupCategory.State, "OK", "Oklahoma"),
        (LookupCategory.State, "OR", "Oregon"),
        (LookupCategory.State, "PA", "Pennsylvania"),
        (LookupCategory.State, "PR", "Puerto Rico"),
        (LookupCategory.State, "RI", "Rhode Island"),
        (LookupCategory.State, "SC", "South Carolina"),
        (LookupCategory.State, "SD", "South Dakota"),
        (LookupCategory.State, "TN", "Tennessee"),
        (LookupCategory.State, "TX", "Texas"),
        (LookupCategory.State, "VI", "U.S. Virgin Islands"),
        (LookupCategory.State, "UT", "Utah"),
        (LookupCategory.State, "VT", "Vermont"),
        (LookupCategory.State, "VA", "Virginia"),
        (LookupCategory.State, "WA", "Washington"),
        (LookupCategory.State, "WV", "West Virginia"),
        (LookupCategory.State, "WI", "Wisconsin"),
        (LookupCategory.State, "WY", "Wyoming"),
        .. CatalogDefaults.LookupExtras,
    ];
}
