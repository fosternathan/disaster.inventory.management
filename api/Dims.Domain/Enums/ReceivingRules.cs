namespace Dims.Domain.Enums;

/// <summary>
/// Who may receive a shipment, by role and by where it is going. The Logistics Fulfillment Center and the DR locations are
/// kept apart: a DR user cannot receive at the Logistics Fulfillment Center, and a Logistics Fulfillment user cannot receive at a
/// DR location. Admin and Full Access can receive at either; a Viewer cannot receive at all. A DR user is also limited to the DRs
/// they are assigned to, which the controller checks separately.
/// </summary>
public static class ReceivingRules
{
    public static bool CanReceive(AppRole role, bool destinationIsLogisticsCenter) => role switch
    {
        AppRole.Admin or AppRole.FullAccess => true,
        AppRole.DrUser => !destinationIsLogisticsCenter,
        AppRole.Logistics => destinationIsLogisticsCenter,
        _ => false,
    };

    /// <summary>The message for a refused receipt.</summary>
    public static string RefusalFor(AppRole role, bool destinationIsLogisticsCenter) => role switch
    {
        AppRole.DrUser when destinationIsLogisticsCenter => "Only Logistics Fulfillment staff can receive shipments going to the Logistics Fulfillment Center.",
        AppRole.Logistics => "Logistics Fulfillment staff receive only at the Logistics Fulfillment Center. This shipment is going to a Disaster Response location.",
        _ => "Your role cannot receive shipments.",
    };
}

/// <summary>Who may send equipment out of the Logistics Fulfillment Center's stock: the center's own staff, Full Access and Admin.</summary>
public static class ShippingRules
{
    public static bool CanSendFromLogisticsCenter(AppRole role) => role is AppRole.Admin or AppRole.FullAccess or AppRole.Logistics;
}
