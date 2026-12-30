# A robbery protects whoever lost money, and a fine always costs something

`/rob` is `rob.command.ts`; the odds and lines are in `robbery.util.ts`, and `ECONOMY` holds the numbers.

- **The protection is set by the update that takes the money** (`protect` on `sendMoney`), and that update matches only
  somebody unprotected. A check before it would let two robbers through at once. The command reads it first only to say
  how long is left.
- **Only losing money protects.** A padlock, a pet that stopped everything and a failed try do not.
- **A lost race costs nothing.** `releaseCooldown` hands the wait back, and `breakPadlock` spares the padlock of somebody
  protected.
- **A fine is a share of the wallet, at least 250, and is taken from the bank when the wallet is short** (`takeFine`).
  Before that, banking everything first made robbing free. It takes what there is and never goes below zero.
- **Only the three outcomes that already had a fine have the minimum.** Slipping up and dropping the wallet stay free.
- **A retired job stays in `JOBS`** with `retired`, since `/work` looks up the pay of whoever still has it there. The shop and
  the guide leave it out.
