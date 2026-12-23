namespace Dims.Application.Dtos;

/// <summary>One reset action offered on the Test-environment Settings card.</summary>
public record TestDataActionDto(string Key, string Name, string Description, bool RequiresCount);

public record TrainingDataRequestDto(int Count);

public record TestDataResultDto(string Message);
