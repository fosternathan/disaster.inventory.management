namespace Dims.Application.Documents;

/// <summary>With <paramref name="ForWriting"/> the rows are taller and ruled, to be ticked and written on by hand, and are not counted in the title. Values in <paramref name="BarcodeColumn"/> are printed under a barcode of themselves.</summary>
public record ReportSection(string Title, IReadOnlyList<string> Columns, IReadOnlyList<IReadOnlyList<string>> Rows, bool ForWriting = false, int? BarcodeColumn = null);

/// <summary>A report on landscape paper: a title band, then each table with shaded rows and its headings repeated on every page.</summary>
public static class ReportDocument
{
    /// <summary>A cell holding only this is drawn as an empty box to tick.</summary>
    public const string CheckBox = "\u2610";

    /// <summary>A bar this wide or wider reads reliably from paper.</summary>
    private const double Module = 0.8, BarHeight = 18, WidestBarcode = 220;

    private const double Margin = 36, Size = 8.5, LineHeight = 11, Padding = 4;

    public static byte[] Create(string title, string subtitle, string notes, IReadOnlyList<ReportSection> sections)
    {
        var pdf = new PdfDocument(landscape: true);
        var width = pdf.PageWidth - 2 * Margin;
        var bottom = pdf.PageHeight - 46;
        double y = 0;

        void NewPage()
        {
            pdf.AddPage();
            pdf.Fill(0, 0, pdf.PageWidth, 6, 0.8, 0, 0);
            pdf.Text(Margin, 36, title, 16, bold: true);
            pdf.Text(Margin, 52, subtitle, 9);
            pdf.Line(Margin, 62, pdf.PageWidth - Margin);
            y = 76;
        }

        NewPage();
        foreach (var line in notes.Split('\n').SelectMany(n => PdfDocument.Wrap(n, width, 9)))
        {
            if (y + LineHeight > bottom) NewPage();
            pdf.Text(Margin, y, line, 9);
            y += LineHeight;
        }
        if (notes.Length > 0) y += 8;

        foreach (var section in sections)
        {
            // Columns share the width by how much they usually hold, so a long description does not squeeze the rest.
            var weights = section.Columns.Select((c, i) => (double)Math.Clamp(
                section.Rows.Select(r => r[i].Length).Append(c.Length).Max(), 6, 40)).ToList();
            // Every column first gets room for its longest word, so codes and numbers are not broken in two.
            var least = section.Columns.Select((c, i) => Math.Min(24, section.Rows.Select(r => r[i]).Append(c)
                .SelectMany(v => v.Split(' ')).Max(word => word.Length)) * Size * 0.55 + 2 * Padding + 2).ToList();
            if (section.BarcodeColumn is { } coded)
            {
                var widest = section.Rows.Max(r => Code128.Encode(r[coded])?.Width) ?? 0;
                least[coded] = Math.Max(least[coded], Math.Min(WidestBarcode, widest * Module) + 2 * Padding);
            }
            var spare = Math.Max(0, width - least.Sum());
            var fit = Math.Min(1, width / least.Sum());
            var widths = weights.Select((w, i) => least[i] * fit + spare * w / weights.Sum()).ToList();

            List<List<string>> Cells(IReadOnlyList<string> row) => row.Select((v, i) => PdfDocument.Wrap(v, widths[i] - 2 * Padding, Size)).ToList();

            // A barcode sits above its number, so that cell is as tall as both.
            double Content(List<List<string>> cells, string? code) =>
                Math.Max(Math.Max(1, cells.Max(c => c.Count)) * LineHeight, code is null ? 0 : BarHeight + LineHeight);

            void Row(List<List<string>> cells, bool bold, double? shade, string? code = null)
            {
                var height = Content(cells, code) + (section.ForWriting && !bold ? 9 : 3);
                if (shade is { } grey) pdf.Fill(Margin, y - 9, width, height, grey, grey, grey);
                var x = Margin;
                for (var i = 0; i < cells.Count; i++)
                {
                    var top = y;
                    if (i == section.BarcodeColumn && code is not null && Code128.Encode(code) is { } barcode)
                    {
                        var module = Math.Min(Module, (widths[i] - 2 * Padding) / barcode.Width);
                        foreach (var (start, bar) in barcode.Bars) pdf.Fill(x + Padding + start * module, y - 7, bar * module, BarHeight, 0, 0, 0);
                        top += BarHeight + 2;
                    }
                    // A row starts 9 above its first line of text; the box sits in the middle of it, both ways.
                    if (cells[i] is [CheckBox]) pdf.Box(x + (widths[i] - 9) / 2, y - 9 + (height - 9) / 2, 9);
                    else
                    {
                        // The heading of a column of boxes is centred over them; bold Helvetica runs about 0.6 of its size a letter.
                        var centred = bold && section.Rows.Count > 0 && section.Rows[0][i] == CheckBox;
                        for (var line = 0; line < cells[i].Count; line++)
                            pdf.Text(x + (centred ? (widths[i] - cells[i][line].Length * Size * 0.6) / 2 : Padding), top + line * LineHeight, cells[i][line], Size, bold: bold);
                    }
                    x += widths[i];
                }
                y += height;
                if (section.ForWriting && !bold) pdf.Line(Margin, y - 9, Margin + width);
            }

            void Heading()
            {
                Row(Cells(section.Columns), bold: true, shade: 0.85);
            }

            if (y + 60 > bottom) NewPage();
            pdf.Text(Margin, y, section.ForWriting ? section.Title : $"{section.Title} ({section.Rows.Count})", 11, bold: true);
            y += 20;
            Heading();
            for (var i = 0; i < section.Rows.Count; i++)
            {
                var cells = Cells(section.Rows[i]);
                var code = section.BarcodeColumn is { } column && Code128.Encode(section.Rows[i][column]) is not null ? section.Rows[i][column] : null;
                if (y + Content(cells, code) + (section.ForWriting ? 9 : 0) > bottom) { NewPage(); Heading(); }
                Row(cells, bold: false, shade: i % 2 == 1 && !section.ForWriting ? 0.95 : null, code);
            }
            if (section.Rows.Count == 0) { pdf.Text(Margin + Padding, y, "Nothing to list.", Size); y += LineHeight; }
            y += 14;
        }

        for (var page = 0; page < pdf.PageCount; page++)
            pdf.Text(pdf.PageWidth - Margin - 60, pdf.PageHeight - 24, $"Page {page + 1} of {pdf.PageCount}", 8, page: page);
        return pdf.ToBytes();
    }
}
