# ADR-036: No ads ever; an optional hosted server paid by donations and a low fee

## Status
Accepted as a direction. The server is not built. Supersedes the "no monetization" part of [ADR-009](ADR-009-personal-oss-project-not-startup.md).

## Context
ADR-009 ruled out any monetization. A possible optional server for encrypted sync (see `docs/roadmap.md`) would cost money to keep running, so how it is paid for has to be decided before it exists.

## Decision
- The tool is never monetized with advertising, and user data is never sold or used to profile anyone.
- The extension stays free and open source.
- A hosted server, if built, is priced as close to free as its costs allow, and is sustained by donations and a low monthly fee.

## Consequences
- The fee applies to hosting only. Self-hosting stays possible and the vault keeps working with no server ([ADR-007](ADR-007-no-server-dependency.md)).
- Charging can tie a payment identity to a server account. What the server learns that way has to be designed and documented before launch.
- The rest of ADR-009 stands: no investors, growth targets or market-driven roadmap.
