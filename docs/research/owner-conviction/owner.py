"""Owner state for one subnet at one block: keys, stake, lock, pool. Accounts leave this module only as tags."""
import hashlib
import struct

from chain import rpc

DAY = 7200


def tag(acct):
    """8-character hash of an SS58 address. The only form an account is kept in."""
    return hashlib.sha256(acct.encode()).hexdigest()[:8] if acct else None


class Reader:
    def __init__(self, si, url):
        self.si, self.url = si, url

    def hash(self, block):
        return rpc(self.url, "chain_getBlockHash", [block])

    def q(self, item, params, h, pallet="SubtensorModule"):
        return self.si.query(pallet, item, params, block_hash=h).value

    def raw(self, items, h):
        """items: list of (pallet, item, params). One state_queryStorageAt call, raw SCALE bytes back."""
        keys = [self.si.create_storage_key(p, i, a).to_hex() for p, i, a in items]
        ch = dict(rpc(self.url, "state_queryStorageAt", [keys, h])[0]["changes"])
        return [bytes.fromhex(ch[k][2:]) if ch.get(k) else None for k in keys]

    def u64s(self, items, h):
        return [int.from_bytes(b[:8], "little") if b else 0 for b in self.raw(items, h)]

    def availability(self, coldkey, netuid, h):
        """(total, locked, available) rao for one coldkey on one subnet, or None if the API is absent."""
        res = self.availability_many([coldkey], h, [netuid])
        if res is None:
            return None
        return res.get(coldkey, {}).get(netuid, (0, 0, 0))

    def availability_many(self, coldkeys, h, netuids=None):
        """StakeInfoRuntimeApi.get_stake_availability_for_coldkeys -> {coldkey: {netuid: (total, locked, available)}}.
        None when the runtime API does not exist at this block."""
        arg = enc_compact(len(coldkeys)) + b"".join(bytes.fromhex(self.si.ss58_decode(c)) for c in coldkeys)
        if netuids is None:
            arg += b"\x00"
        else:
            arg += b"\x01" + enc_compact(len(netuids)) + b"".join(struct.pack("<H", n) for n in netuids)
        try:
            out = rpc(self.url, "state_call",
                      ["StakeInfoRuntimeApi_get_stake_availability_for_coldkeys", "0x" + arg.hex(), h])
        except RuntimeError:
            return None
        d = Dec(bytes.fromhex(out[2:]))
        res = {}
        for _ in range(d.compact()):
            ck = self.si.ss58_encode(d.take(32).hex())
            inner = {}
            for _ in range(d.compact()):
                n = int.from_bytes(d.take(2), "little")
                inner[n] = (d.compact(), d.compact(), d.compact())
            res[ck] = inner
        return res

    def locks(self, coldkey, netuid, h):
        """Lock rows (hotkey tag, locked_mass, conviction, last_update) for a coldkey on a subnet."""
        rows = []
        for k, v in self.si.query_map("SubtensorModule", "Lock", [coldkey, netuid], block_hash=h):
            kk = k if isinstance(k, (list, tuple)) else [k]
            hk = kk[-1].value
            val = v.value
            rows.append({"hotkey": tag(hk), "hk_raw": hk, "locked": val["locked_mass"],
                         "conviction": conv(val["conviction"]), "last_update": val["last_update"]})
        return rows


def conv(c):
    bits = c["bits"] if isinstance(c, dict) else c
    return bits / 2**64


def price(tao, alpha_in, quote_parts):
    """Spot price in TAO per alpha: (wb / wq) * y / x, weights in parts of 10^18."""
    if not alpha_in:
        return None
    wq = quote_parts / 1e18 if quote_parts else 0.5
    return (1 - wq) / wq * tao / alpha_in


def enc_compact(n):
    if n < 1 << 6:
        return bytes([n << 2])
    if n < 1 << 14:
        return ((n << 2) | 1).to_bytes(2, "little")
    if n < 1 << 30:
        return ((n << 2) | 2).to_bytes(4, "little")
    b = n.to_bytes((n.bit_length() + 7) // 8, "little")
    return bytes([((len(b) - 4) << 2) | 3]) + b


class Dec:
    def __init__(self, b):
        self.b, self.i = b, 0

    def take(self, n):
        v = self.b[self.i:self.i + n]
        self.i += n
        return v

    def compact(self):
        b, i = self.b, self.i
        m = b[i] & 3
        if m == 0:
            v, n = b[i] >> 2, 1
        elif m == 1:
            v, n = int.from_bytes(b[i:i + 2], "little") >> 2, 2
        elif m == 2:
            v, n = int.from_bytes(b[i:i + 4], "little") >> 2, 4
        else:
            ln = (b[i] >> 2) + 4
            v, n = int.from_bytes(b[i + 1:i + 1 + ln], "little"), 1 + ln
        self.i += n
        return v
