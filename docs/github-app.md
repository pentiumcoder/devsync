# Connecting DevSync to GitHub

DevSync reads GitHub as a **GitHub App**. Whoever runs the server creates the app once. After that,
organization admins connect their accounts with a button. Without an app, everything else in DevSync
still works, and `pnpm demo:seed` adds sample data to look at.

## 1. Make DevSync reachable for events

GitHub sends events to a public address, which your own computer does not have. For local
development, use a tunnel such as [smee.io](https://smee.io) that forwards to
`http://127.0.0.1:4000/api/v1/webhooks/github`. You can skip this step. DevSync then only updates
every hour and when someone presses **Sync now**, and does not create notifications.

## 2. Create the app

On GitHub, open **Settings > Developer settings > GitHub Apps > New GitHub App**.

| Setting                                                | Value                                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------------ |
| Homepage URL                                           | `http://127.0.0.1:5173`                                                  |
| Callback URL                                           | `http://127.0.0.1:5173/api/v1/github/callback`                           |
| Request user authorization (OAuth) during installation | On                                                                       |
| Webhook URL                                            | Your public address followed by `/api/v1/webhooks/github`, or the tunnel |
| Webhook secret                                         | A long random text, such as the output of `openssl rand -hex 32`         |
| Where can this app be installed?                       | Only on this account, unless others should connect theirs                |

On a real server, use its own address in place of `http://127.0.0.1:5173`.

**Repository permissions**, all read-only: Actions, Metadata, Pull requests.

**Events:** Pull request, Pull request review, Repository, Workflow run.

DevSync never asks for permission to change anything.

## 3. Add the app's details to `.env`

| Variable                 | Where to find it                                                           |
| ------------------------ | -------------------------------------------------------------------------- |
| `GITHUB_APP_ID`          | The app's settings page                                                    |
| `GITHUB_APP_SLUG`        | The last part of the app's public address, `github.com/apps/<slug>`        |
| `GITHUB_CLIENT_ID`       | The app's settings page                                                    |
| `GITHUB_CLIENT_SECRET`   | **Generate a new client secret** on that page                              |
| `GITHUB_WEBHOOK_SECRET`  | The text you chose above                                                   |
| `GITHUB_APP_PRIVATE_KEY` | **Generate a private key**, then encode the downloaded file as shown below |

```sh
node -p "fs.readFileSync('path/to/key.pem').toString('base64')"
```

Keep these values secret. `.env` is ignored by Git. Restart DevSync afterwards.

## 4. Connect an organization

1. In DevSync, open **GitHub** in your organization and press **Connect GitHub**.
2. Sign in on GitHub, install the app, and choose which repositories it may read.
3. Back in DevSync, choose the account, then track repositories on the **Repositories** page.

## What DevSync copies

- For tracked repositories: open pull requests, plus those closed and the workflow runs of the last
  90 days. For pull requests it keeps the title, the first 1,000 characters of the description, the
  branch names and the reviews. It never reads code.
- Private repositories are only shown to members who can read them on GitHub, so each member links
  their GitHub account on their account page. Access is checked again at every sync.
- Disconnecting, or removing the app on GitHub, deletes everything copied through it.
