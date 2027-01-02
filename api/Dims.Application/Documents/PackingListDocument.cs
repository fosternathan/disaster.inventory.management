namespace Dims.Application.Documents;

public record PackingListItem(string ItemNumber, string Description, string SerialNumber, string MaintenanceNote);

public record PackingListCase(string CaseNumber, string Description, string TrackingNumber, List<PackingListItem> Items, string Size = "", string SealNumber = "");

public record PackingList(string DrNumber, string DrName, string From, string To, DateTime? ShippedAtUtc, bool WithMaintenance, List<PackingListCase> Cases, string AppName = Branding.Customization.DefaultName);

/// <summary>What is in each case of a shipment. With maintenance it also says what is wrong with anything being sent.</summary>
public static class PackingListDocument
{
    private const double Left = 48, Right = PdfDocument.Width - 48, Bottom = PdfDocument.Height - 60;

    public static byte[] Create(PackingList list)
    {
        var pdf = new PdfDocument();
        double y = 0;
        var title = list.WithMaintenance ? "PACKING LIST AND MAINTENANCE REPORT" : "INVENTORY LIST";

        void NewPage()
        {
            pdf.AddPage();
            pdf.Text(Left, 52, list.AppName, 11, bold: true);
            pdf.Text(Left, 72, title, 15, bold: true);
            pdf.Text(Left, 90, $"DR NUMBER: {list.DrNumber}  {list.DrName}", 10);
            pdf.Text(Left, 104, $"From {list.From} to {list.To}{(list.ShippedAtUtc is { } day ? $", shipped {day:MM/dd/yyyy}" : "")}", 10);
            pdf.Line(Left, 112, Right);
            y = 130;
        }

        void Lines(string text, double x, double width, double size = 9, bool bold = false)
        {
            foreach (var line in PdfDocument.Wrap(text, width, size))
            {
                if (y + 12 > Bottom) NewPage();
                pdf.Text(x, y, line, size, bold: bold);
                y += 12;
            }
        }

        NewPage();
        foreach (var c in list.Cases)
        {
            if (y + 48 > Bottom) NewPage();
            Lines($"CASE {c.CaseNumber}: {c.Description} ({c.Items.Count} item(s))", Left, Right - Left, 11, bold: true);
            if (c.TrackingNumber.Length > 0) Lines($"Tracking number: {c.TrackingNumber}", Left, Right - Left);
            if (c.Size.Length > 0) Lines($"Dimensions: {c.Size}", Left, Right - Left);
            if (c.SealNumber.Length > 0) Lines($"Seal number: {c.SealNumber}", Left, Right - Left);
            foreach (var item in c.Items)
            {
                var serial = item.SerialNumber.Length > 0 ? $", serial {item.SerialNumber}" : "";
                Lines($"[ ]  {item.ItemNumber}: {item.Description}{serial}", Left + 8, Right - Left - 8);
                if (list.WithMaintenance && item.MaintenanceNote.Length > 0) Lines($"Maintenance: {item.MaintenanceNote}", Left + 28, Right - Left - 28, bold: true);
            }
            y += 10;
        }
        if (list.WithMaintenance && list.Cases.All(c => c.Items.All(i => i.MaintenanceNote.Length == 0)))
            Lines("No maintenance issues were reported.", Left, Right - Left);

        for (var page = 0; page < pdf.PageCount; page++)
            pdf.Text(Right - 50, PdfDocument.Height - 32, $"Page {page + 1} of {pdf.PageCount}", 8, page: page);
        return pdf.ToBytes();
    }
}
