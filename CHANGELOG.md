# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Contribution workflow: issue and pull request templates, contributing guide, Dependabot and
  architecture decision records.
- API foundation: environment configuration validated at start-up, structured JSON logging with
  request ids, a consistent JSON error envelope, `/healthz` and `/readyz` endpoints, and
  PostgreSQL migrations with Drizzle.
- Lead management API: create, list with search, status and tag filters and paging, view with an
  activity timeline, and update. Emails are normalised, phone numbers stored in E.164, time zones
  validated, and duplicates rejected with 409.
