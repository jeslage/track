# Profiles: separate data for separate businesses

A profile is a name for one database file and one server login. Use one per business and nothing is ever
uploaded to the wrong server, because each database only knows its own.

```sh
track profile add work       # own database + login under ~/.local/share/track/profiles/work
track profile add private
track --profile work login https://track.company.example
track --profile private start -p "Website"       # `private` stays local, or log in to your own server

track profile use work       # make `work` the default for this machine
track profile list           # the profiles, which one is current, which server each syncs with
track profile show           # files used by this command line
```

Your existing database is the `default` profile, so nothing changes until you add one. To adopt it under a name:
`track profile add old --db ~/.local/share/track/track.db --config ~/.config/track/server.json`.

## Which profile is used

First match wins: `--profile <name>`, `$TRACK_PROFILE`, then, if `$TRACK_DB` or `$TRACK_CONFIG` is set, none,
then `track profile use`, then `default`. In a shell, `export TRACK_PROFILE=work` or an alias such as
`alias tw='track --profile work'` works well; `--profile default` forces the usual database.

## Why not one database and `logout --reset`?

`logout --reset` forgets the server and marks every row to be uploaded again, so the next server would receive the
first company's entries. `track login` therefore asks before uploading a database that holds data and was never
synced (`--upload-existing` or `-y` to say yes without asking); a new profile starts empty and asks nothing.

## Remove

`track profile remove <name>` forgets the profile and keeps its files. `--delete-data` also deletes the database
and login after you type the name.

## Menu bar

The menu bar app follows the profile the CLI uses: it shows a non-default profile's name in the popover and watches that
profile's database, also after `track profile use`.
