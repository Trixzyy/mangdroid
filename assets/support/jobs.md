---
id: jobs
title: Jobs and working
topic: community
keywords: job, jobs, work, career, programmer, doctor, task, bug, remedy, road, delivery driver, salary, pay
questions: How do I get a job? | What are the buttons under my shift? | How often can I change jobs? | How much does work pay? | How do I change my job?
commands: work, shop
related: earning-money, shop
---
`/work` pays out, then you wait {fact:cooldown.work} before working again.

### Getting a job
Open `/shop` and choose **Jobs**. Each job lists its pay and what it needs. Programmer and Doctor need a laptop from the shop first, and Doctor also needs 10 shifts worked in any job.

### On a shift
Your pay arrives at once. Three jobs also bring a small task with buttons, for a bit on top:
- **Delivery Driver:** choose a road. One always tips, one tips more or nothing, and one brings back bait.
- **Programmer:** find the line that is wrong. Get it right for 75% more.
- **Doctor:** match the remedy to the patient. Get it right for 10% more.

A task waits ten minutes. If you miss it, you only miss the extra. After 25 shifts in a job a second kind of task joins in, and 10, 25 and 50 shifts each earn a title.

You can take a new job once a day. What you have learned in the old one stays.

### Job levels
Every {fact:economy.jobShiftsPerLevel} shifts raise your job level by one, up to {fact:economy.jobLevelCap}. Each level adds 10% to your pay, and changing job keeps your level.

Without a job, `/work` finds you odd jobs paying {fact:economy.workMin} to {fact:economy.workMax}.

> **Tip:** `/economy stats` shows your current job.

The pay of every job and a worked example are in the [economy guide](/docs/economy-earning#jobs).
