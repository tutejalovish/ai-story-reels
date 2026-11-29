"""Offline Hindi TTS with Kokoro (optional provider). pip install kokoro-onnx soundfile"""
import argparse
import os

import soundfile as sf
from kokoro_onnx import Kokoro

parser = argparse.ArgumentParser()
parser.add_argument("--model-dir", required=True)
parser.add_argument("--voice", default="hm_omega")
parser.add_argument("--out", required=True)
parser.add_argument("--text", required=True)
args = parser.parse_args()

kokoro = Kokoro(os.path.join(args.model_dir, "kokoro-v1.0.onnx"), os.path.join(args.model_dir, "voices-v1.0.bin"))
samples, rate = kokoro.create(args.text, voice=args.voice, speed=1.0, lang="hi")
sf.write(args.out, samples, rate)
