"""2.5D "living picture" motion from one still image, on a normal CPU.

A small depth model (Depth Anything V2, ONNX) estimates which parts of the picture are near
and far. The camera then moves slightly, and near parts move more than far parts, which gives
a 3D parallax effect while the picture stays as sharp as the original.

Usage: python parallax.py <image> <out.mp4> <seconds> <camera> [model.onnx]
camera: zoom_in | zoom_out | pan_left | pan_right
Without a model file, a simple depth guess is used (lower and brighter parts are nearer).
"""
import subprocess
import sys

import cv2
import numpy as np

W, H, FPS = 1080, 1920, 30


def estimate_depth(img, model_path):
    """Relative depth in 0..1, where 1 is nearest to the camera."""
    if model_path:
        try:
            import onnxruntime as ort

            sess = ort.InferenceSession(model_path, providers=["CPUExecutionProvider"])
            inp = sess.get_inputs()[0]
            size = 518
            x = cv2.resize(cv2.cvtColor(img, cv2.COLOR_BGR2RGB), (size, size), interpolation=cv2.INTER_CUBIC)
            x = (x.astype(np.float32) / 255.0 - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
            x = x.transpose(2, 0, 1)[None].astype(np.float32)
            d = sess.run(None, {inp.name: x})[0].squeeze().astype(np.float32)
            d = cv2.resize(d, (img.shape[1], img.shape[0]), interpolation=cv2.INTER_CUBIC)
            return normalize(d)
        except Exception as e:  # fall back to the simple guess below
            print(f"depth model failed, using a simple depth guess: {e}", file=sys.stderr)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
    rows = np.linspace(0.0, 1.0, img.shape[0], dtype=np.float32)[:, None]
    return normalize(0.7 * rows + 0.3 * cv2.GaussianBlur(gray, (0, 0), 25))


def normalize(d):
    lo, hi = np.percentile(d, 2), np.percentile(d, 98)
    d = np.clip((d - lo) / max(hi - lo, 1e-6), 0, 1)
    # Smooth edges between near and far so objects do not tear apart
    return cv2.GaussianBlur(d, (0, 0), 6)


def ease(t):
    return t * t * (3 - 2 * t)


def main():
    src, out, seconds, camera = sys.argv[1], sys.argv[2], float(sys.argv[3]), sys.argv[4]
    model = sys.argv[5] if len(sys.argv) > 5 else None
    img = cv2.imread(src, cv2.IMREAD_COLOR)
    img = cv2.resize(img, (W, H), interpolation=cv2.INTER_LANCZOS4)
    depth = estimate_depth(img, model)

    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    cx, cy = W / 2.0, H / 2.0
    frames = max(int(round(seconds * FPS)), 2)
    base = 1.07  # small overscan hides the edges that parallax reveals

    ff = subprocess.Popen(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}",
         "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
         "-pix_fmt", "yuv420p", out],
        stdin=subprocess.PIPE,
    )
    for n in range(frames):
        t = ease(n / (frames - 1))
        if camera == "zoom_out":
            zoom, sx, sy = 0.10 * (1 - t), 0.0, 0.0
        elif camera == "pan_left":
            zoom, sx, sy = 0.03, 28.0 * (1 - 2 * t), 0.0
        elif camera == "pan_right":
            zoom, sx, sy = 0.03, -28.0 * (1 - 2 * t), 0.0
        else:  # zoom_in
            zoom, sx, sy = 0.10 * t, 0.0, -10.0 * t
        # Near parts (depth 1) zoom and shift more than far parts (depth 0)
        scale = base * (1 + zoom * (0.35 + 0.65 * depth))
        map_x = cx + (xs - cx) / scale - sx * depth
        map_y = cy + (ys - cy) / scale - sy * depth
        frame = cv2.remap(img, map_x, map_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        ff.stdin.write(frame.tobytes())
    ff.stdin.close()
    if ff.wait() != 0:
        raise SystemExit("ffmpeg failed")


if __name__ == "__main__":
    main()
