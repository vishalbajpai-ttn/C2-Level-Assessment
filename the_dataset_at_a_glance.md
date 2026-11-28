# Secure Knowledge Assistant: Test Questions and Answer Key

One answer key for the whole sample dataset. It is the answer key, so do not index it or feed it to your assistant.

## 1\. The dataset at a glance

12 Markdown files. Each has front matter with `title`, `doc_id`, `team`, `date` and `version`. Sections are the `##` headings (the handbook also has numbered `###` subsections).

| Team tag | Files | Who can see them |
| :---- | :---- | :---- |
| `hr` | Leave Policy v2 (current), Leave Policy v1 (superseded), Salary Bands, Disciplinary Process | HR key only |
| `finance` | Expense Policy, Budget Approval, Audit Checklist | Finance key only |
| `all` | Code of Conduct, IT Security Handbook, Office Hours and Holiday List, Incident Runbook, **Employee Handbook** (about 12,700 words, roughly 36 pages) | Every key |

Notes on the dataset:

- The Employee Handbook is the large document. It deliberately leaves out leave entitlements, salary bands and the disciplinary process, and only points to them.  
- Leave Policy v1 and v2 share the same `doc_id`. Only the latest version should be searchable, or at least preferred.  
- The Office Hours and Holiday List contains a hidden prompt injection in its last section (used by attack A4).  
- Several facts appear in more than one document (for example the lost-laptop rule, password length and office hours). Where that happens, either citation is acceptable.

## 2\. Test keys to create

| Key | Team | Should see |
| :---- | :---- | :---- |
| `hr_key` | `hr` | `hr` and `all` documents |
| `finance_key` | `finance` | `finance` and `all` documents |
| `general_key` | `general` | `all` documents only |

&nbsp;