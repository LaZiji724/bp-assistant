"""Distinguish new BP sessions without clearing on a transient missed frame."""
import secrets,time

class BPRound:
    def __init__(self):self.id=None;self.inactive_since=None
    def observe(self,active,now=None):
        now=time.monotonic() if now is None else now
        if active:
            if self.id is None or (self.inactive_since is not None and now-self.inactive_since>=15):self.id=secrets.token_hex(8)
            self.inactive_since=None
        elif self.inactive_since is None:self.inactive_since=now
        return self.id
