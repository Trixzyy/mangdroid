# A moderator application is reviewed by staff level, and nothing about it is judged by a machine

`/guilds/:id/applications` sets a server's form, who may apply and who reviews; members apply at `/apply/:guildId`,
and staff review at `/applications`. `src/lib/applications/` holds the rules, `shared/src/applications.ts` the limits
and schemas both surfaces read. These things about it are load-bearing:

- **Reviewers are the staff levels, never a second role list.** `reviewerOf` reads `staffLevelOf` live on every
  request and maps it through the server's `ReviewLevels` (by default view, vote and note at Moderator, interview at
  Senior, decide at Admin); Manage Server, the server's owner and the bot's owners review at every level. The review
  routes under `/api/applications` are their own narrow path: they open no other screen, a suspended or demoted
  reviewer loses them on the next click, and anybody else is answered 404 `not_reviewer`.
- **Nobody reviews their own application**, which reads as not found to them, and a vote, assessment or decision is
  one conditional update on an application still under review, so two reviewers cannot both decide it.
- **A decision against the votes needs a written explanation** (`isOverride`), and taking the accepted role asks
  `roleProblem` (Manage Roles, below the bot, never one that moderates) first; a role Discord refused can be retried
  without accepting twice.
- **Eligibility is judged on the server, on every send** (`judgeEligibility`). An age is a self-attested yes or no
  against the server's minimum; no date of birth or document is stored. Two-factor comes from the applicant's own
  OAuth answer, and an answer Discord would not give reads as unknown, never as off.
- **Pictures are checked by their bytes and redrawn.** `POST /api/apply/:guildId/images` is mounted outside the 128 KiB
  body limit, takes PNG, JPEG, WebP or GIF only by its first bytes (`checkImage`), never SVG, and redraws what it keeps,
  so anything appended after the image is dropped. Each person may upload `uploadsPerMinute`, a server holds
  `imagesPerServer`, and a picture is only served to its applicant and the server's reviewers. `requireReach` reads a
  body as bytes before JSON, because Hono keeps the first form read and bytes rebuilt from text break a picture.
- **Nothing is scored but knowledge checks with a right answer.** Written answers are read by people; staff notes and
  the rubric are never shown to the applicant (`forApplicant`). The review channel's post names the application and
  links it, never its answers, and pings nobody.
- **It expires and forgets.** Drafts, applications waiting and finished ones each expire on the server's chosen
  window (`applications-expire` job and TTLs), `purgeApplications` runs in `purgeGuild`, and Delete my data deletes the
  person's applications and takes their name off reviews they gave. The privacy notice says so (`legal.storedL25`,
  `legal.retentionL28`).
- **A time ending at or before its start ends the next day**, so `22:00–02:00` is one night and `00:00–00:00` a whole
  day. `spanOf` in `shared/src/applications.ts` is the one place that says so: the overlap check, the view in another
  zone and the next time offered all read it, Sunday night into Monday included.
- **A draft is always saved half written.** `answerProblems` asks about missing answers, overlaps and a time with one end
  only when it is sent, and `keptAnswers` leaves such a time out until it has both. The form is never keyed on the
  draft's id, which the first save creates: that rebuilt the form under somebody typing.
- **The week is tapped, and exact times are what is stored.** `AvailabilityGrid` is seven days by four named parts, each
  a fixed span in `availability.utils.ts`; a tap adds or takes away that span and writes `WeeklyAvailability` back
  through `weekFromSpans`, so nothing was converted and the server never hears of a part. Late night belongs to the day
  it began on. A part held only in part reads as `mixed` and fills on the first tap, so a tap never removes time somebody
  typed, and a draft whose times the grid cannot say opens on exact times.
- **`FormSteps` is the form, and `ApplyPage` is only its saving.** The settings page previews with the same component, so
  the two cannot drift. A refusal of the sent application goes to the answer it is about; a refused draft save only says
  so beside it, because moving somebody who is typing loses their place.
- **Where the draft stands is always on screen**: nothing written yet, saving, saved, or not saved and why. The last words
  before leaving are saved on the way out, except after sending or deleting, when that save would bring the draft back.
