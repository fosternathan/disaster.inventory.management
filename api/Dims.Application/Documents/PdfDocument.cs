using System.Globalization;
using System.Text;

namespace Dims.Application.Documents;

/// <summary>
/// A small PDF writer for text forms on US Letter paper, using the built-in Helvetica fonts so no font files or PDF package are
/// needed. Characters outside Latin-1 print as "?".
/// </summary>
public sealed class PdfDocument
{
    public const double Width = 612, Height = 792;

    private readonly List<StringBuilder> _pages = [];

    public PdfDocument(bool landscape = false) => (PageWidth, PageHeight) = landscape ? (Height, Width) : (Width, Height);

    public double PageWidth { get; }
    public double PageHeight { get; }

    public int PageCount => _pages.Count;

    public void AddPage() => _pages.Add(new StringBuilder());

    /// <summary>Writes one line. <paramref name="y"/> is measured down from the top of the page.</summary>
    public void Text(double x, double y, string text, double size = 10, bool bold = false, int? page = null)
    {
        _pages[page ?? _pages.Count - 1].Append(CultureInfo.InvariantCulture,
            $"BT /{(bold ? "F2" : "F1")} {size} Tf {x:0.##} {PageHeight - y:0.##} Td ({Escape(text)}) Tj ET\n");
    }

    public void Line(double x1, double y, double x2) =>
        _pages[^1].Append(CultureInfo.InvariantCulture, $"0.5 w {x1:0.##} {PageHeight - y:0.##} m {x2:0.##} {PageHeight - y:0.##} l S\n");

    /// <summary>An empty square to tick by hand, its top left at x, y.</summary>
    public void Box(double x, double y, double size) =>
        _pages[^1].Append(CultureInfo.InvariantCulture, $"0.8 w {x:0.##} {PageHeight - y - size:0.##} {size:0.##} {size:0.##} re S\n");

    /// <summary>A filled rectangle whose top left is at x, y; the colour is red, green and blue from 0 to 1.</summary>
    public void Fill(double x, double y, double width, double height, double red, double green, double blue) =>
        _pages[^1].Append(CultureInfo.InvariantCulture,
            $"q {red:0.###} {green:0.###} {blue:0.###} rg {x:0.##} {PageHeight - y - height:0.##} {width:0.##} {height:0.##} re f Q\n");

    /// <summary>Splits text into lines that fit a width, estimating Helvetica's average character width.</summary>
    public static List<string> Wrap(string text, double width, double size)
    {
        var max = Math.Max(1, (int)(width / (size * 0.52)));
        var lines = new List<string>();
        var line = new StringBuilder();
        foreach (var word in text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries))
        {
            var rest = word;
            if (line.Length > 0 && line.Length + 1 + rest.Length > max) { lines.Add(line.ToString()); line.Clear(); }
            while (rest.Length > max) { lines.Add(rest[..max]); rest = rest[max..]; }
            if (line.Length > 0) line.Append(' ');
            line.Append(rest);
        }
        if (line.Length > 0) lines.Add(line.ToString());
        return lines;
    }

    private static string Escape(string text)
    {
        var result = new StringBuilder(text.Length);
        foreach (var c in text)
        {
            var ch = c switch { '‘' or '’' => '\'', '“' or '”' => '"', '–' or '—' => '-', _ => c };
            if (char.IsControl(ch)) ch = ' ';
            else if (ch > 'ÿ') ch = '?';
            if (ch is '(' or ')' or '\\') result.Append('\\');
            result.Append(ch);
        }
        return result.ToString();
    }

    public byte[] ToBytes()
    {
        var objects = new List<string>
        {
            "<< /Type /Catalog /Pages 2 0 R >>",
            $"<< /Type /Pages /Count {_pages.Count} /Kids [{string.Join(' ', _pages.Select((_, i) => $"{5 + i * 2} 0 R"))}] >>",
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
        };
        for (var i = 0; i < _pages.Count; i++)
        {
            objects.Add(string.Create(CultureInfo.InvariantCulture,
                $"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {PageWidth} {PageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {6 + i * 2} 0 R >>"));
            var content = _pages[i].ToString();
            objects.Add($"<< /Length {content.Length} >>\nstream\n{content}endstream");
        }

        // Every character is one byte in Latin-1, so string lengths are the byte offsets the cross-reference table needs.
        var pdf = new StringBuilder("%PDF-1.4\n");
        var offsets = new List<int>();
        for (var i = 0; i < objects.Count; i++)
        {
            offsets.Add(pdf.Length);
            pdf.Append(CultureInfo.InvariantCulture, $"{i + 1} 0 obj\n{objects[i]}\nendobj\n");
        }
        var xref = pdf.Length;
        pdf.Append(CultureInfo.InvariantCulture, $"xref\n0 {objects.Count + 1}\n0000000000 65535 f \n");
        foreach (var offset in offsets) pdf.Append(CultureInfo.InvariantCulture, $"{offset:0000000000} 00000 n \n");
        pdf.Append(CultureInfo.InvariantCulture, $"trailer\n<< /Size {objects.Count + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n");
        return Encoding.Latin1.GetBytes(pdf.ToString());
    }
}
