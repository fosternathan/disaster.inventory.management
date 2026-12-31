using System.Globalization;
using System.Text;
using Dims.Application.Dtos;

namespace Dims.Application.Documents;

/// <summary>A situation report in words: the same parts, in the same order, for the screen, the PDF and the email.</summary>
public static class SitRepDocument
{
    /// <summary>How far ahead arrivals and departures are listed.</summary>
    public const int DaysAhead = 7;

    private const double Left = 48, Right = PdfDocument.Width - 48, Bottom = PdfDocument.Height - 60;

    /// <summary>The report's parts, without the ones left empty. Figures are null for a report filed before they were kept.</summary>
    public static List<SitRepSectionDto> Sections(SitRepDto report, SitRepFigures? figures)
    {
        var staff = figures is null ? ["Staff numbers were not kept when this report was filed."] : StaffLines(figures);
        var notes = Lines(report.StaffNotes);
        if (notes.Count > 0) staff = [.. staff, "", .. notes];
        List<SitRepSectionDto> sections =
        [
            new("What happened since the last report", Lines(report.Summary)),
            new("What is being planned", Lines(report.Planned)),
            new("Problems and concerns", Lines(report.Problems)),
            new("Staff", staff),
            new("Staffing needs", Lines(report.StaffingNeeds)),
            .. figures is null ? [] : new[] { EquipmentSection(figures) },
            new("Anticipated inventory needs", Lines(report.InventoryNeeds)),
        ];
        return sections.Where(s => s.Lines.Count > 0).ToList();
    }

    /// <summary>The parts the app fills in itself, to show while a report is being written.</summary>
    public static List<SitRepSectionDto> FigureSections(SitRepFigures figures) =>
        new[] { new SitRepSectionDto("Staff", StaffLines(figures)), EquipmentSection(figures) }.Where(s => s.Lines.Count > 0).ToList();

    public static string Text(string heading, SitRepDto report, IEnumerable<SitRepSectionDto> sections)
    {
        var text = new StringBuilder(heading).Append('\n');
        if (report.CreatedBy.Length > 0) text.Append("Written by ").Append(report.CreatedBy).Append('\n');
        foreach (var section in sections)
            text.Append('\n').Append(section.Title.ToUpperInvariant()).Append('\n').AppendJoin('\n', section.Lines).Append('\n');
        return text.ToString();
    }

    public static byte[] Pdf(string appName, string drNumber, string drName, SitRepDto report, IEnumerable<SitRepSectionDto> sections)
    {
        var pdf = new PdfDocument();
        double y = 0;

        void NewPage()
        {
            pdf.AddPage();
            pdf.Text(Left, 52, Plain(appName), 11, bold: true);
            pdf.Text(Left, 72, $"SITUATION REPORT, {Day(report.ReportDate)}", 15, bold: true);
            y = 90;
            foreach (var line in PdfDocument.Wrap(Plain($"DR {drNumber}  {drName}"), Right - Left, 10)) { pdf.Text(Left, y, line, 10); y += 13; }
            if (report.CreatedBy.Length > 0) { pdf.Text(Left, y, $"Written by {report.CreatedBy}", 9); y += 12; }
            pdf.Line(Left, y - 4, Right);
            y += 16;
        }

        NewPage();
        foreach (var section in sections)
        {
            // A heading is never left alone at the foot of a page.
            if (y + 32 > Bottom) NewPage();
            pdf.Text(Left, y, section.Title, 12, bold: true);
            y += 16;
            foreach (var raw in section.Lines)
            {
                var text = Plain(raw);
                if (string.IsNullOrWhiteSpace(text)) { y += 6; continue; }
                var item = text.StartsWith("- ", StringComparison.Ordinal);
                var indent = item ? 18 : 0;
                var first = true;
                foreach (var line in PdfDocument.Wrap(item ? text[2..] : text, Right - Left - indent, 10))
                {
                    if (y + 13 > Bottom) NewPage();
                    if (item && first) pdf.Text(Left + 8, y, "-", 10);
                    pdf.Text(Left + indent, y, line, 10);
                    y += 13;
                    first = false;
                }
            }
            y += 12;
        }

        for (var page = 0; page < pdf.PageCount; page++)
            pdf.Text(Right - 50, PdfDocument.Height - 32, $"Page {page + 1} of {pdf.PageCount}", 8, page: page);
        return pdf.ToBytes();
    }

    private static List<string> StaffLines(SitRepFigures f)
    {
        var lines = new List<string> { $"On the DR on {Day(f.AsOf)}: {f.OnDr}" };
        lines.AddRange(f.Groups.Select(g => $"- {g.Name}: {g.Count}"));
        void People(string title, List<SitRepPerson> people)
        {
            lines.Add(people.Count == 0 ? $"{title}: none" : $"{title}: {people.Count}");
            lines.AddRange(people.Select(p => "- " + string.Join(", ", new[] { p.Name, p.Position, p.Group, Day(p.On) }.Where(v => v.Length > 0))));
        }
        People($"Arrived since {Day(f.Since)}", f.Arrived);
        People($"Left since {Day(f.Since)}", f.Left);
        People($"Arriving in the next {DaysAhead} days", f.Arriving);
        People($"Leaving in the next {DaysAhead} days", f.Leaving);
        return lines;
    }

    private static SitRepSectionDto EquipmentSection(SitRepFigures f) => new($"Equipment on {Day(f.EquipmentOn)}",
        f.Equipment.Select(e => $"- {e.Name}: {e.InStock} in stock, {e.Issued} issued").ToList());

    private static List<string> Lines(string? text) =>
        string.IsNullOrWhiteSpace(text) ? [] : text.Trim().ReplaceLineEndings("\n").Split('\n').Select(l => l.TrimEnd()).ToList();

    /// <summary>Bullets and ellipses, common in text pasted from Word, are not in the PDF's fonts.</summary>
    private static string Plain(string text) => text.Replace('•', '-').Replace("…", "...").Replace('\t', ' ');

    private static string Day(DateOnly day) => day.ToString("MM/dd/yyyy", CultureInfo.InvariantCulture);
}
