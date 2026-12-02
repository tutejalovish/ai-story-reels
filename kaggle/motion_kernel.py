"""Runs on a free Kaggle GPU: turns each scene image into a short animated clip with LTX-Video.

The launcher (src/kaggleMotion.js) replaces the JOB placeholder with the scenes
(base64 images + prompts) and settings, pushes this script as a private Kaggle
kernel, then downloads clip_<i>.mp4 files from /kaggle/working.
"""
import base64
import gc
import io
import json
import os

# Must be set before torch is imported: reduces fragmentation on the 16 GB Kaggle GPU
os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")
import subprocess
import sys
import threading
import time
import traceback

JOB = json.loads(r'''__JOB_JSON__''')
OUT = "/kaggle/working"
T0 = time.time()
RESULTS = {}


def write_result():
    with open(os.path.join(OUT, "motion_result.json"), "w") as fh:
        json.dump({"clips": RESULTS, "elapsed_s": round(time.time() - T0)}, fh)


def watchdog():
    """Hard stop: a slow clip must never keep the kernel running past the launcher's wait."""
    time.sleep(JOB["hard_limit_s"])
    print(f"[motion] hard time limit reached after {time.time() - T0:.0f}s, exiting with {len(RESULTS)} clips", flush=True)
    write_result()
    os._exit(0)


def log(msg):
    print(f"[motion] {time.strftime('%H:%M:%S')} {msg}", flush=True)


def install():
    log("Installing diffusers")
    subprocess.run(
        # No -U on transformers/accelerate: upgrading them can pull a new torch build
        [sys.executable, "-m", "pip", "install", "-q",
         "diffusers>=0.35", "transformers", "accelerate", "sentencepiece", "ftfy", "imageio", "imageio-ffmpeg"],
        check=True,
    )


def load_pipeline(dtype):
    import torch

    log(f"Loading {JOB['model']} as {dtype}")
    if JOB.get("engine") == "wan":
        # Wan 2.2 TI2V 5B: image-to-video with real character motion; its VAE stays in float32
        from diffusers import AutoencoderKLWan, WanImageToVideoPipeline

        # The pipeline runs fully in float16 to fit the T4 and returns latents; a separate float32
        # VAE (kept on the CPU until needed) decodes them, because float16 decoding gives black frames
        vae = AutoencoderKLWan.from_pretrained(JOB["model"], subfolder="vae", torch_dtype=dtype)
        global DECODER
        DECODER = AutoencoderKLWan.from_pretrained(JOB["model"], subfolder="vae", torch_dtype=torch.float32)
        DECODER.enable_tiling()
        pipe = WanImageToVideoPipeline.from_pretrained(JOB["model"], vae=vae, torch_dtype=dtype)
        log(f"GPU memory before offload setup: {torch.cuda.memory_allocated() / 2**30:.1f} GB")
        pipe.enable_model_cpu_offload()
        if hasattr(pipe.vae, "enable_tiling"):
            try:
                pipe.vae.enable_tiling()
            except Exception:
                pass
        return pipe

    from diffusers import LTXImageToVideoPipeline

    pipe = LTXImageToVideoPipeline.from_pretrained(JOB["model"], torch_dtype=dtype)
    # Keeps only the active part on the GPU so the large text encoder fits in 16 GB
    pipe.enable_model_cpu_offload()
    pipe.vae.enable_tiling()
    return pipe


DECODER = None


def decode_wan(pipe, latents):
    import torch

    pipe.maybe_free_model_hooks()
    torch.cuda.empty_cache()
    vae = DECODER.to("cuda")
    try:
        lat = latents.to("cuda", torch.float32)
        mean = torch.tensor(vae.config.latents_mean).view(1, vae.config.z_dim, 1, 1, 1).to(lat)
        inv_std = 1.0 / torch.tensor(vae.config.latents_std).view(1, vae.config.z_dim, 1, 1, 1).to(lat)
        lat = lat / inv_std + mean
        with torch.no_grad():
            video = vae.decode(lat, return_dict=False)[0]
        return pipe.video_processor.postprocess_video(video, output_type="pil")[0]
    finally:
        DECODER.to("cpu")
        torch.cuda.empty_cache()


def looks_broken(frames):
    """Catch black or NaN output (a known risk when running in half precision)."""
    import numpy as np

    arr = np.asarray(frames[len(frames) // 2]).astype("float32")
    return not np.isfinite(arr).all() or arr.std() < 2.0


# Quality ladder: if the GPU runs out of memory, step down to a smaller clip
def ladder():
    w, h, f = JOB["width"], JOB["height"], JOB["num_frames"]
    if JOB.get("engine") == "wan":
        steps = [(w, h, f), (w, h, 49), (384, 672, 49)]
    else:
        steps = [(w, h, f), (w, h, 97), (480, 832, 73), (416, 736, 49)]
    out = []
    for item in steps:
        if item not in out and item[2] <= f:
            out.append(item)
    return out


def free(pipe):
    import torch

    if pipe is not None:
        try:
            pipe.remove_all_hooks()
        except Exception:
            pass
        del pipe
    gc.collect()
    torch.cuda.empty_cache()


def generate(pipe, scene, index, size):
    import torch
    from PIL import Image
    from diffusers.utils import export_to_video

    width, height, num_frames = size
    image = Image.open(io.BytesIO(base64.b64decode(scene["image_b64"]))).convert("RGB")
    image = image.resize((width, height))
    generator = torch.Generator(device="cpu").manual_seed(JOB["seed"] + index)
    started = time.time()

    def progress(_pipe, step, _t, kwargs):
        if step == 0 or (step + 1) % 5 == 0:
            log(f"clip {index + 1}: step {step + 1}/{JOB['steps']} after {time.time() - started:.0f}s")
        return kwargs
    result = pipe(
        image=image,
        prompt=scene["prompt"],
        negative_prompt=JOB["negative_prompt"],
        width=width,
        height=height,
        num_frames=num_frames,
        num_inference_steps=JOB["steps"],
        guidance_scale=JOB["guidance"],
        generator=generator,
        callback_on_step_end=progress,
        **({"output_type": "latent"} if JOB.get("engine") == "wan" else {}),
    )
    if JOB.get("engine") == "wan":
        latents = result.frames
        log(f"clip {index + 1}: latents finite={bool(torch.isfinite(latents).all())}, decoding in float32")
        frames = decode_wan(pipe, latents)
    else:
        frames = result.frames[0]
    del result
    if looks_broken(frames):
        raise RuntimeError("generated frames look black or invalid")
    path = os.path.join(OUT, f"clip_{index}.mp4")
    export_to_video(frames, path, fps=JOB["fps"])
    return path


def main():
    threading.Thread(target=watchdog, daemon=True).start()
    install()
    log(f"Install done after {time.time() - T0:.0f}s")
    import torch

    log(f"GPU: {torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'none'}")
    if not torch.cuda.is_available():
        raise SystemExit("No GPU in this session. Enable GPU / verify phone on Kaggle.")

    # T4/P100 (compute < 8.0) have no fast bfloat16, which makes LTX many times slower there,
    # so start with float16 on those GPUs; broken (black/NaN) output falls back to bfloat16
    major, _ = torch.cuda.get_device_capability(0)
    dtypes = [torch.bfloat16, torch.float16] if major >= 8 else [torch.float16, torch.bfloat16]
    if JOB.get("engine") == "wan" and major < 8:
        dtypes = [torch.float16]
    log(f"Compute capability {major}.x, precision order: {dtypes}")
    started_all = time.time()
    sizes = ladder()
    dtype_i, size_i = 0, 0
    pipe = None
    results = RESULTS
    for i, scene in enumerate(JOB["scenes"]):
        # Stop starting new clips near the deadline so the kernel finishes and returns what it made
        if time.time() - started_all > JOB["deadline_s"]:
            log(f"Deadline reached, stopping after {len(results)} clips")
            break
        while True:
            try:
                if pipe is None:
                    pipe = load_pipeline(dtypes[dtype_i])
                    log(f"Pipeline ready after {time.time() - T0:.0f}s")
                started = time.time()
                path = generate(pipe, scene, i, sizes[size_i])
                log(f"clip {i + 1}/{len(JOB['scenes'])} done at {sizes[size_i]} in {time.time() - started:.0f}s")
                results[i] = os.path.basename(path)
                gc.collect()
                torch.cuda.empty_cache()
                break
            except torch.OutOfMemoryError as e:
                log(f"clip {i + 1}: out of GPU memory at {sizes[size_i]}: {str(e).splitlines()[0][:300]}")
                log(f"memory: allocated {torch.cuda.memory_allocated() / 2**30:.1f} GB, reserved {torch.cuda.memory_reserved() / 2**30:.1f} GB")
                # Start the next try from a clean GPU (LTX only: reloading Wan takes minutes)
                if JOB.get("engine") != "wan":
                    free(pipe)
                    pipe = None
                gc.collect()
                torch.cuda.empty_cache()
                if size_i + 1 < len(sizes):
                    size_i += 1
                    continue
                log(f"clip {i + 1}: skipped, smallest size still too large")
                break
            except Exception as e:
                log(f"clip {i + 1} failed with {dtypes[dtype_i]}: {e}")
                traceback.print_exc()
                free(pipe)
                pipe = None
                if dtype_i + 1 < len(dtypes):
                    dtype_i += 1
                    continue
                break
    write_result()
    log(f"Finished: {len(results)}/{len(JOB['scenes'])} clips")


main()
