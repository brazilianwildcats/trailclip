"""Store the weights of an ONNX model in 8 bits, for a download a quarter the size.

    python tools/shrink_model.py end2end.onnx model/rtmpose-m-ap10k.onnx

Every large weight becomes whole numbers from -127 to 127 and one scale per
output channel, which the model turns back into 32-bit floats while it loads: it
computes as before. Needs numpy only; the file is read as plain protobuf.

The input is RTMPose-m for animals (AP-10K, 256x256) from MMPose, Apache 2.0:
https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose
"""

import sys

import numpy as np

FLOAT, INT8 = 1, 3
LARGE = 1024  # values; smaller weights stay as they are


def varint(n):
    out = bytearray()
    while n > 127:
        out.append(n & 127 | 128)
        n >>= 7
    out.append(n)
    return bytes(out)


def read_varint(data, at):
    value = shift = 0
    while True:
        byte = data[at]
        value |= (byte & 127) << shift
        at, shift = at + 1, shift + 7
        if byte < 128:
            return value, at


def fields(data):
    """[(number, wire type, value, the field's own bytes)] of a protobuf message."""
    at, out = 0, []
    while at < len(data):
        start = at
        key, at = read_varint(data, at)
        number, kind = key >> 3, key & 7
        if kind == 0:
            value, at = read_varint(data, at)
        else:
            size, at = {1: (8, at), 5: (4, at)}.get(kind) or read_varint(data, at)
            value, at = data[at:at + size], at + size
        out.append((number, kind, value, data[start:at]))
    return out


def number(n, value):
    return varint(n << 3) + varint(value)


def text(n, value):
    value = value.encode() if isinstance(value, str) else value
    return varint(n << 3 | 2) + varint(len(value)) + value


def tensor(name, kind, values):
    return text(5, b"".join(number(1, d) for d in values.shape) + number(2, kind) + text(8, name) + text(9, values.tobytes()))


def node(op, inputs, output, attributes=b""):
    return text(1, b"".join(text(1, i) for i in inputs) + text(2, output) + text(3, output + "/" + op) + text(4, op) + attributes)


def shrink(graph):
    restoring, rest = [], []
    for n, _, value, raw in fields(graph):
        if n == 5:
            parts = fields(value)
            dims = [d for k, wire, v, _ in parts if k == 1 for d in ([v] if wire == 0 else unpack(v))]
            kind = next(v for k, _, v, _ in parts if k == 2)
            name = next(v for k, _, v, _ in parts if k == 8).decode()
            data = next((v for k, _, v, _ in parts if k == 9), None)
            if kind == FLOAT and data and len(dims) > 1 and np.prod(dims) >= LARGE:
                weights = np.frombuffer(data, np.float32).reshape(dims)
                channel = 0 if len(dims) > 2 else 1  # of a convolution, of a matrix
                scale = np.abs(weights).max(tuple(a for a in range(len(dims)) if a != channel), keepdims=True) / 127
                scale = np.where(scale == 0, 1, scale).astype(np.float32)
                rest += [tensor(name + "/8", INT8, np.round(weights / scale).astype(np.int8)), tensor(name + "/scale", FLOAT, scale)]
                to_float = text(5, text(1, "to") + number(3, FLOAT) + number(20, 2))
                restoring += [node("Cast", [name + "/8"], name + "/float", to_float), node("Mul", [name + "/float", name + "/scale"], name)]
                continue
        rest.append(raw)
    return b"".join(restoring + rest)  # nodes have to come before those that use them


def unpack(data):
    at, out = 0, []
    while at < len(data):
        value, at = read_varint(data, at)
        out.append(value)
    return out


if __name__ == "__main__":
    source, target = sys.argv[1:]
    with open(source, "rb") as f:
        model = f.read()
    small = b"".join(text(7, shrink(value)) if n == 7 else raw for n, _, value, raw in fields(model))
    with open(target, "wb") as f:
        f.write(small)
    print(f"{len(model) / 1e6:.1f} MB -> {len(small) / 1e6:.1f} MB")
