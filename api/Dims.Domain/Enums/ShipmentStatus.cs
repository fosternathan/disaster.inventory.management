namespace Dims.Domain.Enums;

/// <summary>Where a shipment is in its life. Worked out from its cases, never stored.</summary>
public enum ShipmentStatus
{
    /// <summary>Being packed; nothing has left yet.</summary>
    Draft,
    /// <summary>On the truck: shipped and no case received yet.</summary>
    InTransit,
    /// <summary>Some cases are received and some are still on the way.</summary>
    PartlyReceived,
    /// <summary>Every case is received.</summary>
    Received,
}
