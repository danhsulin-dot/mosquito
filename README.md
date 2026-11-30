# Mosquito

An interactive web experience and experimental film.

The website source, videos, audio, and local Three.js dependencies are in `dist/`.
No build step or package installation is required.

## Preview locally

Run `python -m http.server 8000 --directory dist` and open `http://localhost:8000/`.
Serve the files over HTTP so browser modules and media can load.

## Publish

The GitHub Actions workflow publishes `dist/` to GitHub Pages on a push to `main`.
In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**.

The homepage links to the interactive experience at `experience.html` and the film on YouTube.
To make further changes, edit the source files in `dist/` and push to `main`.

## Included dependencies

Three.js is included locally under `dist/vendor/three-r170/`; its license is retained there.
No additional license is granted to the artwork or media by this repository.
