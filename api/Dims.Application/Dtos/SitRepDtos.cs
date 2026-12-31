namespace Dims.Application.Dtos;

public record SitRepSentDto(List<string> To);

/// <summary>A situation report. Summary is what happened since the last one; it was the whole report before the other parts were added.</summary>
public record SitRepDto(
    int Id = 0, DateOnly ReportDate = default, string? Summary = null, string CreatedBy = "",
    string? Planned = null, string? Problems = null, string? StaffNotes = null, string? StaffingNeeds = null, string? InventoryNeeds = null,
    // On a change only: take the staff and equipment figures again. Otherwise a report keeps those it was filed with.
    bool RefreshFigures = false);

/// <summary>One part of a report as it is read on the screen, on paper and in the email. A line starting with "- " is one of a list.</summary>
public record SitRepSectionDto(string Title, List<string> Lines);

/// <summary>A report ready to read.</summary>
public record SitRepDetailDto(SitRepDto Report, List<SitRepSectionDto> Sections);

public record SitRepPerson(string Name, string Position, string Group, DateOnly On);

/// <summary>People is each person's name and position; null in a report filed before the names were kept.</summary>
public record SitRepGroup(string Name, int Count, List<string>? People = null);

/// <summary>A case on its way. Contents is what is in it by kind, such as "2 Laptop: Dell E5480". Place is where it comes from, or goes to when it left the DR.</summary>
public record SitRepCase(string Number, int Items, string Contents, string Place, DateOnly? SentOn, string Tracking);

public record SitRepEquipment(string Name, int InStock, int Issued);

/// <summary>
/// The staff and equipment of a Disaster Response as they were when its report was filed. Saved with the report as JSON, so an old
/// report still reads the same after people leave and equipment moves. Renaming anything here needs the saved ones changed too.
/// </summary>
public record SitRepFigures(
    DateOnly AsOf, DateOnly Since, int OnDr, List<SitRepGroup> Groups,
    List<SitRepPerson> Arrived, List<SitRepPerson> Left, List<SitRepPerson> Arriving, List<SitRepPerson> Leaving,
    DateOnly EquipmentOn, List<SitRepEquipment> Equipment,
    // Null in a report filed before they were kept.
    List<SitRepCase>? Coming = null, List<SitRepCase>? Going = null);
