"""Runs on a free Kaggle GPU: turns each scene image into a short animated clip with LTX-Video.

The launcher (src/kaggleMotion.js) replaces the JOB placeholder with the scenes
(base64 images + prompts) and settings, pushes this script as a private Kaggle
kernel, then downloads clip_<i>.mp4 files from /kaggle/working.
"""
import base64
import io
import json
import os
import subprocess
import sys
import time
import traceback

JOB = json.loads(r'''__JOB_JSON__''')
OUT = "/kaggle/working"


def log(msg):
    print(f"[motion] {time.strftime('%H:%M:%S')} {msg}", flush=True)


def install():
    log("Installing diffusers")
    subprocess.run(
        [sys.executable, "-m", "pip", "install", "-q", "-U",
         "diffusers", "transformers", "accelerate", "sentencepiece", "imageio", "imageio-ffmpeg"],
        check=True,
    )


def load_pipeline(dtype):
    import torch
    from diffusers import LTXImageToVideoPipeline

    log(f"Loading {JOB['model']} as {dtype}")
    pipe = LTXImageToVideoPipeline.from_pretrained(JOB["model"], torch_dtype=dtype)
    # Keeps only the active part on the GPU so the large text encoder fits in 16 GB
    pipe.enable_model_cpu_offload()
    pipe.vae.enable_tiling()
    return pipe


def looks_broken(frames):
    """Catch black or NaN output (a known risk when running in half precision)."""
    import numpy as np

    arr = np.asarray(frames[len(frames) // 2]).astype("float32")
    return not np.isfinite(arr).all() or arr.std() < 2.0


def generate(pipe, scene, index):
    import torch
    from PIL import Image
    from diffusers.utils import export_to_video

    image = Image.open(io.BytesIO(base64.b64decode(scene["image_b64"]))).convert("RGB")
    image = image.resize((JOB["width"], JOB["height"]))
    generator = torch.Generator(device="cpu").manual_seed(JOB["seed"] + index)
    result = pipe(
        image=image,
        prompt=scene["prompt"],
        negative_prompt=JOB["negative_prompt"],
        width=JOB["width"],
        height=JOB["height"],
        num_frames=JOB["num_frames"],
        num_inference_steps=JOB["steps"],
        guidance_scale=JOB["guidance"],
        generator=generator,
    )
    frames = result.frames[0]
    if looks_broken(frames):
        raise RuntimeError("generated frames look black or invalid")
    path = os.path.join(OUT, f"clip_{index}.mp4")
    export_to_video(frames, path, fps=JOB["fps"])
    return path


def main():
    import torch

    install()
    log(f"GPU: {torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'none'}")
    if not torch.cuda.is_available():
        raise SystemExit("No GPU in this session. Enable GPU / verify phone on Kaggle.")

    # Try bfloat16 first (most stable for LTX), then float16 if the GPU cannot run it
    dtypes = [torch.bfloat16, torch.float16]
    pipe, dtype_index = None, 0
    results = {}
    for i, scene in enumerate(JOB["scenes"]):
        for attempt in range(len(dtypes) - dtype_index):
            try:
                if pipe is None:
                    pipe = load_pipeline(dtypes[dtype_index])
                started = time.time()
                path = generate(pipe, scene, i)
                log(f"clip {i + 1}/{len(JOB['scenes'])} done in {time.time() - started:.0f}s")
                results[i] = os.path.basename(path)
                break
            except Exception as e:
                log(f"clip {i + 1} failed with {dtypes[dtype_index]}: {e}")
                traceback.print_exc()
                if dtype_index + 1 < len(dtypes):
                    dtype_index += 1
                    pipe = None
                    torch.cuda.empty_cache()
                else:
                    break
    with open(os.path.join(OUT, "motion_result.json"), "w") as fh:
        json.dump({"clips": results}, fh)
    log(f"Finished: {len(results)}/{len(JOB['scenes'])} clips")


main()
