"""Unwind price: the spot price of each subnet if every open buying long closed now, and if every open
short were bought back now, by the pool algebra of the lending pallet (v601).

Pool: y = SubnetTAO, x = SubnetAlphaIn, wq = SwapBalancer quote weight, wb = 1 - wq.
Price p = (wb / wq) * y / x.

Buying long close, expiry or default (buy_longs.rs:244-304, 466-553): sell the alpha whose sale pays L
(fee free), put L back, put the lifted alpha back. TAO is unchanged, alpha grows:
    x <- x * (y / (y - L)) ** (wq / wb) + a          (kept alpha capped at the collateral)
Short close, expiry or default (positions.rs:1019-1179, interest.rs header): buy q back, return it and L,
burn what the pool got above L + P. Alpha is unchanged, TAO grows:
    y <- y + L + min(c, P),  c = y * ((x / (x - q)) ** (wb / wq) - 1)
"""


def price(y, x, wq):
    return (1 - wq) / wq * y / x


def close_long(y, x, wq, L, a, coll):
    wb = 1 - wq
    if L >= y:
        return y, x + a + coll
    s = x * ((y / (y - L)) ** (wq / wb) - 1)
    return y, x + min(s, coll) + a


def close_short(y, x, wq, q, P, L):
    wb = 1 - wq
    c = y * ((x / (x - q)) ** (wb / wq) - 1) if q < x else float("inf")
    return y + L + min(c, P), x


def unwind(y, x, wq, longs, shorts, order="as_given"):
    """longs: list of (L, a, collateral); shorts: list of (q, P, L). Returns prices after longs only,
    shorts only, and longs then shorts."""
    yl, xl = y, x
    for L, a, coll in longs:
        yl, xl = close_long(yl, xl, wq, L, a, coll)
    ys, xs = y, x
    for q, P, L in shorts:
        ys, xs = close_short(ys, xs, wq, q, P, L)
    yb, xb = yl, xl
    for q, P, L in shorts:
        yb, xb = close_short(yb, xb, wq, q, P, L)
    return price(yl, xl, wq), price(ys, xs, wq), price(yb, xb, wq)


def long_joint(y, x, wq, longs):
    """All longs as one sale: the order-free form."""
    wb = 1 - wq
    L = sum(l for l, _, _ in longs)
    a = sum(a for _, a, _ in longs)
    if not longs:
        return price(y, x, wq)
    s = x * ((y / (y - L)) ** (wq / wb) - 1)
    return price(y, x + s + a, wq)
