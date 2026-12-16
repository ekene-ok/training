# Six Week Reset reminders

A small Cloudflare Worker that sends a push notification at 6 pm Toronto time on each compulsory workout day, only if that day's workout has not been marked complete in the app. Bonus and rest days never trigger a reminder.

- Title: the workout and its length, for example "Strength A, 35 min"
- Message: set by `MESSAGE` in `wrangler.toml`
- Stored: his phone's notification address and which compulsory dates are done, nothing else

## One-time setup (about 10 minutes)

1. Create a free account at cloudflare.com
2. In this folder, sign in to Cloudflare from the terminal:

   ```
   npx wrangler login
   ```

3. Create the storage space and paste the `id` it prints into `wrangler.toml` (replace `PASTE_KV_ID_HERE`):

   ```
   npx wrangler kv namespace create REMIND
   ```

4. Choose a reminder code (any password you like) and save it as a secret:

   ```
   npx wrangler secret put APP_KEY
   ```

5. Deploy, and note the address it prints, something like `https://reset-reminders.yourname.workers.dev`:

   ```
   npx wrangler deploy
   ```

## Turn it on for his phone

1. Open Reset from the home screen icon (on iPhone, notifications only work in the installed app, iOS 16.4 or later)
2. Scroll to Reminders, enter the reminder code, then tap Turn on 6 pm reminders (the server address is built into the app)
3. Tap Allow when the phone asks about notifications
4. Tap Send a test, and a notification should arrive within a few seconds

## Changing the message

Edit `MESSAGE` in `wrangler.toml` and run `npx wrangler deploy` again, or change the `MESSAGE` variable in the Cloudflare dashboard under the Worker's Settings, Variables and Secrets.

## Checking on it

`GET /status` with the `X-Reset-Key` header shows today's workout, whether it is done, and how many phones are registered:

```
curl -H "X-Reset-Key: YOUR_CODE" https://reset-reminders.yourname.workers.dev/status
```

## Testing

Replace `YOUR_CODE` with your reminder code.

- Plain test notification to every registered phone:

  ```
  curl -X POST -H "X-Reset-Key: YOUR_CODE" https://reset-reminders.ekene-ok.workers.dev/test
  ```

- The real 6 pm check, run right now (sends only if today has a compulsory workout that is not ticked off):

  ```
  curl -X POST -H "X-Reset-Key: YOUR_CODE" https://reset-reminders.ekene-ok.workers.dev/check
  ```

- `{"sent":[201]}` means Apple accepted the notification for one phone. `{"sent":[]}` means no phone is registered yet

## How it works

- The cron runs at 22:00 and 23:00 UTC. The code only sends when it is 6 pm in Toronto, so it stays correct through daylight saving changes
- Each time a compulsory workout is marked complete or undone, the app sends the full list of completed dates, so the server always matches the phone
- Signing and encryption follow the Web Push standards (RFC 8291 and RFC 8292) using built-in Web Crypto, with no extra packages
- The signing keys are created on first use and kept in Cloudflare storage, so there are no keys to copy around
