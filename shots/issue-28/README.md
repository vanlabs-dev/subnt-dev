# All subnets: before and after

Throwaway branch for [Bring All subnets onto the screener design](https://github.com/vanlabs-dev/subnt-dev/issues/28). Never merged.

Before is round 1's table at `a6dff18`; after is Lens at `4568a36` on `prototype/screener`. Block 9,780,255. Captured with device emulation (touch on tablet and phone). The three layouts compared are on `prototype/all-subnets-variants` (`95957c6`).

## Before

| View | Shot |
|---|---|
| Desktop 1600 | ![](before/1-desktop-1600.png) |
| Laptop 1280 | ![](before/2-laptop-1280.png) |
| Small laptop 1024 | ![](before/3-small-1024.png) |
| Tablet 820 | ![](before/4-tablet-820.png) |
| Phone 390, the All subnets list | ![](before/5-phone-all.png) |
| Phone 390, round 1's table by URL | ![](before/6-phone-table-by-url.png) |

## After

| View | Shot |
|---|---|
| Desktop 1600, Price | ![](after/1-desktop-1600.png) |
| Desktop 1600, scrolled: headers pinned | ![](after/1b-desktop-1600-scrolled.png) |
| Desktop 1600, Leverage, scrolled | ![](after/1c-desktop-leverage.png) |
| Laptop 1280, Owner (no data yet) | ![](after/2-laptop-1280.png) |
| Small laptop 1024 | ![](after/3-small-1024.png) |
| Tablet 820, no sideways scroll | ![](after/4-tablet-820.png) |
| Phone 390 | ![](after/5-phone-all.png) |
| Phone 390, Leverage, scrolled: pickers pinned | ![](after/5b-phone-scrolled.png) |
| Desktop 1600, subnet open | ![](after/6-desktop-subnet-open.png) |
| Phone 390, the list's link to the table | ![](after/7-phone-entry.png) |
| Worst case 1280: long names, both owner flags, red signals | ![](after/8-stress-1280.png) |
| Worst case 820 | ![](after/8b-stress-820.png) |
| Worst case phone 390 | ![](after/8c-stress-phone.png) |

Owner flags in the worst-case pass are set by `web/scripts/prototype_make_stress.py`; the real pass has no Owner free alpha high yet.
