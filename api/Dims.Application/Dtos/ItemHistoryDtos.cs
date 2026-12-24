namespace Dims.Application.Dtos;

/// <summary>One thing that happened to an item: a change to its record, an issue or return, a shipment or a count.</summary>
public record ItemEventDto(DateTime AtUtc, string By, string What, string Details, string DrNumber);
