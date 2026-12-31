using Dims.Application.Abstractions;

namespace Dims.Api.Controllers;

/// <summary>Where a Disaster Response can send equipment outside itself: the places of its own external vendors and of the internal ones.</summary>
internal static class VendorPlaces
{
    public static IQueryable<int> PlacesOfVendorsFor(this IApplicationDbContext db, int drId) =>
        db.Vendors.Where(v => v.CanShipTo && v.IsActive && v.LocationId != null && (v.DisasterResponseId == null || v.DisasterResponseId == drId)).Select(v => v.LocationId!.Value);
}
