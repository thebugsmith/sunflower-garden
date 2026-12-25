# Sunflower Garden

`dist/index.html` is the whole site. Upload that one file to any static host.

    npm install
    npm run build      # type-checks, then writes dist/index.html

| Path | Role |
| --- | --- |
| `src/config.ts` | Flower counts, intro cue sheet, loop length, quality tiers |
| `src/shaders/common.ts` | Plant math shared by every vertex shader |
| `src/shaders/flora.ts`, `spirit.ts` | Plants; butterfly, stardust, motes |
| `src/shaders/ascii.ts`, `src/glyphs.ts` | Glyph matching, bloom, the stroke font |
| `src/director.ts` | Camera |
| `src/music.ts` | Generative score |

Keys: `m` sound, `r` replay or skip, `g` glyph size, `h` hide controls, space pause, arrows turn, `+` `-` zoom.

Music starts on; the first touch or keypress unlocks the audio context. Glyphs render small by default (`g` cycles sizes).

On touch screens the butterfly follows your finger and leaves sparkles; lifting or tapping sends it to that spot.

Console: `garden.at(40)` draws the moment 40 s in; `garden.play()` resumes.
