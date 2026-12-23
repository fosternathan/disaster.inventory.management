namespace Dims.Domain.Enums;

public enum DisasterResponseStatus
{
    Open,
    Closed,
}

public enum AppRole
{
    Viewer,
    FullAccess,
    Admin,
    /// <summary>Scoped, limited user: reaches only the Disaster Responses they are assigned to and the screens their role allows (the exact permissions are set in phase 2).</summary>
    DrUser,
    /// <summary>Logistics Fulfillment Center staff: see every Disaster Response, work the equipment screens, and receive shipments going to the Logistics Fulfillment Center (and only there).</summary>
    Logistics,
}

/// <summary>How a user is allowed to sign in. Chosen per user on the Users page.</summary>
public enum SignInMethod
{
    /// <summary>Only with a code emailed to their address.</summary>
    Email,
    /// <summary>Only with Microsoft (Entra ID). Not available where Entra ID is not set up.</summary>
    Entra,
    /// <summary>Either way.</summary>
    Either,
}
