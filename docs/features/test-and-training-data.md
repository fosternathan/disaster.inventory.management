# Test and Training Data

Administration > Test and Training Data. **Only in Development and Test**; the API refuses it elsewhere (production never has sample data).

- **Reset to test data**: clears equipment and DRs, then loads the sample scenarios ([../test-scenarios.md](../test-scenarios.md)).
- **Reset to training data**: clears the same, then creates N empty "Training Disaster Response" DRs (`99{n}-{FY}`), each with a headquarters. Count must be within the allowed range or nothing is cleared.

Details in [../seed-data.md](../seed-data.md). Tests: `TestDataControllerTests`, `ScenarioSeedTests`. Scenarios 18 and 20.
