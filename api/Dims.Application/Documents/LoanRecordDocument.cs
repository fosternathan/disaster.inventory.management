namespace Dims.Application.Documents;

public record LoanRecordItem(string ItemNumber, string Description, string SerialNumber, DateTime IssuedAt, DateTime? ReturnedAt, string Accessories = "");

public record LoanRecord(
    string DrNumber, string DrName, string RecipientName, string MemberNumber, string Email, string Phone,
    string GroupActivity, string Position, string Location, string IssuedBy, DateTime IssuedAt,
    string Comments, List<LoanRecordItem> Items);

/// <summary>
/// The issue document: the Access report `4611C$`, Form 4611C "Technology Equipment Loan Record". Dates are already in
/// the reader's time zone. The policy extract printed on the form's second page is not included.
/// </summary>
public static class LoanRecordDocument
{
    public const string Statement =
        "I understand that the above described property is LOANED and not to be transferred to anyone else or sold by me. " +
        "I agree to give the property good care and to return it including all accessories when requested by the organization. " +
        "I will use this equipment for the organization's business only and abide by its applicable Policies and Standards.";

    private const double Left = 48, Right = PdfDocument.Width - 48, Bottom = PdfDocument.Height - 60;

    public static byte[] Create(LoanRecord record)
    {
        var pdf = new PdfDocument();
        double y = 0;

        void NewPage()
        {
            pdf.AddPage();
            pdf.Text(Left, 52, "Disaster Inventory Management System", 11, bold: true);
            pdf.Text(Left, 72, "TECHNOLOGY EQUIPMENT LOAN RECORD", 15, bold: true);
            pdf.Text(Left, 90, $"DR NUMBER: {record.DrNumber}  {record.DrName}", 10);
            pdf.Line(Left, 98, Right);
            y = 116;
        }

        void Need(double height)
        {
            if (y + height > Bottom) NewPage();
        }

        void Field(string label, string value)
        {
            var lines = PdfDocument.Wrap(value, Right - Left - 130, 10);
            Need(Math.Max(1, lines.Count) * 13 + 3);
            pdf.Text(Left, y, label, 9, bold: true);
            foreach (var line in lines) { pdf.Text(Left + 130, y, line); y += 13; }
            if (lines.Count == 0) y += 13;
            y += 3;
        }

        void Columns()
        {
            pdf.Text(Left, y, "ASSET DESCRIPTION", 9, bold: true);
            pdf.Text(330, y, "SERIAL NUMBER", 9, bold: true);
            pdf.Text(450, y, "ISSUED", 9, bold: true);
            pdf.Text(510, y, "RETURNED", 9, bold: true);
            pdf.Line(Left, y + 4, Right);
            y += 17;
        }

        NewPage();
        Field("RECIPIENT NAME:", record.RecipientName);
        Field("MEMBER NUMBER:", record.MemberNumber);
        Field("EMAIL:", record.Email);
        Field("PHONE:", record.Phone);
        Field("GROUP/ACTIVITY:", record.GroupActivity);
        Field("POSITION:", record.Position);
        Field("LOCATION:", record.Location);

        y += 8;
        Need(40);
        Columns();
        foreach (var item in record.Items)
        {
            var description = PdfDocument.Wrap($"{item.Description}: {item.ItemNumber}", 270, 9);
            var serial = PdfDocument.Wrap(item.SerialNumber, 112, 9);
            var accessories = item.Accessories.Length > 0 ? PdfDocument.Wrap($"Accessories: {item.Accessories}", 270, 9) : [];
            var rows = Math.Max(1, Math.Max(description.Count + accessories.Count, serial.Count));
            if (y + rows * 12 > Bottom) { NewPage(); Columns(); }
            for (var i = 0; i < description.Count; i++) pdf.Text(Left, y + i * 12, description[i], 9);
            for (var i = 0; i < accessories.Count; i++) pdf.Text(Left + 10, y + (description.Count + i) * 12, accessories[i], 9);
            for (var i = 0; i < serial.Count; i++) pdf.Text(330, y + i * 12, serial[i], 9);
            pdf.Text(450, y, item.IssuedAt.ToString("MM/dd/yyyy", System.Globalization.CultureInfo.InvariantCulture), 9);
            pdf.Text(510, y, item.ReturnedAt?.ToString("MM/dd/yyyy", System.Globalization.CultureInfo.InvariantCulture) ?? "", 9);
            y += rows * 12 + 4;
        }
        pdf.Line(Left, y - 6, Right);

        y += 8;
        if (record.Comments.Length > 0) Field("COMMENTS:", record.Comments);

        var statement = PdfDocument.Wrap(Statement, Right - Left, 10);
        // The statement and the signatures stay on one page.
        Need(statement.Count * 13 + 100);
        y += 6;
        foreach (var line in statement) { pdf.Text(Left, y, line); y += 13; }
        y += 34;
        pdf.Line(Left, y, 380); pdf.Line(410, y, Right);
        pdf.Text(Left, y + 12, "Signature of Recipient", 9); pdf.Text(410, y + 12, "Date", 9);
        y += 44;
        pdf.Text(Left, y - 4, record.IssuedBy, 9);
        pdf.Line(Left, y, 280); pdf.Line(330, y, Right);
        pdf.Text(Left, y + 12, "Issuing Worker", 9); pdf.Text(330, y + 12, "Receiving Worker", 9);

        for (var page = 0; page < pdf.PageCount; page++)
        {
            pdf.Text(Left, PdfDocument.Height - 32, "Form 4611C (Rev.1/2016)", 8, page: page);
            pdf.Text(Right - 50, PdfDocument.Height - 32, $"Page {page + 1} of {pdf.PageCount}", 8, page: page);
        }
        return pdf.ToBytes();
    }
}
