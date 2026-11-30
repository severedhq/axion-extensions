#!/usr/bin/env python3
"""One way to list an Axion unit's devices and parameters as JSON.

An example client, not the required tool: anything that can open a WebSocket
and send two messages (references/control-plane.md) does the same job.

Read-only: asks the unit's control plane for `device_list` and disconnects.
Nothing on the unit changes. Standard library only; Python 3.8 or newer.

    python3 device-list-client.py                      # all devices -> ./axion-devices.json
    python3 device-list-client.py --host 192.168.1.40  # a unit that is not axion.local
    python3 device-list-client.py --find "verb"        # only devices whose name or id match
    python3 device-list-client.py --out devices.json
"""
import argparse
import base64
import json
import os
import socket
import struct
import sys
from datetime import datetime, timezone

# Broadcasts the unit sends unasked (meters, parameter changes); everything
# else answers a request, in order.
BROADCASTS = {"rta_snapshot", "meter_frame", "tuner_snapshot", "param_state_changed", "param_changed"}


class ControlPlane:
    """The smallest WebSocket client that can ask the unit one question."""

    def __init__(self, host, port, timeout=8.0):
        self.sock = socket.create_connection((host, port), timeout=timeout)
        self.buffer = b""
        key = base64.b64encode(os.urandom(16)).decode()
        request = (
            f"GET / HTTP/1.1\r\nHost: {host}:{port}\r\nUpgrade: websocket\r\n"
            f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(request.encode())
        head = b""
        while b"\r\n\r\n" not in head:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise ConnectionError("the unit closed the connection during the handshake")
            head += chunk
        status, _, rest = head.partition(b"\r\n\r\n")
        if b" 101 " not in status.split(b"\r\n")[0]:
            raise ConnectionError("the unit did not accept a WebSocket connection: " + status.split(b"\r\n")[0].decode(errors="replace"))
        self.buffer = rest

    def _read_exact(self, n):
        while len(self.buffer) < n:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise ConnectionError("the unit closed the connection")
            self.buffer += chunk
        data, self.buffer = self.buffer[:n], self.buffer[n:]
        return data

    def send_text(self, text):
        payload = text.encode()
        header = bytes([0x81])  # FIN + text
        n = len(payload)
        if n < 126:
            header += bytes([0x80 | n])
        elif n < 65536:
            header += bytes([0x80 | 126]) + struct.pack(">H", n)
        else:
            header += bytes([0x80 | 127]) + struct.pack(">Q", n)
        mask = os.urandom(4)
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        self.sock.sendall(header + mask + masked)

    def receive_text(self):
        """One complete text message, reassembled from fragments; pings answered."""
        message = b""
        while True:
            b0, b1 = self._read_exact(2)
            fin, opcode = b0 & 0x80, b0 & 0x0F
            masked, n = b1 & 0x80, b1 & 0x7F
            if n == 126:
                n = struct.unpack(">H", self._read_exact(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self._read_exact(8))[0]
            mask = self._read_exact(4) if masked else None
            data = self._read_exact(n)
            if mask:
                data = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
            if opcode == 0x8:
                raise ConnectionError("the unit closed the connection")
            if opcode == 0x9:  # ping -> pong
                self.sock.sendall(bytes([0x8A, 0x80]) + b"\x00\x00\x00\x00")
                continue
            if opcode in (0x1, 0x0):
                message += data
                if fin:
                    return message.decode()
            # Binary and pong frames are ignored.

    def request(self, msg_type, payload=None):
        self.send_text(json.dumps({"version": 2, "timestamp": 0, "messages": [{"type": msg_type, "payload": payload or {}}]}))
        while True:
            try:
                envelope = json.loads(self.receive_text())
            except json.JSONDecodeError:
                continue
            for message in envelope.get("messages", []):
                if message.get("type") in BROADCASTS:
                    continue
                if message.get("type") == "error":
                    raise RuntimeError(json.dumps(message.get("payload")))
                return message

    def close(self):
        try:
            self.sock.sendall(bytes([0x88, 0x80]) + b"\x00\x00\x00\x00")
        except OSError:
            pass
        self.sock.close()


def main():
    parser = argparse.ArgumentParser(description="List an Axion unit's devices and parameters as JSON.")
    parser.add_argument("--host", default="axion.local")
    parser.add_argument("--port", type=int, default=9001)
    parser.add_argument("--find", help="only devices whose name or id contain this text")
    parser.add_argument("--out", default="axion-devices.json")
    args = parser.parse_args()

    try:
        unit = ControlPlane(args.host, args.port)
    except (OSError, ConnectionError) as error:
        print(f"Could not connect to ws://{args.host}:{args.port}: {error}", file=sys.stderr)
        print(f"Check the unit is on, awake and on this network (try: ping {args.host}).", file=sys.stderr)
        return 1
    try:
        unit.request("hello", {"client": "axion-device skill", "protocol": 1})
        reply = unit.request("device_list")
    except (OSError, ConnectionError, RuntimeError) as error:
        print(f"The unit did not answer device_list: {error}", file=sys.stderr)
        return 1
    finally:
        unit.close()

    payload = reply.get("payload", {})
    categories = payload.get("categories", payload if isinstance(payload, list) else [])
    devices = []
    for category in categories:
        for device in category.get("devices", []):
            devices.append({
                "id": device.get("id"),
                "displayName": device.get("displayName"),
                "category": device.get("category") or category.get("name"),
                "vendorName": device.get("vendorName"),
                "version": device.get("version"),
                "hasCustomUI": bool((device.get("customUI") or {}).get("enabled")),
                "presets": [p.get("presetName") or p.get("name") for p in device.get("presets", []) if p.get("presetName") or p.get("name")],
                "parameters": device.get("parameters", {}),
            })
    if args.find:
        needle = args.find.lower()
        devices = [d for d in devices if needle in (d["id"] or "").lower() or needle in (d["displayName"] or "").lower()]

    with open(args.out, "w", encoding="utf-8") as f:
        json.dump({"host": args.host, "fetchedAt": datetime.now(timezone.utc).isoformat(), "devices": devices}, f, indent=2)

    width = max([len(d["displayName"] or "") for d in devices] + [4])
    for d in devices:
        params = sum(1 for k in d["parameters"] if not k.startswith("device."))
        ui = ", has UI" if d["hasCustomUI"] else ""
        print(f"{(d['displayName'] or '').ljust(width)}  {d['id']}  ({d['category']}, {params} params{ui})")
    print(f"\n{len(devices)} device{'' if len(devices) == 1 else 's'} written to {args.out}")
    if args.find and not devices:
        print(f'Nothing matched "{args.find}". If the plugin was just copied to Content/Devices, give the unit a minute and run again.')
    return 0


if __name__ == "__main__":
    sys.exit(main())
