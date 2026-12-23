using FluentValidation;
using Dims.Application.Dtos;

namespace Dims.Application.Validation;

public class CreateStaffValidator : AbstractValidator<CreateStaffDto>
{
    public CreateStaffValidator()
    {
        ClassLevelCascadeMode = CascadeMode.Stop;
        RuleFor(s => s.FirstName).Must(n => !string.IsNullOrWhiteSpace(n)).WithMessage("First name is required.");
        RuleFor(s => s.FirstName).MaximumLength(100).WithMessage("First name can be at most 100 characters.");
        RuleFor(s => s.LastName).Must(n => !string.IsNullOrWhiteSpace(n)).WithMessage("Last name is required.");
        RuleFor(s => s.LastName).MaximumLength(100).WithMessage("Last name can be at most 100 characters.");
        RuleFor(s => s.MemberNumber).MaximumLength(20).WithMessage("Member number can be at most 20 characters.");
        RuleFor(s => s.Email).MaximumLength(256).WithMessage("Email can be at most 256 characters.");
        RuleFor(s => s.Email).EmailAddress().When(s => !string.IsNullOrWhiteSpace(s.Email)).WithMessage("Enter a valid email address.");
        RuleFor(s => s.Phone).MaximumLength(30).WithMessage("Phone can be at most 30 characters.");
    }
}

public class IssueItemsValidator : AbstractValidator<IssueItemsDto>
{
    public IssueItemsValidator()
    {
        ClassLevelCascadeMode = CascadeMode.Stop;
        RuleFor(i => i.ItemIds).Must(ids => ids is { Count: > 0 }).WithMessage("Add at least one item.");
        RuleFor(i => i.ItemIds).Must(ids => ids.Count <= 500).WithMessage("Issue at most 500 items at a time.");
        RuleFor(i => i.LocationId).GreaterThan(0).WithMessage("Choose where the equipment is issued.");
        RuleFor(i => i.GroupCode).Must(c => !string.IsNullOrWhiteSpace(c)).WithMessage("Choose the group it is issued to.");
        RuleFor(i => i.Accessories).MaximumLength(500).WithMessage("Accessories can be at most 500 characters.");
        RuleFor(i => i.Comments).MaximumLength(500).WithMessage("Comments can be at most 500 characters.");
    }
}

public class ReturnItemsValidator : AbstractValidator<ReturnItemsDto>
{
    public ReturnItemsValidator()
    {
        ClassLevelCascadeMode = CascadeMode.Stop;
        RuleFor(r => r.IssueIds).Must(ids => ids is { Count: > 0 }).WithMessage("Choose at least one item to return.");
        RuleFor(r => r.IssueIds).Must(ids => ids.Count <= 500).WithMessage("Return at most 500 items at a time.");
        RuleFor(r => r.LocationId).GreaterThan(0).WithMessage("Choose where the equipment is returned to.");
        RuleFor(r => r.Comments).MaximumLength(500).WithMessage("Comments can be at most 500 characters.");
    }
}
