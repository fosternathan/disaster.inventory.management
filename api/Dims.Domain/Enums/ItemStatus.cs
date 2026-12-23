namespace Dims.Domain.Enums;

/// <summary>
/// Where an item is in its life. Legacy DIMS derived this from `Inventory`: in stock, issued out, or returned to the vendor.
/// <see cref="InTransit"/> and <see cref="Missing"/> are new: the cloud prototype tracks shipments between locations, and a count can find an item gone.
/// </summary>
public enum ItemStatus
{
    /// <summary>On the shelf at its location, available to issue or ship.</summary>
    InStock,
    /// <summary>Handed to a staff member (an open issue record).</summary>
    Issued,
    /// <summary>Packed in a shipped case that has not been received yet.</summary>
    InTransit,
    /// <summary>Sent back to the vendor; the item is finished with this DR.</summary>
    ReturnedToVendor,
    /// <summary>A count could not find it and nobody has taken responsibility for it.</summary>
    Missing,
}

/// <summary>What a count found for one scanned or expected item.</summary>
public enum CountOutcome
{
    /// <summary>Expected at the location and found there.</summary>
    Found,
    /// <summary>Expected at the location but not found.</summary>
    NotFound,
    /// <summary>Scanned at the location but the system has it somewhere else (or not at all).</summary>
    Unexpected,
}
