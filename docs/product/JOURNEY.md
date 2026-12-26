# Journey

This is the founder-facing record of the Agentic Workflow project — plain
language, dated, newest entries first. Nothing here is rewritten after the
fact; corrections show up as new entries, not edits to old ones.

What this project is: an agentic operating protocol, packaged as a Claude
Code plugin, that walks a project from a raw idea to a launched, viable
product and keeps operating it afterward. It ships as 20 specialist agents
(researcher, brainstormer, designer, architect, business, planner, advisor,
compass, intake, curator, marketing, ops, analyst, writer, reviewer,
chronicler, and four implementers — backend, frontend, devops, security),
roughly twenty slash commands, a set of guardrail hooks that stop the
machinery from doing dangerous things unsupervised, and an eval suite that
grades the protocol's own behavior the way a QA team would.

---

## 2026-12-26 — continuous-operation: the workflow can now run around the clock and ask the owner for approval by message, shipped as version 1.70.0

The continuous-operation mission is closed. PR #178 was merged on 2026-12-26 as commit f9dbbb6.

What changed for the owner. Until now a mission only moved while someone sat at the keyboard. A new command, `/agentic-workflow:run`, backed by a runner tool (`tools/runner.mjs`), keeps a mission going without a person watching. When it reaches a step that needs the owner's approval, it stops and asks through Slack, Telegram or a web address (`tools/gate.mjs`). A guard checks that the answer really came from an approved person before the work continues. The runner also copes with the point where a long session has to shrink its own memory, and the project's automated checks gained a job that tests the model's behavior (a "fidelity" job).

How the reviews went. 25 reviewer runs. Several checkpoints asked for changes, and each time the problem was fixed and checked again. One example is that the text shown to the approver was not tied to the question actually recorded. The final full review and a narrow re-check both approved on 2026-12-26.

Cost. 15 work sessions against an estimate of 10. The plan said 8, and the owner raised it to 10. The extra five sessions went on those review fixes.

Still open: ten follow-up items, OB-35 to OB-44. They cover a 24-hour live run, re-measuring the memory-shrink handling, a real client container, re-pinning the wrapper, a live Slack and Telegram round trip, dispatching the model job, odd cases at the gate, a live check after reinstall, syncing the workflow file, and cleaning up old work folders.

---

## 2026-10-16 — configurable-attribution: each project chooses the line added to its commits and pull requests, shipped as version 1.62.0

The configurable-attribution mission is closed. PR #149 was merged on 2026-10-15 as commit 423e2e8 with the automated checks passing.

What changed for the owner. Every commit and pull request the workflow makes ends with an attribution line. Until now that line was fixed. Each project now has an Attribution row in its settings table (section 10 of its workflow file). It can be `default`, `none` or custom text, and commits and pull requests are set separately. A new tool, `tools/attribution.mjs`, writes the choice into Claude Code's own `.claude/settings.json` file, so Claude Code does the stamping itself. The commit guard, the /end, /fix, /pr and /release commands, the ledger tool, and bootstrap, adopt and sync all follow the same row. The default line is "Generated with The XYZ Protocol". The owner ratified that wording on 2026-10-16. Adding the model name was declined, because fixed text cannot tell which model made a given commit.

How the reviews went. Two independent Fable reviews, one of the plan and one at the checkpoint, both approved. They left six advisory notes and no required fixes. After the plugin was reinstalled, we checked it live: a version 1.62.0 ledger commit ends with the line.

Cost. 1 work session against an estimate of 1, and 2 reviewer runs.

Still open from before: three follow-up items (OB-29, OB-30, OB-31) and issues #143 and #147.

---

## 2026-10-15 — adaptive-ceremony: each project now says which steps it needs, shipped as version 1.61.0

The adaptive-ceremony mission is closed. The owner asked for it to ship in one pull request, so the work went out as PR #146 (version 1.61.0), which the owner merged as commit 1cef021 with the automated checks passing. The earlier planning PR, #144, was closed as superseded.

What changed for the owner. Until now every project ran the same full set of steps, whether it was a large launch or a small fix. Each project now carries a "ceremony profile": a short table that marks every stage, document and review gate as required, optional or skipped. Skipping a step needs a clear reason that the system can see, and every skip, or every optional review that was not run, leaves one line in the mission record so nothing disappears quietly. There is one shared list of gate types (8 kinds of change and 9 kinds of action) used by the bug-triage work, the reviewer and the profile alike. Sixteen of those types cannot be undone once done, such as payments, secrets and production deploys. Those can never be skipped or made optional, and the guard that lets an agent merge refuses if one is. If a project drifts, it can only move toward more checking, never less. A new tool, `tools/ceremony.mjs`, works the profile out, shows the effective result and checks it. Six commands that sit at review gates, plus `/next` and intake, now read the profile. Bootstrap, adopt, sync and doctor propose a profile and ask the owner once.

This repo's own profile is marked `proposed`. Full ceremony still applies here until the owner confirms it.

How the reviews went. Three independent Fable reviews all approved. The first approved only after one fix: the check that keeps the gate list consistent could not see inside code blocks, so it would have missed a mistake there. A security scan also raised a worry about the merge guard. We confirmed it came from two parts of the system reading the same text differently, showed it was not a way around the guard, and tightened it anyway in the third phase. The lesson is that a worry worth raising is worth running down to a yes or no, and a "no" can still be worth a small fix.

Cost. 8 work sessions against an estimate of 6, 7 reviewer runs and 1 corrective round.

Still open. OB-29: try the profile live in Orderly or Missions. OB-30: raise the Missions plugin version pin to 1.61.0 or later. OB-31: measure the effect over 3 real changes. Issue #147: `/plan`'s own plan review does not read the profile yet, which is safe because it then applies full ceremony. The next mission follows the order in the goal statement (`docs/product/decisions/2026-10-12-goal-statement.md`).

---

## 2026-10-13 — operate-triage: the bug-report triage slice shipped as version 1.60.0

The operate-triage mission is closed. The owner merged PR #141 (version 1.60.0, merge 17f1cad) and the automated checks passed. Its planning record went in earlier as PR #140. This is the first half of the unattended bug loop the owner wants: a finished product watches the bug reports its own users file, sorts them, and diagnoses them, while a person still approves every fix and every reply.

What shipped is plugin material only, no product code. There is a build spec for an in-app support thread that mirrors each user report into a GitHub issue. There is a triage rubric a venture fills in: eight fixed "escalate to a human" classes, an impact scale, and a pause switch. And the `operate` command gained three modes: triage (decide whether a report gets fixed, diagnosed, escalated, or sent back for more information), diagnose (one fresh specialist reads the evidence and posts a likely cause with a draft reply that a human sends), and digest (a summary sent only when something happened, plus a weekly one).

How it went. The mission had been planned back on 2026-10-06 and sat behind other work, so it was re-planned on 2026-10-13 against the current code. The independent plan reviewer first asked for changes: two numbers had no source and one test wrote into the real home folder. After six fixes it approved, and the owner settled the one open question (no default for runs per day). The build then finished in one session and the code review approved. A second, separate read asked a different question: could a stranger build the support channel from this spec alone? It said no, and named three gaps. A missing secret would have let anyone post fake reports. A "more information needed" reply would never have reached the user. And a staff member closing a ticket had no matching rule on the GitHub side.

Decision and cost. Fixing those gaps was a second work session against an original estimate of one. The system stopped and asked, as designed, and the owner raised the estimate to two. One corrective round closed all three gaps plus smaller advisories; the same reviewer re-checked and judged the spec buildable. Final use: 2 sessions of 2. The lesson is that "the code is fine" and "someone else could build from this" are different tests, and the second one caught the three problems that mattered, so it earns its place on every spec-only mission.

Hand-offs. A summary of the hooks left for the second mission (fixing on staging) was posted on issue #90 before the merge. Three checks that cannot run until later were added to the open-obligations list: OB-26 (try the new modes on a real hand-written issue after reinstalling the plugin), OB-27 (one real user report through a venture's finished support channel), and OB-28 (the first monthly review of the loop, once ten triaged reports exist).

---

## 2026-10-11 — tune-presets: four presets shipped, the Haiku child runtime built and approved

The tune-presets mission is built and approved. Phase 1 is merged: PR #126, version 1.57.0, on main. Phase 2 is version 1.58.0 and sits in PR #127 waiting for the owner's merge.

Phase 1 gives each project one choice of spend level: Lean, Balanced, Rigorous or Unattended. Each preset sets the model and effort for all 20 agents. Balanced matches today's setup and changes no files. The `tune preset` command applies, shows or resets a preset, and only removes settings that a preset wrote. Bootstrap and adopt now ask one preset question, and the health check flags drift. This matters because the owner can now cap spend per project instead of tuning agents one at a time.

Phase 2 builds the runtime for the cheap roles. A new adapter runs the record-keeping agents (chronicler, writer, curator, intake) on Haiku 5.5 as a separate child process, with its own compaction setting at 100,000 tokens that does not touch the parent session. We ran it for real twice. The chronicler run took 6 turns and cost about $0.002; the intake run took 7 turns and cost about $0.003. Both used only Haiku. The phase also adds per-tick and per-mission token ceilings that print a stop warning when reached.

Review went in two steps. The Phase 1 reviewer (Sonnet 5.5) passed every criterion. The Phase 2 reviewer (Fable) first asked for changes: the rule that blocks an unrestricted shell permission could be sidestepped by wrapper commands such as `sh -c` or `xargs`. This repo's own Codex rules already name that class. One corrective session fixed it plus four smaller points, and the second pass approved. One quoting trick that disguises a shell name remains, with a one-line fix planned for the next release.

Numbers: 3 of 4 estimated sessions used (ratio 0.75). Pending: the Phase 2 merge, a plugin reinstall, and a live check (`tune preset show`, the health check, one Haiku chronicler run, the budget print), then settle.

Lessons: we re-derived a known security class instead of reusing the one already written down; the plan locked a command line the earlier spike had never run end to end; and a reminder hook nagged about a condition that was not met. Retro items are filed after close.

---

## 2026-10-11 — builder-done-rules: closed, both halves live

The owner merged both pull requests today: #120 (version 1.55.0) and #121 (version 1.56.0, merge 573297b). Checks passed on both, and version 1.56.0 is now the live version on the main branch. The mission is closed.

The close step removed the finished branches and left two follow-up checks on the register. OB-23: after the plugin is reinstalled, confirm in a real session that the shortened agent descriptions show and the health check is clean. OB-24: on the next mission, give the plan reviewer a deliberately flawed plan and confirm it catches it, so we know the new check works and does not just pass everything.

Final ratio: 5 sessions against an estimate of 4, which is 1.25 times. Two of them were corrective rounds after review. One further attempt on the Codex runtime failed before it did any work, so it is not counted; it is filed as issue #122.

Next: reinstall the plugin and run the OB-23 check; then operate-triage, which is planned but not started.

---

## 2026-10-11 — builder-done-rules: the second half is built and approved

Phase 2 of builder-done-rules is done and sits in PR #121 as version 1.56.0, stacked on the Phase 1 pull request, #120. Both wait for the owner to merge, #120 first.

What it adds. The builder agents now have written rules for when work counts as done: a database change is confirmed live by querying it, old code that was replaced is removed and nothing still points at it, and a change that touches many sites can be resumed part-way. If a builder finds it must break a decision the owner locked, it stops before writing code and goes straight to the owner, with no retry. Plans now carry numbered acceptance criteria and a table showing where each value comes from; the plan reviewer checks that table and the code reviewer gives a verdict on each criterion. Decisions can be marked "Assumed", and the settle command lists them until the owner ratifies them. The project profile gains a Test policy row the reviewer reads. The fix command gains a loop that hunts the root cause.

The reviewer's first pass asked for changes. The settle check for Assumed decisions matched too much and raised 15 false alarms. The labels AC-1 to AC-4 clashed with the criterion ids that real projects already use, so the owner renamed them done-rule 1 to 4. One corrective round fixed both, and the second pass approved with every lens scoring 3 of 3.

What went wrong: the specially tuned Codex runtime failed before it took a single turn. The Codex command-line tool, version 0.160.1, rejected the model name gpt-6-astra on a ChatGPT account. Phase 2 therefore ran on Claude Fable instead.

Final numbers: agent descriptions went from 9,687 to 6,898 characters, and the number over the cap went from 16 to 0. The mission instructions file went from 21,336 to 21,281 bytes and the reviewer's from 14,308 to 13,029. Five sessions were used against an estimate of four (1.25 times, under the 1.5 times point where we stop and ask).

Next: the owner merges #120 then #121 and reinstalls the plugin; then the settle command closes the mission, and operate-triage follows.

Lesson: a label that is handy inside the plugin can collide with names already in use in the projects that receive it. Choose names with the receiving side in mind.

---

## 2026-10-11 — builder-done-rules: the first half is built and approved

A new mission, builder-done-rules, was planned today after looking at a public skills repository (jsmastery-pro/skills, MIT licence). We took patterns only and copied no text. The mission has two phases and an estimate of four working sessions. Two are used.

Phase 1 is about keeping the plugin's own instructions small and consistent. The automatic checker now enforces size limits on agent descriptions and prompts, and it catches a rule that has been copied into the wrong place. Four rules are now written once in a fixed form. Three of them are copied word for word where the agent that follows the rule actually runs, and everywhere else a short pointer replaces the copy. Twenty agent descriptions were shortened, from 9,687 to 6,898 characters, and none is now over the 400-character limit (17 were). Two of the longest instructions also shrank, and the checker's own test set grew from 69 to 86 cases.

The reviewer's first pass asked for changes. The new duplicate-rule check could not see the rule that tells an agent what to do next, because it removed the backticks around that rule's name before looking for it. One fix was made and the second pass approved.

Decision: the owner chose to ship each phase as its own version, because merging to main is what makes a release. Phase 1 is version 1.55.0 in PR #120, waiting for the owner. Phase 2 will be 1.56.0. It teaches the builder agents what "done" means, adds numbered acceptance criteria to plans, and adds a root-cause loop to the fix command. It is being built now.

Lesson: a checker that cannot see the thing it guards looks like a pass. The reviewer found it by testing the rule that was most likely to slip through.

---

## 2026-10-07 — six owner asks shipped together as v1.54.0

Gatehouse asks, issues #91 to #96, landed in version 1.54.0 through PR #112, which the owner merged. Each agent can now be tuned on its own: skills, effort level, tools and prompt, with commands to stamp, compare, rebase and reset a tune. The reviewer can be told to stop escalating boundary questions. A machine-readable registry lists every agent, including project-only ones and an on-demand phase. Codex runs get skills inlined and a warning when a run changes Codex's own rules. A fleet of executors rounds it out.

It took four sessions against a plan of two. The owner asked for two follow-ups mid-mission, and each counted as a session. The checkpoint review caught one false sentence in the docs and the later narrow re-review one unchecked setting; both were fixed without extra builder sessions.

Lesson: writing a comma list of issues after one closing keyword closes only the first issue. The fix, version 1.54.1, is in PR #114 and awaits the owner. Issue #113 is filed too: the commit guard reads the whole command rather than just the message, and wrongly blocked clean commits twice.

---

## 2026-10-07 — a mission now closes in two PRs, and the agent merges the second

The publish-approval mission needed four PRs to close: the feature, then three separate bookkeeping PRs, each waiting on the owner. The owner asked why, and chose all three fixes. Version 1.53.0 makes a mission close in at most two PRs. The owner merges the feature PR. Then one bookkeeping PR carries the ledger, the journey log, the status page and the handoff note, and the agent may merge that one itself.

The agent's merge permission is deliberately narrow. A new project-profile setting, records-only, allows a merge only when every changed file is a mission ledger or one of those three record files, CI is green, and the merge names the exact commit that was checked. A new guard enforces this and refuses anything it cannot verify. The registry keeps its existing permission to merge anything; the owner said so twice, so the new limit got its own name and the registry needed no edit.

Getting the guard right took most of the effort. The plan reviewer found seven holes before any code was written, including one where an unfilled project profile would have switched agent merges on. Automated reviews flagged more during the build. The Fable checkpoint reviewer then found two ways around the finished guard: a repo flag placed before the subcommand, and a merge checked against one repo's settings while it ran in another. That needed a second session, past the one-session estimate, so the owner chose to fix it at a revised estimate of two. The re-review approved. The harness grew from 156 cases to 251.

Subagents used about 690,000 tokens, the planning round alone about 333,000. Midway the owner asked for token restraint, and the corrective cost about 25,000 by resuming the builder instead of starting a fresh one. This PR is the first bookkeeping PR merged by the agent under the new rule.

---

## 2026-10-07 — publish approval built, reviewed and approved; waiting on the owner's merge

The first of the three missions from the launch-media plan is done. The publish queue is the list of posts the project is allowed to send out on a schedule. Before today, the rule "if an approved post is edited, it goes back to draft" was only a sentence in the instructions; the run was trusted to follow it. Now a small tool enforces it. Each post is fingerprinted. An approval is tied to that fingerprint and to a version counter. When a post is about to go out, the tool re-checks the fingerprint. If the text changed, the post is refused, put back to draft, and the owner sees a plain line saying so. The tool also hands out a one-time claim token, so a post cannot be fired twice, and a draft of an outreach message (a direct message to a person) can never be fired by a scheduled run.

It took one build session, as planned, by the security-focused builder. Eleven commits. We ran the real test on this repo's own queue: we changed the text of an approved post on purpose, and the tool refused it and reset it to draft, as designed.

What went wrong, and what it taught us. Partway through, an automated security check on the commits raised three concerns: the claim token could be reused, the tool allowed a post through when it could not read its own records, and an edit after the claim could slip past the fingerprint. The orchestrator did not trust the check blindly or ignore it. It passed the three concerns to the builder to verify. Two were real and one was partly real, and all three were fixed in the same session. The independent reviewer (a fresh agent on the strongest model, which had not seen the build) then attacked all three again, including four calls fired in parallel, and only one got through. The lesson is that an automated finding is a lead to test, and a fix counts only when someone outside the build tries to break it.

Departures from the brief, all logged. Two files ran over their size limits (the gate tool at 445 lines against a cap of 320, the hook at 109 against 90) because the tool needed the full set of commands plus a self-test. The builder added several refusals nobody asked for (a lock on the queue file, refusing items that are not plain posts or have an unreadable schedule). The check that the plugin loads in a live session was left to the reviewer, who ran it and it passed.

The review approved with no blocking findings. Scores out of 3: security 3, quality 3, developer experience 2, architecture 3. The test harness grew from 123 to 156 checks. Seven smaller follow-ups are on the list, for example that the fingerprint stops at a second `---` line inside a post, and that the host list misses a few social sites. The pull request (PR #101, version 1.52.0) is open and CI passed. The owner merges it.

What waits on the merge: delete the mission branch, a note that inside a Codex run this tool's refusal is the only automatic publish check, a live check after the plugin is reinstalled (a call to LinkedIn without a token must be blocked), and the same tamper test on the Orderly queue, which mission 2 needs. Next mission queued: operate-triage (v1.53.0).

Update, same day: the owner merged PR #101 (version 1.52.0 is on `main`). After the plugin was reinstalled, the live check passed: the installed hook blocked a call to a publish site with no token. The Orderly tamper test could not run because there is no Orderly checkout on this machine, so on the owner's words "close today and test later" it is logged as OB-22 (an open obligation, to run in an Orderly session). The mission is closed, one session used of one planned. Next mission: operate-triage.

---

## 2026-10-06 to 2026-10-07 — two features planned from ECC patterns, and a settle that had not run since July

On 2026-10-06 the owner reviewed ECC (github.com/affaan-m/ECC), a popular public agent-workflow project, and asked what this plugin could borrow. Three patterns were chosen: recording a short demo video of the shipped product with Playwright (a browser-driving tool); finding people who publicly describe the pain we solve and drafting one message each, never sending it; and an approval step for the publish queue that is tied to the exact text approved. We borrow patterns only, never ECC's code. In July 2026 a poisoned file got into this repo's test fixtures; since then the rule is that outside code does not come in.

Three advisors (separate review agents, each looking through a different lens) read the ask and agreed it was too big for one piece of work. Building all three at once is the shape that burned credits in August. The owner accepted a split into three one-session missions: the approval gate first, silent video recorded on staging second, and a hand-run trial of the outreach drafts third. Issues #88 (demo video) and #89 (outreach trial, 5 drafts, no automation) hold the second and third.

Mission 1, publish-approval, is planned for version 1.52.0. Each queued post carries a fingerprint of its exact text. An approval is valid only for that fingerprint, so a post edited after approval cannot go out. Firing takes a one-time claim token, so nothing fires twice. One review sent the plan back once and the planner fixed it. The owner said "Later", so it has not started.

The second feature came from the owner's wish for a finished project to watch bug reports filed in the app by its users, sort them, diagnose them, fix them on staging, and leave production to the owner. Some reports are not code bugs at all; a branch printer going offline is troubleshooting. Mission 1 of that feature, operate-triage (planned for v1.53.0, queued behind publish-approval), ships a spec for a two-way in-app support channel whose tickets sync to GitHub Issues. The venture builds that channel itself; this plugin never touches venture code. It also adds triage, diagnose and digest modes to the operate command. The plan passed two review reads and nine findings were fixed. Issue #90 holds the fix path, to start after ten real reports exist.

Two owner decisions cut against advice. The advisors held back the unattended server runner on a subscription login; the owner kept it, with spending ceilings, a pinned CLI version and a safety check on every run as the conditions. And the owner ruled that the agent may merge to staging, carefully, while only the owner merges to production. That permission is written down, dated, and limited to the staging branch.

PR #97 (the plan records: both mission plans, the counsel briefs and a new decision log) merged on 2026-10-07 as commit 32c1c61. No plugin code changed and the version stays 1.51.2. Issues #91 to #96 also arrived from the Gatehouse desktop app (per-project reviewer limits, prompt and tool overrides, a machine-readable agent list, effort settings, Codex skill headers, a remote executor fleet).

Grooming the queue on 2026-10-07 checked 27 open issues: none closed, none stale, 11 labelled, and #78 re-sized from extra-small to small.

Settle (the tidy-up that deletes merged branches) was then run and found a gap: seven stale remote branches had piled up since July because it was never run after merges #14 to #87. The owner deleted five by hand on evidence. GitHub now deletes a branch automatically when its pull request merges, for this repo only; Orderly keeps its protected staging branch. Two branches wait on the owner: `feat/execution-core-templates` and `fix/groom-autodetect`, one unlanded commit each. Keep means file an issue; drop means delete.

The lesson is about process. "Commit and end cleanly" means check, commit, push, open the PR, and after the owner merges, run settle. This session stopped at the local commit and the owner had to ask twice. Recorded in memory so it does not repeat.

---

## 2026-09-17 — the first real job handed to the second runtime, and it passed

### Milestone: n=1 — a foreign-built brief, reviewed and found sound

Earlier today this project proved a second runtime could exist inside its own
building process (see the entry below). This entry records the first time
that second runtime actually did real, reviewable work — the "n=1" test the
earlier mission promised to run before calling the idea proven in practice,
not just in design.

The job: one real, self-contained work order (this project calls it a
"brief") was handed entirely to OpenAI's GPT-6 model, running through
OpenAI's Codex CLI and nicknamed "Astra" in this project's shorthand, instead
of to a Claude-based worker. The bar was simple: if Astra produced work a
person could sign off on without fixing it up first, and a reviewer agreed,
the protocol counts as vendor-agnostic in practice.

**The first attempt stopped, honestly, at a rule this project had written
against itself.** Astra read its instructions and the files it needed, then
tried its first edit — and was blocked. Not by a bug in Astra, but by one of
this project's own safety rules, meant to catch a shell trick where a
forbidden command is hidden inside another command. The rule had been written
for Claude's own habits and didn't account for how OpenAI's Codex tool wraps
every command it runs before executing it. Astra reported the block plainly
and stopped there — it did not try to route around its own safety rail, which
is exactly the behavior this project wants from any runtime, foreign or not.

**The owner raised the estimate rather than accept a shortcut, and the team
proved the fix live before trusting it.** Facing a blocked first attempt, the
owner ruled the mission's effort estimate up from one working session to two.
Before reusing the fix on Astra's real, blocked thread, it was tested live on
a separate, throwaway run (nicknamed "Sol") to confirm Codex genuinely
unwraps that shell trick before the safety rule ever sees the real command —
confirmed, and only then was the rule removed.

**The corrective ran as a resumed conversation, not a restart.** Astra's
second attempt picked up its own earlier thread rather than starting fresh,
and finished clean: no rejected commands, all seven files the brief named
touched, in the order asked, with every deviation reported by Astra itself
rather than discovered afterward.

**A fresh reviewer approved the result — and corrected the building
session's own record twice.** A Claude-based reviewer, run on this project's
most careful review tier ("Fable," reserved for security-sensitive changes),
read the whole change from scratch and approved it (commit `a981207`) with no
blocking findings. Along the way it corrected two claims the building session
had made about its own work: a file the session had flagged as an unplanned
addition turned out to already be named in the original brief, and the claim
that "Astra's own tool exited cleanly on a blocked command" turned out to be
an artifact of how the surrounding process reported the result, not something
Astra's tool itself did.

**The numbers.** Astra used 779,762 tokens of input and produced 10,692
tokens of output across both attempts, on OpenAI's "medium" effort setting.
This project's own automated test count grew from 154 to 160 cases along the
way. The result shipped as version 1.51.1 of this plugin.

**Where it stands.** The change is sitting in pull request #85 (PR #85),
opened today, asking to merge this mission's branch into the project's main
line of code. It has not merged yet — it is awaiting the owner's own review,
same as every change in this project.

---

## 2026-09-17 — a second runtime: work can now run on OpenAI's Codex CLI, not just Claude

### Milestone: "Fable plans, Astra executes" — the protocol proven vendor-agnostic

Until now, every piece of work in this project ran as a Claude subagent. This
mission gave the protocol a second option: any of its specialist roles
(backend builder, security reviewer, and so on) can now run instead on
OpenAI's Codex CLI, using OpenAI's GPT-6 model (nicknamed "Astra" in this
project's shorthand). The choice is made per role or per piece of work, and a
project that never opts in behaves exactly as it did before — nothing changes
by default. The idea in one line: the planning and reviewing still happens on
Fable, this project's name for its senior review tier; only the doing moves.

**A safety net caught five mistakes before any work began.** Before this
mission wrote a single line of code, a new standing reviewer role — the
"plan-judge" — read the plan itself and found five errors in the written
design that would have cost real working time to discover the hard way (wrong
command-line flags, a wrong assumption about how a safety file is loaded, and
similar). All five were fixed in the plan before anyone touched code. The
owner liked the result enough to make this plan-judge step permanent for
every future mission, not just this one.

**The end-of-work review caught three real problems, all fixed.** When the
work was done, a fresh reviewer — again on Fable, because this touches
security — checked the whole result and sent it back with three blocking
findings: first, a variable naming this plugin's own installation folder was
written without the safety braces that make it work reliably, which meant the
new Codex path silently never ran at all in the automated test; second, the
list of commands blocked from running inside Codex could be slipped past
using common shell wrapper tricks (running a blocked command inside another
program that hides it); third, the work had never been checked by the
project's automated test system (CI) at all. A follow-up session fixed all
three, closed ten smaller suggestions from the same review, and the reviewer
came back and approved the result cleanly.

**Where it stands.** The finished work is sitting in pull request #80 (PR
#80), a formal request to merge this mission's changes into the project's
main line of code, opened today and awaiting the owner's own review and
merge — it has not shipped yet. The mission took six working sessions against
a plan of five, one over.

**Model assignments, for the record.** As of this mission, the owner's
standing rule is: hands-on building work runs on Anthropic's Opus 4.8 model,
while planning and every review runs on Fable.

## 2026-08-17 — correction: two numbers in this file had drifted

The entry below says the clock-guard harness holds 55 cases. That was true
when written, but the same PR kept growing it — later review rounds and a
pre-merge fix list added cases, and at today's tip `node tools/lint-test.mjs`
reports 69. Per this file's own rule the original line stands and this entry
corrects it. Separately, the preamble above claimed 20 specialist agents while
naming only 16; `plugins/agentic-workflow/agents/` holds 20, and the preamble
— a standing description of the present, not a dated entry — is corrected in
place to name all of them (brainstormer, compass, intake, and curator were
missing). This entry is the dated record of that in-place edit.

---

## 2026-08-17 — the day a council took a mission apart, and the guard failed both ways

### Milestone: a review that deleted two thirds of its own mission

A session that began as "how do we take advantage of graph engineering?" ended
as a lesson in verification. The plan was three changes: freeze a held-out eval
set, add a paired counter-metric row, and give the obligations register
declared edges. A five-lens Opus council was convened before the merge, and the
premise lens went first — at the evidence, not the code.

Two of the three changes rested on claims that were false. The eval fixtures had
never been contaminated: `git log -- evals/scenarios/` stops at 2026-07-23, and
context-economy, which ran 2026-08-01→03, touched nothing under `evals/`. The
"−401.4k chars / −19% Goodhart" evidence was a misread of a token comparator
that was never optimised at all. Both changes were dropped. The third,
`depends-on:`, was built, reviewed, and reverted: five lenses found it inert in
every shape the repo's own documents tell an author to write — the mandatory
`· fired …` append pushed its end-anchored tail off `$`, and the indented
continuation form its own architecture memo had recommended was invisible to
every check.

### What actually shipped, and what it cost to learn

The L3 clock guard — `when:` must name an observable state, never a clock — had
grown three `^`-anchored branches, one per past incident, each verified against
the cases its author had in mind. Measured against a corpus built from the
reviewers' counterexamples instead, it scored **25 of 44 wrong**: it missed ten
real clocks while blocking fifteen honest conditions, including OB-11's own
`when:` one word away from its live text.

The rewrite then made the same mistake twice more, in miniature, and both were
caught by self-review rather than by a reviewer. The entry-point guard added to
make the linter importable silently disabled the entire gate under a symlink —
a check reporting success while checking nothing, shipped inside the fix for
exactly that. And an old-versus-new differential showed the rewrite had lost
three clock forms the previous guard caught; one had been documented, two were
unknown. A late lens then found the replacement rule reopened the original
smuggling hole for any condition with three or more clauses.

The durable output is not the regex. It is `tools/lint-test.mjs` — 55 cases,
most sourced from outside the implementer's head, mutation-proved in both
directions, wired into the gate fail-closed. Structural checks prove a row
parses; this proves the guard decides.

### The lesson, stated plainly

A test suite proves you did not break what you listed. Only a differential
proves you did not break what you forgot to list.

That covers half of what the councils found. The verification defects — a
guard measured against the cases its author had in mind, a command verified
against the wrong case, a differential skipped — all share that shape. The
other half were record defects, and they share a different one: asserting
something about an artifact without opening it. A probe that pointed at a file
that did not exist. A pointer to a §10 key that had never been added. A
precedent cited for a rule it did not contain. A register condition rewritten
in place against an append-only rule. Both halves are failures of checking, but
only one is a failure of testing, and the second kind survived three rounds
precisely because tests do not catch it.

---

## 2026-08-11 — deferred-obligations: giving "we'll get to it" a home that doesn't forget

### Milestone: the thing that gets missed finally has somewhere to live

The owner named the pattern behind this project's own past misses in one
sentence: *everything done correctly had an immediate trigger; everything
missed was deferred with nothing to fire it.* A promise made mid-session — "do
this once X happens" — had nowhere durable to go. It lived in a transcript
that would eventually compact away, or in a person's memory, and either way
the thing that was supposed to happen later quietly didn't. This mission
built the four pieces that close that gap, in order, over three phases so far.

**A parking place with real grammar.** Every mission's working ledger now
carries a `## Closing` section, and the project gained a standing register
(`.plans/OBLIGATIONS.md`) for obligations that outlive any single mission.
Every row states what to do, what observable condition should trigger it, and
how to check that condition — deliberately never a bare clock. "Weekly" isn't
a condition; "a new compaction record exists in the corpus" is. Two new
automated checks enforce the grammar and refuse to let a mission claim itself
finished while an obligation sits unresolved.

**A prosecutor, exercised on real evidence.** A new `/agentic-workflow:settle`
command inventories every open obligation, checks each one against the
project's actual deploy signal, and — only for the class that's provably safe
— cleans it up itself. Rather than trusting the design on paper, the team ran
it live against this repo's own years of branch debris: **41 stale local
branches and 15 stale remote branches were deleted**, each one individually
proven merged and green before it went, with the full evidence trail written
down branch by branch. A strict audit checked every single deletion against
the actual git history afterward and found nothing wrong: no unmerged work
touched, nothing still in review, nothing protected. Three branches that were
already fully wrapped up but initially got caught by an over-cautious rule
were flagged rather than silently deleted — the human made the final call on
those, and the rule was corrected for next time.

**A reminder, not an interruption.** A small new background check now looks,
once per session, at whether anything in the register or a ledger's closing
list is overdue, and says so in three lines or less — silent the rest of the
time, never blocking anything.

**A refusal with teeth.** Perhaps the most important piece: a mission can no
longer report itself "done" just because its pull requests are all merged.
If its own closing list still has open rows, the closing step now stops and
runs the prosecutor first. That refusal is backed up two ways — by the
close-out procedure itself, and, as a backstop, by the same automated check
that would catch a human trying to skip the procedure and stamp the ledger
closed anyway. One clarification came out of a real conversation mid-mission:
a one-off request like "post updates every ten minutes" is not the kind of
thing this system is for — that's a live, in-session ask, not a promise that
needs to survive past the conversation, and the register was deliberately
built to leave those alone.

Three review gates cleared this work, including one held to the project's
strictest standard because it involved real, permanent deletions — all three
approved with zero rounds of correction needed. What's left: the fourth and
final phase, which is this record plus the paperwork for a single merge, and
then the human merges the finished work into the main line once.

## 2026-08-10 — compaction-continuity: a clean handoff instead of a silent one

### Milestone: the owner's own working style got a safety net

The owner doesn't end sessions the way the protocol assumes. He steers
interactively for weeks in one long-running thread, and every so often the
tool underneath silently summarizes that thread to keep it from running
forever — a mechanical necessity of the tool, not a project decision. Before
this mission, nothing warned him it was about to happen, and nothing spoke up
honestly about what had been lost once it did. This mission closes that gap
on both sides of the event, and it does it with a rule the team held itself
to throughout: **fidelity, not savings.** Nothing shipped claims to make
sessions cheaper; everything shipped is about making sure the record survives
the moment the window empties.

Three pieces shipped, in three phases, off the corpus of the project's own
past transcripts:

**Before it happens** — a new background nudge watches how much a working
session has accumulated and, once it crosses a threshold, tells the agent to
write down where things stand before the window fills. The threshold itself
came from measuring the project's own history: only one real compaction event
existed anywhere in the available transcripts to learn from, so the team
treated that single data point as a conservative floor rather than pretending
to a confidence the data didn't support, and said so plainly in the numbers
themselves. The nudge is deliberately quiet — it fires once per threshold, it
stays silent during already-managed multi-session work, and it never
interrupts anything.

**After it happens** — the automatic re-orientation message that used to fire
only when a formal multi-session project ledger existed now also covers the
much more common case: an interactive session with no ledger at all. It looks
for the handoff note the first piece encouraged, tells the agent plainly
whether that note looks trustworthy or stale, and — worst case, when neither
a ledger nor a note exists — it says so outright and instructs the agent to
tell the human the record is missing, rather than quietly guessing from
whatever fragment of the old conversation survived the compaction. That
last case was the real bug this mission fixed: **going silent used to be the
default**, and the owner spends most of his time in exactly the kind of
session where that used to happen.

**In between** — a smaller, related fix: when an agent needs to read a large
file, the standing advice now points more clearly toward handing that read to
a helper that returns a short summary, rather than pulling the whole thing
into the working conversation. This one ships with an unusual kind of
honesty: the team explicitly declined to claim it saves anything, because no
before-and-after measurement exists for it in this project. It's included on
the merits of the practice, not on a number nobody can back up.

The engineering behind all three pieces went through two of the strictest
review gates the project uses, both cleared without a single round of
corrections — a signal that the team resisted the urge to overreach on a
mission that could easily have padded its claims. What went right: the team
caught itself twice trying to lean on numbers that wouldn't hold up — once
when the transcript history it planned to measure from had partly changed
underneath it since the mission was first scoped, and once when double-
checking whether the new nudge might fire during exactly the kind of
supervised, multi-session work that already has its own safety net (it
doesn't, by design). Both were resolved by remeasuring rather than assuming,
and both are on the written record rather than smoothed over.

One step remains before this reaches the owner: a single merge of the
finished work into the main line of the project, which only the human does.

## 2026-08-03 — Phases 2, 3 and 4: three small ships, and the mission's verdict on itself

The context-economy mission closed out in three more pieces of work, then
turned its own measuring instrument on itself one last time — and the
self-audit is the part worth remembering.

Phase 2 was small and mostly invisible to anyone outside the team: a place in
the project's working ledger for the human's own decisions to be recorded
word-for-word instead of paraphrased, and a check that catches the ledger
contradicting itself about what to do next. That second piece mattered more
than it sounds — the "what happens next" line lives in two places in the
ledger, and it had already drifted out of sync three times before anyone
built a check that would catch a fourth. A related fix made the system's own
background reminders smarter: previously, if a piece of work was on hold for
any reason, every reminder behind it went silent too, even work that had
nothing to do with the hold. The reminder system now skips over parked work
and finds the next thing that's actually due.

Phase 3 fixed a real correctness gap, not a cost problem. Long AI sessions
occasionally get automatically summarized to keep them from running forever
— a process that can shrink the working context by more than tenfold in one
step, as it did once during this very mission's own working session. Nothing
told the agent afterward that this had happened or what to re-read to get
back up to speed. Phase 3 adds a short automatic reminder that fires the
moment a summarization happens, pointing the agent back at the project's
working ledger. It is a safety net, not a savings feature, and it was framed
that way from the start.

Phase 4 was the reckoning. The mission re-ran its own measuring tool, this
time on the transcript of the very session doing the measuring, and then
brought in an independent reviewer with a mandate to overturn any earlier
verdict if the evidence warranted it. It did. The review found a mathematical
argument in the mission's own writeup — "the numbers are still roughly right
even though a validity check is failing" — that had been true before an
earlier repair and was quietly no longer true after it, because the repair
had changed what the numerator and denominator of that argument actually
measured. It found a safety threshold that looked like it was "too close to
call" only because of a particular statistical technicality, and that a plain
reading of the same data said it wasn't close at all. It found a threshold
number, meant to trigger a safety review, that was typed into the code in
three different places and never tested — and proved that by deliberately
breaking it: the tool kept reporting green tests while printing a
self-contradicting verdict about its own safety threshold. And it found that
the mission's own machinery — the very apparatus built to measure and manage
context — had grown noticeably heavier while the mission that built it was
running.

The most important finding was the simplest one. The mission had spent five
sessions chasing a lever worth, at best, a few percent of one narrow category
of context — and in the same measurement run, it surfaced a much bigger lever
sitting entirely outside the codebase: the vast majority of one large context
category turned out to be the project owner's own personal library of over a
hundred AI skills, installed on their machine and loaded into every session
regardless of what the session was about. Pruning that library is minutes of
settings work for the owner, not an engineering project, and it is worth more
than everything this five-week mission built combined. The team's own
document doesn't soften this: "a lever roughly one and a half times the size
of what this mission targeted, filed under 'do not act on.'"

Given all of that, the original plan for this mission — a fourth phase
building a "write firewall" to cap how much an AI agent could write directly
into its own context — was formally dropped, not merely postponed. Its
justification had already been retracted in Phase 0.5; Phase 4 confirmed
there was nothing left to rebuild it on. What survives is a page of
discipline text describing good practice (delegate long documents, keep the
main agent's own writes short) with no performance claim attached to it,
because the team had learned, twice now, not to publish a number it couldn't
stand behind. Every figure in the mission's final written record carries an
explicit caveat that it comes from a sample size of one — one transcript, one
session, one operator — and the record says so on every page rather than
once at the top where it could be missed.

The mission's own status page had also gone stale in an ordinary,
unglamorous way: nobody had touched its "what's deployed" line in a month,
even though four real releases had shipped underneath it. This pass fixed
that line. It deliberately did not repaint the rest of the page — the
stage-by-stage lifecycle summary and the quality-pillar scorecard are a
separate editorial job, logged and left for later rather than quietly
patched over.

What this phase leaves behind, honestly stated: a working measurement tool
with a safety gate that fails closed if it's ever removed; a fix for a real
correctness bug around AI session summarization; two small pieces of
process discipline that make the project's own paper trail harder to drift;
and a written record that says, in its own words, "the shipped code is good,
the analysis on top of it was not — and admits exactly where and why." The
team that built the instrument is not the team that gets to grade its own
homework, and this phase made sure someone else did.

---

## 2026-08-02 — Phase 0.5: the instrument got repaired, and the mission's own headline shrank with it

The previous entry left the context-economy mission stopped at a hard pause: a
measuring tool that disagreed with the product's own diagnostics by 5.59×, and
four questions sitting with a human before anyone could act on the numbers it
produced. The human's answer was not to pick an option from that list. It was
to authorize one more phase — Phase 0.5, instrument repair only — before any of
the four questions got answered at all, on the reasoning that deciding a
multi-month build plan from numbers nobody trusted would be building on sand.
Four sessions did the repair. A fifth, sent back once by review, wrote it up
honestly.

The single biggest fix explained most of the original 5.59× gap by itself. One
log record, mid-transcript, briefly reported the running context size as zero —
a known quirk of how the underlying tool reports usage after certain resets —
and the measuring script had been reading that as "the whole conversation just
restarted," re-billing every token that followed as if it had all been rebuilt
from nothing. Skipping that one phantom record dropped the mission's own
reported total by 19%, from just over 2.1 million tokens to about 1.7 million.
The fix was not applied with a heavy hand: some of the growth in that same
window was real, ongoing work, and the tool correctly left it in the count
rather than zeroing out everything downstream of the glitch.

The second fix replaced a guess with a measurement. Converting character counts
to token counts needs a conversion ratio, and the team had already ruled out
pulling in an external tokenizer library — a standing lesson from an unrelated
supply-chain scare earlier in the year, about not adding dependency surface to
a bare checkout. So they built their own zero-dependency estimator, deriving a
defensible range (roughly 2 to 3.2 characters per token) from what the model
itself had actually written in the same transcript, and made every downstream
token figure report as a range instead of a falsely precise point value. Doing
that honestly also surfaced something the cruder math had been quietly hiding:
somewhere between a third and three-fifths of all the context in the session —
more than any single thing the mission was designed to trim — cannot be
attributed to any category the tool knows how to name. That unattributed mass
is now visible only because the tool refuses to smear it across the categories
it can name; it remains unexplained, not undiscovered.

The third fix pointed the tool's built-in sanity check at the correct number in
the product's own diagnostics (it had been checking against the wrong
sub-total). The corrected check still failed: the repaired occupancy figure
runs 28% higher than what the product's own live display shows, for reasons
nobody has yet explained. That failure is reported as a live, unresolved
finding — not tuned away, not hidden behind a passing gate.

None of the four sessions went entirely smoothly. Three separate times, the
session doing the work died mid-implementation on an unrelated infrastructure
failure, unrelated to anything being measured. Each time, nothing was lost: a
fresh session picked up the unfinished changes and reviewed them against the
brief rather than trusting them, before continuing. That discipline caught two
things that would otherwise have shipped quietly. One earlier session's own
safety test turned out to be inert — it happened to exercise a scenario where
two different bug-catching rules both fired at once, so deleting either rule
alone still left the test green, hiding a guard that provided no protection at
all. And a piece of code abandoned mid-session by one of the failed runs was
quietly printing a management decision — "this reopens a settled question" —
into the measuring tool's own output. A tool reporting a number is not the same
thing as a tool making a call, and that line was rewritten to report the
measurement and name the human decision it feeds, not make it.

The reason this phase matters more than a routine bug-fix: repairing the
instrument didn't just shrink an error bar, it moved the mission's own central
argument, and not entirely in the direction anyone expected. The original case
for this work assumed one specific editing behavior consumed roughly a quarter
of a working session's context, worth realistically capturing 10–15% of it.
With the instrument repaired, that behavior measures at roughly 4.4–7.2% of
context addressed, worth capturing perhaps 1.8–4.3% — both still far below the
original pitch. But two of the numbers behind that figure moved up, not down,
once repaired: the smaller total (a 19% drop) and the corrected conversion
band both push the same category's *share* higher, even though the category's
absolute size didn't grow. Smaller correction and larger correction pulled in
opposite directions on the same line item, and the net still landed well below
where the mission started. Every number in this story comes from one
transcript, measured once; nothing has been confirmed on a second session, and
the team is reading all of it as directionally right, not as settled fact.

The first write-up of this work was sent back by review — not for a wrong
number, but for underselling how large the phantom-reset bug actually was, and
for a safety claim ("this guard works") that needed to be proven independently
rather than assumed. The second pass fixed both without moving a single
headline figure, and passed clean. The phase is done, reviewed APPROVE, and
merged. What the team does next — whether the smaller, now honestly-priced
version of the original idea is still worth building — is, once again, a call
that belongs to a human, not to the team that just finished proving its own
numbers wrong once already.

---

## 2026-08-01 to 2026-08-02 — The context-economy mission built a measuring instrument, then caught it lying

The team's own long working sessions had been quietly getting more expensive to
run: an orchestrator session accumulates context turn after turn, and nobody
had ever measured where those tokens actually go. A new mission,
"context-economy," set out to fix that — planned as five phases, deliberately
structured so the first phase does nothing but build the measuring instrument
and take one honest baseline reading, with a contractual requirement to STOP
after that reading. A human has to look at the real numbers and decide what
to do next, rather than the team improvising the next four phases on a guess.

Phase 0's first session corrected a factual error sitting in the product's
own documentation: a claim that each tick of "loop mode" (long, unattended
autonomous runs) starts with a fresh slate of context. It doesn't — a loop is
one continuous session, and every tick adds to the same transcript. What
actually keeps loop mode safe is that important state lives in files, not in
a model's memory, so even a very long session doesn't lose track of what it
is doing. That correction went out everywhere the wrong claim had been
written, including copy drafted for external use but never published.

The second session built the measuring tool itself — a script that reads a
session transcript and reports what share of its context came from where:
human instructions, the orchestrator's own writing, tool results, sub-agent
returns, and so on. The third session pointed it at an 11.6-megabyte real
transcript and got a number that should have been reassuring and instead was
a red flag: the tool's total didn't just differ from the number the product's
own `/context` display reports — it was 5.59 times larger. Per the mission's
own plan, a gap that size was defined in advance as a "this instrument cannot
be trusted for absolute numbers" verdict, not a "close enough" one.

What happened next is the part worth remembering. The team didn't wave the
discrepancy away. Review found two structural bugs in the days that
followed — not caught by the tool's own tests, but by a second, independent
read of the work: a calibration ratio had been computed upside down
(tokens-per-character where the code meant characters-per-token), which had
driven one internal number to a negative value the tool's own logic said was
impossible; and a safety check meant to catch exactly that class of bug
turned out to be inert, because the test data it ran against happened to sit
at the one ratio where the bug produces no visible effect. Both were fixed —
and, tellingly, fixing them changed nothing about the headline number. The
5.59× gap survived every correction, which is itself informative: the
discrepancy is not a bug in the new tool, it is a real disagreement about
what "how much context did this session use" even means. The leading theory,
left for a human to rule on: the tool counts every time context gets rebuilt
after a compaction, while the product's own context display shows only the
current moment — cumulative churn versus a single snapshot, two different
and both legitimate things to want to know.

Review scored the phase APPROVE (a clean pass on QA, security, efficiency,
architecture, and UX; one point held back on developer experience) once every
finding was addressed, and Phase 0 merged into the mission's integration
branch. But by the mission's own design, that is where it stops. Four
decisions now sit with the human at this pause: whether to accept the
"cumulative churn" theory before any before/after comparison is designed;
what to do about a finding that one specific sub-agent — the reviewer
itself — accounts for a larger share of context (4.0%) than the plan's own
3% threshold allowed for, reopening a decision the team had thought settled;
which of two ways of counting the "addressable" slice of context is the
right one to re-plan the remaining phases against; and whether a separate
wrong guess about how attachment data is structured (also caught by the run)
needs its own follow-up. Nothing further on this mission proceeds until those
calls are made.

The lesson the team is taking from this: a measuring tool that ships with a
documented reason to distrust its own headline number is a more honest
deliverable than one that ships confident and wrong. It is also a reminder
that green tests are not the same as a correct instrument — both bugs here
passed a clean self-test every time, and only surfaced because someone sat
down and asked "does this number make sense," rather than "does this number
match what the code already does."

---

### Milestone: The plugin adopted its own workflow — 2026-07-08

Today the repository that builds and ships the Agentic Workflow protocol
was itself brought under that protocol. `/adopt` ran against this repo,
filled a project profile (§10 of `docs/WORKFLOW.md`) recording who holds
merge authority, what the test and release gates are, and where this
project's own portfolio entry lives, and placed the repo at stage V6 —
Operate & evolve. In plain terms: the tool that tells other projects how to
run itself is now run by its own rules. There is no separate, informal
process for the plugin's own releases anymore; the same gates, the same
reviewer discipline, and the same chronicler record-keeping now apply here
too. It is a small act of eating your own cooking, and it means any gap in
the protocol will now be felt here first, before it reaches anyone else's
project.

## 2026-07-07 to 2026-07-08 — A single review session, sixteen versions

Over one continuous working session the project moved from v1.16.0 to
v1.30.0 — fifteen releases in a row. This wasn't fifteen separate pieces of
work so much as one focused push to close gaps found during a hard look at
the whole system: guardrails were tightened, the rule for who is allowed to
merge what became something a project can delegate rather than a fixed
default, and the agent roster grew to cover architecture decisions, red-team
advice, day-2 operations, and analytics — roles the original lineup didn't
have. Commands were renamed to single words to make them easier to reach
for. An owner channel was added so a human can approve or reject a gate
from Slack with a tap, instead of needing a terminal open — including a
"loop mode" for longer unattended runs and a portfolio registry so one
owner running several projects gets one place to look instead of many.

What went right: the session used the project's own eval suite to check its
work as it went, and it finished at 8 out of 8 passing scenarios — the
protocol grading itself and coming back clean. What was imperfect: several
of these fifteen versions were small follow-up fixes to the version just
before them (a YAML-formatting bug in frontmatter, a Slack scope list that
was wrong, an `/adopt` calibration issue) — a reminder that shipping fast
in a single sitting still produces a trail of small corrections, and that
the corrections are worth recording rather than squashing away. The lesson
carried forward: treat a big review session as a release train, not one
release, and let the changelog show the real shape of that work, warts
included.

## 2026-07-03 — Founding buildout

The project's first working day. Starting from a v1.0.0 "Venture Workflow
plugin," the core lifecycle took shape fast: specialist agents for backend,
frontend, and security work; a researcher agent for the earliest idea-
validation phase; a designer agent and an autonomous mode; a devops agent
and a `/release` command; a planner agent and the first version of mission-
level execution (originally called "effort," renamed to "mission" the same
day once the naming didn't sit right). By the end of the day the project
had tier-1 deterministic linting wired into CI, a marketing agent covering
go-to-market at the launch and operate stages, a reviewer scorecard with
adversarial multi-vote review for high-stakes decisions, a real tier-2 eval
suite driven by an LLM judge against fixture repos, a business agent for
pricing and unit economics, and `/adopt` — the command that lets an
existing project join the workflow instead of only greenfield ones. This is
also the day the project settled its own name (agentic-workflow, not
"plugin"; "protocol," not "skill") and did a consistency pass to make sure
the rulebook it was asking other projects to follow was internally
consistent itself.
