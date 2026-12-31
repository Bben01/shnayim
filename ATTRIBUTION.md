# Attribution and licenses

## Torah text and smart-marks data

The Hebrew text displayed by this app is served at runtime by Sefaria from
*Miqra according to the Masorah* (MAM), prepared by Seth (Avi) Kadish from
material developed at [Hebrew Wikisource](https://he.wikisource.org/wiki/User:Dovi/Miqra_according_to_the_Masorah#beginning),
with major technical assistance from Erel Segal-Halevi and Benjamin Denckla.

The files in `data/marks-v1/` are a derivative of MAM, generated offline by
`tools/build-marks.mjs` from a pinned MAM-basics checkout
(`053cd9b6f5e83e39902bfe280f0887d824499680`): vocal-shewa (U+05C8) positions
from the official SDS implementation and the source-shaped shewa/dagesh
sidecar (distinctions based on [Al-Hatorah Mikraot Gedolot](https://mg.alhatorah.org)),
and the Sephardic qamats-variant readings, transferred onto the
MAM-for-Sefaria text of the same revision. MAM and these derivatives are
licensed under [CC-BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/);
the dataset in `data/marks-v1/` is distributed under the same license.
Changes made for this app: only the mark positions listed in the data files
were computed; the displayed text itself comes from Sefaria (see above).
The SDS implementation used to generate the data is GPL-3.0 (imported from
the pinned MAM-basics checkout by `tools/build-marks.mjs` only; no SDS code
is shipped in the app).

## Font

`fonts/TaameyD-Shnayim.woff2` is a derivative of Taamey D 1.2 (unmodified
`fonts/Taamey_D.woff2`, SHA-256
`34e415bd2a28d4d0d407aa2138a43a1a87d9519a6df39933ec05976051032b2c`), itself
derived from Taamey Frank CLM by Yoram Gnat, with marking logic by Ben
Denckla. The derivative only redraws sheva na U+05C8 (a sheva with larger
round dots), qamats qatan U+05C7 (the kamatz pronounced "o"; slightly wider
bar, longer tail, larger tip), the qamats part of hataf qamats U+05B3 (same
shape) and yetiv U+059A (a hollow triangle); see
`fonts/MODIFICATION.txt` and the build script `tools/build-bold-mudgash.py`.
It is licensed under GPL-2.0 with the font-embedding exception; see
`fonts/FONT-NOTICE.txt` and `fonts/GPL-2.0.txt`. Corresponding sources are
referenced in `fonts/SOURCE.txt` (upstream:
https://bdenckla.github.io/MAM-basics/font-sources/taamey-d-1.2/Taamey_D-1.2-sources.zip).

The app uses this font for Mikra with pronunciation marks both on and off.
