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

/// <summary>Something a person wrote about an item. A maintenance note stays open until someone marks it fixed.</summary>
public class ItemNote : AuditableEntity
{
    public int ItemId { get; set; }
    public InventoryItem? Item { get; set; }
    /// <summary>The DR the item was on when this was written.</summary>
    public int DisasterResponseId { get; set; }
    public string Text { get; set; } = string.Empty;
    public bool IsMaintenance { get; set; }
    public DateTime? ResolvedAtUtc { get; set; }
    public string ResolvedBy { get; set; } = string.Empty;
    /// <summary>What was done to fix it; empty when nobody said.</summary>
    public string Resolution { get; set; } = string.Empty;
}

/// <summary>Something that happened on a Disaster Response that its people should know about, shown in the app.</summary>
public class Notification
{
    public int Id { get; set; }
    public int DisasterResponseId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;
    /// <summary>The screen it is about, such as /inventory.</summary>
    public string Link { get; set; } = string.Empty;
    public DateTime CreatedAtUtc { get; set; }
    public string CreatedBy { get; set; } = string.Empty;
}

/// <summary>How far down the list of notifications a person has read.</summary>
public class NotificationRead
{
    public int Id { get; set; }
    public string UserName { get; set; } = string.Empty;
    public int LastReadId { get; set; }
}
