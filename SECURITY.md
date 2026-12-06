# Security policy

This is an experimental local Pi extension, not an execution sandbox or secure exam system.

## Boundary

Study mode restricts model-issued tools to scoped learning operations. It does not
contain Pi, third-party extensions, user-entered shell commands or a hostile local
filesystem. All extension code has the account's OS permissions. Use a container or
separate account for untrusted projects, and review all installed extension source.

Source-path filtering is conservative and best effort. It is not an exhaustive secret
scanner. Race-free filesystem containment is not guaranteed. Model providers receive
relevant context; Pi session files can contain code, answers and committed solutions.

## Report a vulnerability

Do not publish live credentials, private source files, personal session logs or exploit
details in a public issue. Private vulnerability reporting is enabled for this repository:

https://github.com/nishant-iith/pi-dev-learn/security/advisories/new

Use the Security tab's “Report a vulnerability” flow. If GitHub cannot accept the report,
request a private contact without including vulnerability details.

A useful private report includes the tested package/Pi/Node version, operating system,
minimal synthetic reproduction, expected boundary and observed result.

## Supported versions

Only the current 0.1 alpha on Pi 1.8.0 is targeted. No security review or security support
SLA is implied. Do not rely on this package to protect secrets or authorize execution.
