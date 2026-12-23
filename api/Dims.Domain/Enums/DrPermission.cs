namespace Dims.Domain.Enums;

/// <summary>
/// What a DR user may do on one Disaster Response, set per person by an Admin or the DR Lead. A DR Lead has all of them.
/// Other roles are not limited by these: their role decides.
/// </summary>
public enum DrPermission
{
    /// <summary>Add, edit, move, retire and bring back the DR's inventory.</summary>
    Inventory,
    /// <summary>Create, track, send and delete the DR's shipments.</summary>
    Shipping,
    /// <summary>Receive shipments going to the DR.</summary>
    Receiving,
    /// <summary>Issue equipment to people and take it back (arrives with the issue and return phase).</summary>
    Issuing,
}
