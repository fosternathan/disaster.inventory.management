using Dims.Domain.Common;
using Dims.Domain.Enums;

namespace Dims.Domain.Entities;

/// <summary>
/// A disaster response (DR). Each legacy Access database held exactly one; here every DR is a row and all equipment data is scoped to it.
/// Legacy: the `DR Information` table (DR Number, DR Name, start and close dates, mailing and location address, incoming fax).
/// </summary>
public class DisasterResponse : AuditableEntity
{
    /// <summary>Optimistic-concurrency token: a save fails when the row changed since the editor read it (see ConcurrencyTokens).</summary>
    public byte[] RowVersion { get; set; } = [];

    /// <summary>DR number as the organization writes it, for example "466-22" (number and two-digit fiscal year).</summary>
    public string DrNumber { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public DisasterResponseStatus Status { get; set; } = DisasterResponseStatus.Open;
    public DateOnly? StartDate { get; set; }
    public DateOnly? CloseDate { get; set; }

    public string MailingAddress { get; set; } = string.Empty;
    public string MailingCity { get; set; } = string.Empty;
    public string MailingState { get; set; } = string.Empty;
    public string MailingZip { get; set; } = string.Empty;
    public string LocationAddress { get; set; } = string.Empty;
    public string LocationAddress2 { get; set; } = string.Empty;
    public string LocationCity { get; set; } = string.Empty;
    public string LocationState { get; set; } = string.Empty;
    public string LocationZip { get; set; } = string.Empty;
    public string IncomingFax { get; set; } = string.Empty;
    /// <summary>This DR will not be restocked, so it raises no restock warnings.</summary>
    public bool NoRestock { get; set; }
    /// <summary>Restock warnings stop this many days before the close date.</summary>
    public int RestockStopDays { get; set; }
    /// <summary>Who situation reports are sent to: addresses separated by commas.</summary>
    public string SitRepEmails { get; set; } = string.Empty;
    /// <summary>Notes kept with the equipment and staff report.</summary>
    public string ReportNotes { get; set; } = string.Empty;
    /// <summary>The Disaster Response's own email address.</summary>
    public string Email { get; set; } = string.Empty;

    /// <summary>Users (by sign-in email) who can see and work on this DR's equipment. A user can be assigned to several DRs.</summary>
    public List<DisasterResponseUser> Users { get; set; } = [];
}

/// <summary>Assigns a user to a Disaster Response; scoped users reach only the DRs they are assigned to.</summary>
public class DisasterResponseUser
{
    public int Id { get; set; }
    public int DisasterResponseId { get; set; }
    public DisasterResponse? DisasterResponse { get; set; }

    /// <summary>Sign-in email, stored lower-case.</summary>
    public string UserEmail { get; set; } = string.Empty;

    /// <summary>The DR Lead can add and remove the DR's users and set their permissions, and has every permission.</summary>
    public bool IsLead { get; set; }

    // What this person may do on this DR (see DrPermission). Everyone assigned before these existed keeps all of them.
    public bool CanInventory { get; set; } = true;
    public bool CanShip { get; set; } = true;
    public bool CanReceive { get; set; } = true;
    public bool CanIssue { get; set; } = true;
}
