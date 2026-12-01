# Billable flag and hourly rates

Status: built.

- **Model:** `clients.currency`, `clients.rate_cents`, `projects.rate_cents`, `projects.billable` (migration 0010, additive). Entries are unchanged: they inherit `billable` from their project, so an entry can never be billable on a non-billable project.
- **Rules (core):** effective rate = project rate, else client rate; no currency means no money. A client rate needs a currency, a project rate needs a client with one. Only two-decimal currencies (EUR, USD, ...), because rates are stored in hundredths.
- **Amounts** are computed when a report is built, from today's rate. Changing a rate changes past months. Rate history (valid-from dates) or a per-entry snapshot is the next step if invoices need frozen amounts.
- **Visibility:** like budgets, rates are only for those with `entry:read-all` on the project (or client); sync blanks them for everyone else.
- **Surfaces:** client and project dialogs, report table (Billable h, Rate, Amount, one total per currency), CSV money columns, CLI flags, `project list --json`.
- **Not done:** `track log` doesn't show amounts yet.
