# On-demand Claude review

A read-only Claude review of one pull request, started by the maintainer. It runs on the
maintainer's Claude subscription, never on API billing. It is advisory: it cannot approve,
block, commit or merge, and it is not a merge requirement. Provider rules are in
[REVIEWER-GOVERNANCE.md](REVIEWER-GOVERNANCE.md).

## Use

```bash
pnpm run review:claude -- --pr <number>
```

The command starts `.github/workflows/claude-review.yml` on `main`, waits for it, checks the
result and posts it as one review from your own GitHub account. If waiting was interrupted, post
the finished run with `--run <run id>`. A run is posted at most once, and only while the pull
request is still at the reviewed commit.

| Task                    | Command                                              |
| ----------------------- | ---------------------------------------------------- |
| Turn on                 | `gh variable set CLAUDE_REVIEW_ENABLED --body true`  |
| Pause                   | `gh variable set CLAUDE_REVIEW_ENABLED --body false` |
| Show the state          | `gh variable list`                                   |
| Stop one running review | `gh run cancel <run id>`                             |

Only the exact value `true` turns it on. Pausing does not stop a review that is already running,
and the token stays in place.

The login is the repository secret `CLAUDE_CODE_OAUTH_TOKEN`. To renew it, run
`claude setup-token` and then `gh secret set CLAUDE_CODE_OAUTH_TOKEN` in your own terminal, never
inside an agent session.

## Results

| State                                                                            | Meaning                                                                          |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `COMPLETED`                                                                      | A valid review, with or without findings                                         |
| `PROVIDER_QUOTA`, `PROVIDER_RATE_LIMIT`, `PROVIDER_BILLING_BLOCKED`, `TRANSIENT` | No review, for the named reason                                                  |
| `PROVIDER_UNAVAILABLE`                                                           | No review for any other reason, for example an expired login                     |
| `REJECTED`                                                                       | The answer did not match the schema or contained a credential, and was discarded |

Only `COMPLETED` is posted. Everything else fails the run and is never a clean review. Nothing is
retried automatically.

## Safety

- The workflow has no write permission. The trusted workflow policy allows write access only to
  listed jobs, so posting happens locally instead of in a privileged job.
- Only `main` is checked out. The pull request is fetched as git data and never executed. Changed
  files get an added `.txt`, so a changed `CLAUDE.md` is not loaded as instructions.
- Claude can only read and search files. Pull requests from forks are refused.
- Generated bundles, lockfiles and binary files are left out, and large input is cut. The posted
  review lists these limits and counts any that do not fit.
- Results are public, like the pull request itself.
