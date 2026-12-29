# The Server Project: simulation results

Made by `npm run sim:project`. How the made-up members play is in [economy-simulation.md](economy-simulation.md); how
they give is **assumed** and written in `ATTITUDES`. Only the medium server's play was ever measured, over ten days in
December 2026. The other sizes are the same kinds of people in other numbers. A project opens on day 60.

## Three ways to price a stage

Days until the first project is finished in the middle server, and how many servers finish one in 120 days.

| Server              | Members           | Fixed prices   | By savings     | By pace        |
| ------------------- | ----------------- | -------------- | -------------- | -------------- |
| Tiny, 4 who play    | Few care          | over 120 (0%)  | over 120 (0%)  | over 120 (28%) |
| Tiny, 4 who play    | Some care         | over 120 (0%)  | over 120 (0%)  | 113 (62%)      |
| Tiny, 4 who play    | Many care         | over 120 (0%)  | over 120 (0%)  | 64 (98%)       |
| Tiny, 4 who play    | Fades fast        | over 120 (0%)  | over 120 (0%)  | 71 (57%)       |
| Tiny, 4 who play    | Big one-off gifts | over 120 (0%)  | over 120 (0%)  | 78 (97%)       |
| Small, 6 who play   | Few care          | over 120 (0%)  | over 120 (0%)  | over 120 (48%) |
| Small, 6 who play   | Some care         | over 120 (7%)  | over 120 (12%) | 64 (88%)       |
| Small, 6 who play   | Many care         | over 120 (35%) | over 120 (50%) | 50 (100%)      |
| Small, 6 who play   | Fades fast        | over 120 (0%)  | over 120 (3%)  | 64 (87%)       |
| Small, 6 who play   | Big one-off gifts | over 120 (7%)  | over 120 (7%)  | 64 (97%)       |
| Medium, 39 who play | Few care          | over 120 (18%) | over 120 (0%)  | 64 (98%)       |
| Medium, 39 who play | Some care         | 51 (88%)       | over 120 (43%) | 34 (100%)      |
| Medium, 39 who play | Many care         | 33 (100%)      | 34 (100%)      | 34 (100%)      |
| Medium, 39 who play | Fades fast        | over 120 (45%) | over 120 (5%)  | 43 (100%)      |
| Medium, 39 who play | Big one-off gifts | 42 (65%)       | 47 (55%)       | 36 (100%)      |
| Large, 195 who play | Few care          | 61 (90%)       | over 120 (0%)  | 35 (100%)      |
| Large, 195 who play | Some care         | 34 (100%)      | 112 (90%)      | 34 (100%)      |
| Large, 195 who play | Many care         | 30 (100%)      | 34 (100%)      | 33 (100%)      |
| Large, 195 who play | Fades fast        | 33 (100%)      | over 120 (0%)  | 36 (100%)      |
| Large, 195 who play | Big one-off gifts | 29 (100%)      | 30 (100%)      | 29 (100%)      |

## The proposed prices, with today's rules

Fast and slow are the quickest and slowest tenth. "Total wealth" sets each server against itself without a project.

| Server              | Members           | Days, fast / middle / slow | Done in 120 days | Mesos, first project | Givers | Most from one | Given, of new money | Total wealth after 120 days |
| ------------------- | ----------------- | -------------------------- | ---------------- | -------------------- | ------ | ------------- | ------------------- | --------------------------- |
| Tiny, 4 who play    | Few care          | 78 / over 120 / over 120   | 28%              | 2,856                | 1      | 100%          | 0.0%                | -0.0%                       |
| Tiny, 4 who play    | Some care         | 71 / 113 / over 120        | 62%              | 3,857                | 2      | 95%           | 0.1%                | -0.1%                       |
| Tiny, 4 who play    | Many care         | 56 / 64 / 99               | 98%              | 6,654                | 3      | 84%           | 0.4%                | -0.5%                       |
| Tiny, 4 who play    | Fades fast        | 64 / 71 / over 120         | 57%              | 7,365                | 3      | 97%           | 0.2%                | -0.2%                       |
| Tiny, 4 who play    | Big one-off gifts | 57 / 78 / 113              | 97%              | 3,180                | 1      | 100%          | 0.3%                | -0.4%                       |
| Small, 6 who play   | Few care          | 71 / over 120 / over 120   | 48%              | 3,607                | 1      | 100%          | 0.0%                | -0.0%                       |
| Small, 6 who play   | Some care         | 43 / 64 / over 120         | 88%              | 7,207                | 3      | 93%           | 0.1%                | -0.1%                       |
| Small, 6 who play   | Many care         | 34 / 50 / 64               | 100%             | 20,684               | 4      | 58%           | 1.8%                | -0.9%                       |
| Small, 6 who play   | Fades fast        | 50 / 64 / over 120         | 87%              | 8,716                | 3      | 88%           | 0.1%                | -0.1%                       |
| Small, 6 who play   | Big one-off gifts | 48 / 64 / 106              | 97%              | 7,140                | 1      | 100%          | 0.1%                | -0.1%                       |
| Medium, 39 who play | Few care          | 35 / 64 / 99               | 98%              | 11,594               | 7      | 35%           | 0.0%                | -0.0%                       |
| Medium, 39 who play | Some care         | 33 / 34 / 41               | 100%             | 156,000              | 14     | 25%           | 1.7%                | -2.3%                       |
| Medium, 39 who play | Many care         | 33 / 34 / 36               | 100%             | 525,000              | 25     | 18%           | 9.5%                | -13.6%                      |
| Medium, 39 who play | Fades fast        | 36 / 43 / 44               | 100%             | 281,740              | 18     | 24%           | 0.7%                | -1.4%                       |
| Medium, 39 who play | Big one-off gifts | 32 / 36 / 50               | 100%             | 292,000              | 8      | 25%           | 4.9%                | -2.5%                       |
| Large, 195 who play | Few care          | 33 / 35 / 42               | 100%             | 135,000              | 40     | 14%           | 0.3%                | -0.3%                       |
| Large, 195 who play | Some care         | 33 / 34 / 35               | 100%             | 560,000              | 68     | 9%            | 2.0%                | -2.8%                       |
| Large, 195 who play | Many care         | 30 / 33 / 34               | 100%             | 1,210,000            | 104    | 6%            | 8.3%                | -12.4%                      |
| Large, 195 who play | Fades fast        | 35 / 36 / 36               | 100%             | 719,994              | 88     | 9%            | 0.5%                | -1.1%                       |
| Large, 195 who play | Big one-off gifts | 29 / 29 / 31               | 100%             | 1,210,000            | 18     | 23%           | 14.2%               | -20.9%                      |

## Medium server, once the approved rules and launch features are in

| Server              | Members           | Days, fast / middle / slow | Done in 120 days | Mesos, first project | Givers | Most from one | Given, of new money | Total wealth after 120 days |
| ------------------- | ----------------- | -------------------------- | ---------------- | -------------------- | ------ | ------------- | ------------------- | --------------------------- |
| Medium, 39 who play | Few care          | 35 / 64 / 99               | 98%              | 10,750               | 7      | 34%           | 0.0%                | -0.0%                       |
| Medium, 39 who play | Some care         | 33 / 35 / 41               | 100%             | 156,000              | 14     | 25%           | 1.9%                | -2.7%                       |
| Medium, 39 who play | Many care         | 33 / 34 / 36               | 100%             | 560,000              | 25     | 18%           | 9.4%                | -14.5%                      |
| Medium, 39 who play | Fades fast        | 36 / 43 / 50               | 100%             | 278,902              | 18     | 24%           | 0.7%                | -1.6%                       |
| Medium, 39 who play | Big one-off gifts | 31 / 36 / 50               | 100%             | 292,000              | 8      | 26%           | 5.0%                | -5.4%                       |

## Medium server, opened the day after a reset

| Server              | Members           | Days, fast / middle / slow | Done in 120 days | Mesos, first project | Givers | Most from one | Given, of new money | Total wealth after 120 days |
| ------------------- | ----------------- | -------------------------- | ---------------- | -------------------- | ------ | ------------- | ------------------- | --------------------------- |
| Medium, 39 who play | Few care          | 46 / 71 / 106              | 98%              | 5,101                | 7      | 38%           | 0.0%                | -0.1%                       |
| Medium, 39 who play | Some care         | 34 / 41 / 46               | 100%             | 55,878               | 14     | 25%           | 1.4%                | -3.0%                       |
| Medium, 39 who play | Many care         | 33 / 34 / 35               | 100%             | 182,000              | 26     | 18%           | 8.2%                | -18.4%                      |
| Medium, 39 who play | Fades fast        | 36 / 36 / 50               | 100%             | 66,048               | 18     | 23%           | 0.4%                | -2.0%                       |
| Medium, 39 who play | Big one-off gifts | 32 / 40 / 57               | 100%             | 52,800               | 9      | 25%           | 4.2%                | -6.2%                       |
