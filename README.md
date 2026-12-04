# Mosquito

An interactive web experience and experimental film.

The website source, videos, audio, and local Three.js dependencies are in `dist/`.
No build step or package installation is required.

## Preview locally

Run `python -m http.server 8000 --directory dist` and open `http://localhost:8000/`.
Serve the files over HTTP so scripts and media can load.

## Publish

The GitHub Actions workflow publishes `dist/` to GitHub Pages on a push to `main`.
In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**.

The homepage links to the interactive experience at `experience.html` and the film on YouTube.
To make further changes, edit the source files in `dist/` and push to `main`.

The small-ball scene loads the same-origin `dist/maze-engine.js` bundle, with
automatic retries. After changing any `dist/maze-*.js` factory, regenerate it
with `python scripts/build-maze-engine.py` before publishing. This build uses
only Python's standard library; the existing bundle is ready to serve.

Videos stream using native HTTP byte ranges. Web versions retain the original
1080p frame size, timing and AAC soundtrack, with lighter 720p alternatives for
slow connections. The source films are retained separately. Complete-file
loading is a final fallback for hosts without range support. The introductory
music has AAC and PCM WAV sources.

## Included dependencies

Three.js is included locally under `dist/vendor/three-r170/`; its license is retained there.
No additional license is granted to the artwork or media by this repository.
