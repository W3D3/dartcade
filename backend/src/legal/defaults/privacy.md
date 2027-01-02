<!-- Draft written with help from an AI assistant; not legal advice. Review before relying on it. -->

# Privacy Policy

## 1. Controller

The controller for data processed by Dartcade is {{operator.name}}, {{address}},
{{contact.email}}.

## 2. What we store and why

| Data                                                                                | Purpose                                                                               | Legal basis                        |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------- |
| Name, email, password hash                                                          | Your account and signing you in                                                       | Art. 6(1)(b) — the contract        |
| Passkeys: public key, credential ID, the name you gave it, when added and last used | Signing you in without a password (your fingerprint or face never leaves your device) | Art. 6(1)(b) — the contract        |
| Game history, down to each dart thrown                                              | Scoring, match history, statistics                                                    | Art. 6(1)(b) — the contract        |
| Friends and presence (who's online)                                                 | The friends list, lobby features and Watch                                            | Art. 6(1)(b) — the contract        |
| Chat messages and reports (see below)                                               | Chat between friends, in a lobby and during a match                                   | Art. 6(1)(b) — the contract        |
| Lobbies you're in, ranked ratings                                                   | Running lobbies and matchmaking                                                       | Art. 6(1)(b) — the contract        |
| Preferences (caller voice, settings)                                                | Remembering your settings                                                             | Art. 6(1)(b) — the contract        |
| Uploaded voice packs and courses                                                    | Letting you and others use what you uploaded                                          | Art. 6(1)(b) — the contract        |
| Camera stills of each dart (see 3.)                                                 | Training our own dart detection                                                       | Art. 6(1)(f) — legitimate interest |
| Country, derived once at sign-up (see below)                                        | Pre-filling the country shown next to your name                                       | Art. 6(1)(f) — legitimate interest |
| Server logs (IP address, request, time)                                             | Keeping the service running and secure                                                | Art. 6(1)(f) — legitimate interest |
| Operational logs, metrics and traces, only if the operator sets this up (see 5.)    | Finding faults and watching how the service runs                                      | Art. 6(1)(f) — legitimate interest |
| Board diagnostics and troubleshooting data from your bridge (see below)             | Finding and fixing faults with your board                                             | Art. 6(1)(f) — legitimate interest |
| Donations: the email, amount and date (see below)                                   | Thanking supporters with a badge                                                      | Art. 6(1)(f) — legitimate interest |

Your games are visible to your friends. A friend can see that you are in a running game and watch it
live: the score, the darts thrown and the result, as the players see them. Camera stills are not
part of it. This applies to all your friends and there is no setting to limit it to some. While you
are Invisible, your friends don't see your games and can't open them from your entry.

When you sign up, we derive your country once from your connection, either from a country header
our proxy adds or from a local country database. The IP address is used only for this lookup, is
never sent to anyone else and is not stored for it. The result only pre-fills the country on your
profile. You can change or remove it any time in Settings, and it is not set again afterwards.

The bridge on your board's computer tells our server what it is and how it is doing, so we can
find out why a board misbehaves without asking you. It sends the versions of the bridge and of the
Autodarts software, the operating system, whether Autodarts runs as the headless service or as the
Autodarts Desktop app, how many cameras the board has and their resolution, the time on that
computer, and counts of what it read from the board (for example how many darts and how many
messages it could not read). Once a minute it also sends the warnings and errors it logged and how
long takeouts took, with addresses, links, passwords and folder names taken out first. None of it
contains camera images, names, e-mail or IP addresses, or where your darts landed. The latest
report is kept with your board and shown to you in Settings → Boards → Diagnostics; you can copy
it into a bug report, and a bug report you send includes it. The per-minute data goes into our
server's logs and monitoring like the server's own (see 5.) and is not kept with your board. You can turn
the per-minute data off any time (Settings → Boards → Diagnostics, or `DARTCADE_BRIDGE_TELEMETRY=off`
on the bridge).

If you donate to Dartcade through Ko-fi, Ko-fi tells our server the email you gave it, the
amount, the currency and the payment's id. A donation is a thank-you, not a purchase: it buys
nothing and changes nothing in a game. We use the email only to find your account and give it the
Supporter badge, which nobody sees until you choose to wear it. When the email is that of a
verified account, the badge is given at once and the email is deleted from the donation. When it
matches no account, we keep it for 12 months so you can still claim the badge (Settings → Profile:
we mail a one-time link to that address), then delete the donation. The amount is kept for our
own bookkeeping, is seen only by the operator's admins and is never shown to other players.
Deleting your account deletes the donations given to it. Ko-fi's own privacy policy covers what
Ko-fi stores.

Chat messages are seen by the people in that chat: you and your friend, everyone in the lobby, or
the players of the match (for a lobby game, everyone in the lobby). Messages between friends are
kept for 90 days, a match's chat for 7 days, and a lobby's chat until an hour after the lobby
closes. If you report a message, it is shown to the moderators with a few messages around it and
kept until they have looked at it; they can remove it. Deleting your account deletes the messages
you wrote and the chats you had with friends.

When you rate a Minigolf course, we keep your stars with your account. Other players and the
course's author see only the average and how many people rated it, never who; the moderators can
see who rated a course, to remove a rating. Deleting your account deletes your ratings.

## 3. Camera stills

If your board has cameras, the bridge sends still images to the backend so you can see your
throw. The latest one per camera is held in memory only.

To train our own dart detection, which will later correct darts the board scores wrong, we also
keep, for each dart a board's cameras pick up: the straightened top-down pictures of the board
from each camera just before and just after the dart, where the board detected it, and where it
ended up in the game (after any correction). The pictures show the dartboard and the area around
it. A board that scores with its own cameras (Dartcade Vision) keeps each camera's own picture
instead, cut to the board and its numbers, with the cameras' calibration. Only the operator's
admins can see them, and they are used for nothing else.

This is on for every board by default. The board's owner can turn it off any time (Settings →
Boards → Dart detection), which deletes everything kept from that board. Unpairing the board or
deleting the account deletes it too. Otherwise, the oldest pictures are deleted once the storage
for them is full.

## 4. Cookies

Dartcade uses exactly one cookie: a session cookie that keeps you signed in. There's no analytics
and no tracking of any kind. If the operator asks whether to allow performance monitoring, your
answer is stored with your account, so it applies on your other devices too.

## 5. Who else sees data

- **Our mail provider** sends account mail (sign-up confirmation, password reset) on our behalf,
  as a processor. It's currently Resend, Inc., based in the USA; mail content may be transferred
  there under the EU–US Data Privacy Framework and/or Standard Contractual Clauses.
- **Hosting**: Dartcade runs on the operator's own server, at home, in Austria. No other hosting
  provider is involved.

- **An observability service**, only if the operator has configured an OpenTelemetry endpoint for
  this server. It then receives operational logs, metrics and traces. Log lines can carry random
  identifiers that stand for a user, a board, a game or a lobby, and technical data such as
  versions, diagnostics, request routes and error messages. They don't carry names, email
  addresses, passwords, session tokens or IP addresses, and never camera images. Traces and
  metrics carry no such identifiers, only things like the game mode and counts. The identifiers
  are not your name, but whoever runs the service can link them to your account. How long the
  data is kept is set by the operator's observability service. The operator's own privacy text
  should name that service. If no endpoint is configured, nothing is sent.

- **A donation provider**, only if the operator has set up a Support page. It links to an external
  provider (for example Ko-fi or Liberapay). We do not receive your payment data. The provider's own
  privacy policy applies once you open its page.

- **Addresses set in Webhooks** (Settings → Webhooks). A webhook sends the events its owner picked
  (for example a visit, its score and the player names of that game) to the address they entered:
  from our server for a Remote webhook, from their board's bridge on their own network for a Local
  one. What happens there is up to whoever runs that address. Your own webhooks send nothing until
  you make one, and deleting one stops it.
- **The same, set by someone you play with.** When you play in a game with someone who has a
  webhook, or on their board, that game's events go to the address they set, including your darts,
  your scores and your place. Your name goes along only if they turned on _Include other players'
  names_ for that webhook (off by default); otherwise you appear as "Seat 2" and so on. No account
  data (such as your email) is ever included.

Nobody else receives your data. It isn't sold, rented or used for advertising.

## 6. How long

Your data is kept for as long as your account exists.

## 7. After you delete your account

Deleting your account (Settings → Account) removes your account and personal data. Your name
stays visible in the match history of games you played with others — those records belong to the
other players too, and a deleted account's name there no longer links back to a user.

## 8. Your rights

You have the right to access, correct, delete, export (data portability) and object to the
processing of your data. To use any of these, contact us at {{contact.email}}. You also have the
right to complain to Austria's data protection authority, the Datenschutzbehörde
(https://www.dsb.gv.at).

## 9. Contact

{{operator.name}}, {{address}}, {{contact.email}}.
