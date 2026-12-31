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
- **The review page asks again; nothing is pushed to it.** One application every 5 seconds and the list every 15, only
  while the tab is visible, and each goes through the same live check as opening the page, so a demoted reviewer loses it
  on the next one. A refusal stops the asking; a dropped connection keeps the page and says it may be behind. What
  somebody has typed or picked is held apart from what was read (`picked ?? myVote`), so a refresh never touches it, and
  a step cancels a refresh already on its way, which would put the old page back.
- **One card sends everything a reviewer has to say**, ratings before the vote, because a vote may settle the application
  and nothing is rated after that. No vote is chosen for them. Words go with the vote being cast, or as a note without
  one. When somebody else decides first, the page says so, closes the vote and the decision, and keeps the words.
- **A changed vote keeps what was said with it** in `votes.history`, which holds only the votes that were replaced.
- **Staff have their own way in, `/applications`, and managers have the server's screen.** Both draw `ReviewList`. The
  menu always puts them under the server's name: a manager has the server's own Applications screen, with what waits
  counted on it, and on its section while that is shut. A server somebody only reviews for gets a heading of its own
  with that one entry, since they have no server to choose; past five of those there is one entry to the list at
  `/applications` instead. Staff without Manage Server never get a link to `/guilds/:id/*`, which would refuse them.
- **Cover hours are the server's setting, not the applicant's concern.** They are drawn over each applicant's week for
  staff, and `applyForm` never sends them.
- **Turning on needs a form and a review channel**, on the server as well as on the screen. `SetupSteps` puts the steps in
  order on the Applications tab while applications are off, and stays for the visit that turns them on, because telling
  members is the last step.
- **Reordering has three ways in**: the handle dragged by mouse or finger, the arrow keys on the handle, and the up and
  down buttons inside the question, for somebody who can do neither. Nothing moves until the drop, and the handle keeps
  focus and says where the question went. Only the handle takes `touch-none`, or the page could not be scrolled.
- **The ready-made set has to pass its own warning.** `isLongForm` warns past 12 questions or 15 minutes, and a test holds
  the set under both. Its knowledge check comes with its right answer, or it could not be scored.
