using Dims.Domain.Common;

namespace Dims.Domain.Entities;

/// <summary>An email waiting to be sent. Written in the same save as what it is about, then sent in the background.</summary>
public class OutboundEmail
{
    public int Id { get; set; }
    public string To { get; set; } = string.Empty;
    public string Subject { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? SentAtUtc { get; set; }
    public int Attempts { get; set; }
}

/// <summary>A missing item was recorded as being at one of a DR's locations: someone there has to say whether it really is.</summary>
public class ItemConfirmation : AuditableEntity
{
    public int DisasterResponseId { get; set; }
    public DisasterResponse? DisasterResponse { get; set; }
    public int ItemId { get; set; }
    public InventoryItem? Item { get; set; }
    public int LocationId { get; set; }
    public Location? Location { get; set; }
    public DateTime? ResolvedAtUtc { get; set; }
    public string ResolvedBy { get; set; } = string.Empty;
    public bool? Present { get; set; }
}
