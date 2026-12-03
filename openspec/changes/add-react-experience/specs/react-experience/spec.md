## ADDED Requirements

### Requirement: Local Pulse experience
The application SHALL present a local twelve-question Pulse with an optional comment and clear synthetic-data instructions.

#### Scenario: Correcting validation
- **WHEN** a missing answer is supplied
- **THEN** the validation summary reflects remaining missing answers immediately

#### Scenario: Completing the demonstration
- **WHEN** the user completes the Pulse
- **THEN** answers and comment are cleared without a network submission

### Requirement: Progressive migration
The application SHALL preserve the previous demonstration separately while later integration stages remain pending.

#### Scenario: Unavailable service
- **WHEN** the user visits the assistant
- **THEN** the interface explains that the service is pending and disables submission
