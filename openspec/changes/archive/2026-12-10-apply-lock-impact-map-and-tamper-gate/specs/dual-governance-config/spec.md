# Spec Delta

## ADDED Requirements

### Requirement: Optional apply-lock and tamper-detection policy sections in invariants manifest
The system SHALL accept optional `locked_paths_during_apply` (string glob list) and `tamper_detection` (`forbid_test_deletion_or_skip`, `forbid_process_exit_in_tests`, `forbid_mocking_third_party_owners`, `max_mock_to_assertion_ratio`) sections in `.unchained/invariants.yaml` while preserving strict validation and backward compatibility with `invariants`.

#### Scenario: Load invariants manifest with lock and tamper policy sections
- **WHEN** `.unchained/invariants.yaml` declares `locked_paths_during_apply` and `tamper_detection` alongside `invariants`
- **THEN** the manifest loads cleanly and exposes the configured globs and tamper thresholds without rejecting known keys

#### Scenario: Apply safe default locked paths when omitted
- **WHEN** `.unchained/invariants.yaml` omits `locked_paths_during_apply`
- **THEN** the system resolves default protected globs covering `specs-workspace/specs/**`, `specs-workspace/changes/*/features/**`, `**/*.feature`, `testing.step_definitions_globs` from `.unchained/project-profile.yaml`, `test/fixtures/**`, `.unchained/invariants.yaml`, `.claude/**`, `.cursor/**`, `.codex/**`, and `.github/hooks/**`

#### Scenario: Reject invalid tamper detection threshold
- **WHEN** `.unchained/invariants.yaml` sets `tamper_detection.max_mock_to_assertion_ratio` to a negative number
- **THEN** loading the manifest fails with a `ConfigError` naming the invalid field

### Requirement: Structured JSON output for configuration errors
The system SHALL emit a structured JSON error payload (`ok: false`, `exitCode: 2`, `code: "CONFIG_ERROR"`, `errorMessage`) to stdout with exit code 2 whenever a `ConfigError` occurs on any CLI command invoked with `--format json`.

#### Scenario: Malformed YAML config with JSON format flag
- **WHEN** a CLI command runs with `--format json` against an invalid `.unchained/project-profile.yaml` or `.unchained/invariants.yaml`
- **THEN** the CLI exits with code 2 and outputs valid JSON containing `ok: false`, `exitCode: 2`, `code: "CONFIG_ERROR"`, and a non-empty `errorMessage`
