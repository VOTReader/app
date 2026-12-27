# Writing to the maker (ov3-mail)

The other end of the app's page **Send feedback** (`src/ui/screens/WriteScreen.jsx`, `src/utils/mailbox.js`).

`https://mail.votreader.workers.dev` (Corbin's Cloudflare account, `workers_dev`, D1 database `mail`).
Corbin 2026-12-23: "a feature so anyone using the app can anonymously message me with complaints, suggestions, anything,
and the option to attach screenshots".

    POST /v1/message   multipart/form-data
      m   JSON {id, words, helps: [[label, value], ...], answer}     answer: '' since 2026-12-26, the page asks for none
      p   up to 4 JPEGs, 900 KB and 2000 px a side at most
      -> 204 kept   400, 413, 415 not acceptable   410 closed   429, 507, 5xx again later

A message is kept in D1 and put in his private Discord channel at once, pictures and all. What Discord does not take goes
again every 10 minutes.

- **Nobody else can read them.** The Worker has no route that answers with a message. They are read in the channel, and with
  `mail.mjs`, which asks D1 with his own Cloudflare sign-in.
- **Anonymous.** No address, no hash of one, no id of a phone or an install is stored; `id` is made anew for each message, so
  that one sent twice is one. A network's address is counted in the memory of one Durable Object (`Gate`), which never
  writes to its storage, and is gone when that object sleeps. No logs of its own (`[observability] enabled = false`).
- **The page, the version and the kind of device go by themselves** (Corbin 2026-12-26: "without asking"), as lines of `helps`.
- **The problem log goes by itself** (Corbin 2026-12-23), as one or two lines of `helps` named "Problem log": the latest problems, each once,
  no more of them than the channel shows beside the rest. The app leaves out whatever an error quotes (`problems` in `mailbox.js`).
- **A picture is read part by part** and kept without its Exif, XMP, IPTC, color profile, comments and anything after its end
  (`cleanJpeg`). What is not a whole JPEG is refused. The app has already drawn it again on the phone.
- **A flood.** 10 messages an hour and 40 a day from one network (an IPv4 address, an IPv6 /64), 120 an hour from everybody,
  5,000 messages or 350 MB in all. After 12 in an hour they arrive in the channel without a sound. A body is dropped once it
  passes 3.7 MB. What is held back waits in the sender's app and goes later.
- **Nothing secret is in the app or the repo.** The channel's webhook is the Worker's secret `DISCORD_WEBHOOK`.

Read and answer to yourself (from the repo root):

```
node mail/mail.mjs                      # the open ones
node mail/mail.mjs all                  # the ones dealt with too
node mail/mail.mjs show ID              # one whole; ID is the start of it, as in the channel ("mail k3Xw9a")
node mail/mail.mjs pictures ID DIR      # its pictures as files
node mail/mail.mjs done ID "fixed in 1a2b3c"
node mail/mail.mjs clear                # delete all that are dealt with; with an ID, that one
```

Turn it off: `node mail/mail.mjs off`. The app then says that feedback is closed and keeps what is typed; `on` opens it again.
Muting the channel in Discord only stops the sound. `npx wrangler@4 delete` from this folder removes the Worker.

Operate (from this folder, signed in with `npx wrangler@4 login`):

```
npx wrangler@4 d1 create mail                               # once; its id goes into wrangler.toml
npx wrangler@4 d1 execute mail --remote --file schema.sql   # once, and after a schema change
npx wrangler@4 secret put DISCORD_WEBHOOK                   # the channel's webhook address (Discord: Edit channel, Integrations)
npx wrangler@4 deploy                                       # after editing src/
npx vitest run mail/                                        # from the repo root
```

Try it here: put `DISCORD_WEBHOOK=http://127.0.0.1:8797/` in `.dev.vars`, `npx wrangler@4 d1 execute mail --local --file
schema.sql`, `npx wrangler@4 dev --ip 127.0.0.1`; `MAIL_LOCAL=1` points `mail.mjs` at that database.
