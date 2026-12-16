# M6A measurements

Made by `tools/m6a-report.mjs` in 150.0.7871.125 (headless) from `dist/m6a-lab.html`. Every number comes from the lab's own canvases at real replay steps. **Estimates for review, not a photosensitivity certification and not a device benchmark.**

## Hazard integrity (1280 × 960)

Moments: l40-dense @ densest (step 256); l40-dense @ ship lost (step 117); d131-zap-dense @ superzap (step 80); d131-zap-dense @ densest (step 83); l8-zap @ densest (step 69); d135-plasma @ densest (step 26); d130-capture @ ship lost (step 77); three renderer ticks each. A line counts as intact when its own palette colour (within 8/255 per channel) is among the 3 × 3 pixels at its midpoint. Lines can be crossed by another game object drawn later, so no look reaches 100 %; Classic is the baseline. Local contrast: the line's colour against the brighter of the two points 5 pixels to each side, across the line (WCAG contrast formula; 21 = white on black). The 10th percentile shows the hardest cases.

| Look | Lines checked | Intact (own colour at the midpoint) | Local contrast, 10th percentile | Local contrast, median |
|---|---|---|---|---|
| classic | 957 | 98.5 % | 1.00 | 4.87 |
| redux | 957 | 90.3 % | 0.93 | 3.64 |
| A | 957 | 97.8 % | 1.00 | 4.91 |
| B | 957 | 97.8 % | 1.00 | 4.25 |
| C | 957 | 97.8 % | 1.00 | 5.25 |
| CA | 957 | 97.8 % | 1.00 | 5.25 |

## Temporal luminance (640 × 480, every 2nd tick = 30 frames a second)

Columns: mean relative luminance (median frame / brightest frame); bright area = share of the picture at L ≥ 0.5 (largest frame); changed area = largest share changing by 0.1 or more between frames; flash pairs = opposing changes over a quarter of the picture, and the most in any one second (WCAG 2.3.1 general-flash threshold: 3 a second).

| Sequence | Look | Mode | Mean (median / peak) | Largest bright area | Largest changed area | Flash pairs (max / s) |
|---|---|---|---|---|---|---|
| l1-early | classic | as is | 0.0023 / 0.0029 | 0.24 % | 0.5 % | 0 / 0 |
| l1-early | classic | reduced motion + no full-screen flashes | 0.0023 / 0.0029 | 0.24 % | 0.5 % | 0 / 0 |
| l1-early | redux | as is | 0.0035 / 0.0047 | 0.37 % | 0.8 % | 0 / 0 |
| l1-early | redux | reduced motion + no full-screen flashes | 0.0035 / 0.0047 | 0.37 % | 0.8 % | 0 / 0 |
| l1-early | A | as is | 0.0028 / 0.0039 | 0.30 % | 0.6 % | 0 / 0 |
| l1-early | A | gentle flashing | 0.0027 / 0.0036 | 0.29 % | 0.6 % | 0 / 0 |
| l1-early | A | reduced motion + no full-screen flashes | 0.0027 / 0.0035 | 0.30 % | 0.5 % | 0 / 0 |
| l1-early | B | as is | 0.0023 / 0.0032 | 0.29 % | 0.6 % | 0 / 0 |
| l1-early | B | gentle flashing | 0.0023 / 0.0032 | 0.29 % | 0.6 % | 0 / 0 |
| l1-early | B | reduced motion + no full-screen flashes | 0.0023 / 0.0032 | 0.29 % | 0.5 % | 0 / 0 |
| l1-early | C | as is | 0.0023 / 0.0032 | 0.29 % | 0.6 % | 0 / 0 |
| l1-early | C | gentle flashing | 0.0023 / 0.0032 | 0.29 % | 0.6 % | 0 / 0 |
| l1-early | C | reduced motion + no full-screen flashes | 0.0022 / 0.0031 | 0.29 % | 0.5 % | 0 / 0 |
| l1-early | CA | as is | 0.0028 / 0.0036 | 0.29 % | 0.6 % | 0 / 0 |
| l1-early | CA | gentle flashing | 0.0027 / 0.0035 | 0.29 % | 0.6 % | 0 / 0 |
| l1-early | CA | reduced motion + no full-screen flashes | 0.0026 / 0.0035 | 0.29 % | 0.5 % | 0 / 0 |
| l8-zap | classic | as is | 0.0031 / 0.0129 | 1.01 % | 1.8 % | 0 / 0 |
| l8-zap | classic | reduced motion + no full-screen flashes | 0.0031 / 0.0038 | 0.29 % | 0.5 % | 0 / 0 |
| l8-zap | redux | as is | 0.0051 / 0.0204 | 1.72 % | 2.7 % | 0 / 0 |
| l8-zap | redux | reduced motion + no full-screen flashes | 0.0051 / 0.0061 | 0.47 % | 0.9 % | 0 / 0 |
| l8-zap | A | as is | 0.0039 / 0.0159 | 1.37 % | 2.1 % | 0 / 0 |
| l8-zap | A | gentle flashing | 0.0038 / 0.0079 | 0.64 % | 1.1 % | 0 / 0 |
| l8-zap | A | reduced motion + no full-screen flashes | 0.0036 / 0.0044 | 0.35 % | 0.6 % | 0 / 0 |
| l8-zap | B | as is | 0.0033 / 0.0087 | 0.68 % | 1.4 % | 0 / 0 |
| l8-zap | B | gentle flashing | 0.0033 / 0.0042 | 0.34 % | 0.7 % | 0 / 0 |
| l8-zap | B | reduced motion + no full-screen flashes | 0.0033 / 0.0040 | 0.34 % | 0.6 % | 0 / 0 |
| l8-zap | C | as is | 0.0033 / 0.0093 | 0.68 % | 1.6 % | 0 / 0 |
| l8-zap | C | gentle flashing | 0.0033 / 0.0040 | 0.34 % | 0.7 % | 0 / 0 |
| l8-zap | C | reduced motion + no full-screen flashes | 0.0032 / 0.0039 | 0.34 % | 0.6 % | 0 / 0 |
| l8-zap | CA | as is | 0.0037 / 0.0119 | 0.96 % | 1.8 % | 0 / 0 |
| l8-zap | CA | gentle flashing | 0.0037 / 0.0046 | 0.34 % | 0.7 % | 0 / 0 |
| l8-zap | CA | reduced motion + no full-screen flashes | 0.0036 / 0.0043 | 0.34 % | 0.6 % | 0 / 0 |
| l40-dense | classic | as is | 0.0105 / 0.0118 | 0.98 % | 1.4 % | 0 / 0 |
| l40-dense | classic | reduced motion + no full-screen flashes | 0.0105 / 0.0118 | 0.98 % | 1.4 % | 0 / 0 |
| l40-dense | redux | as is | 0.0157 / 0.0170 | 1.38 % | 1.6 % | 0 / 0 |
| l40-dense | redux | reduced motion + no full-screen flashes | 0.0157 / 0.0170 | 1.38 % | 1.6 % | 0 / 0 |
| l40-dense | A | as is | 0.0071 / 0.0098 | 0.80 % | 1.0 % | 0 / 0 |
| l40-dense | A | gentle flashing | 0.0070 / 0.0097 | 0.80 % | 0.8 % | 0 / 0 |
| l40-dense | A | reduced motion + no full-screen flashes | 0.0067 / 0.0077 | 0.63 % | 0.8 % | 0 / 0 |
| l40-dense | B | as is | 0.0060 / 0.0094 | 0.64 % | 1.2 % | 0 / 0 |
| l40-dense | B | gentle flashing | 0.0059 / 0.0085 | 0.56 % | 0.9 % | 0 / 0 |
| l40-dense | B | reduced motion + no full-screen flashes | 0.0059 / 0.0073 | 0.48 % | 0.8 % | 0 / 0 |
| l40-dense | C | as is | 0.0040 / 0.0058 | 0.36 % | 1.1 % | 0 / 0 |
| l40-dense | C | gentle flashing | 0.0040 / 0.0071 | 0.36 % | 1.1 % | 0 / 0 |
| l40-dense | C | reduced motion + no full-screen flashes | 0.0038 / 0.0048 | 0.28 % | 0.8 % | 0 / 0 |
| l40-dense | CA | as is | 0.0063 / 0.0085 | 0.64 % | 1.4 % | 0 / 0 |
| l40-dense | CA | gentle flashing | 0.0061 / 0.0094 | 0.64 % | 1.1 % | 0 / 0 |
| l40-dense | CA | reduced motion + no full-screen flashes | 0.0058 / 0.0069 | 0.56 % | 0.8 % | 0 / 0 |
| d129-transition | classic | as is | 0.0056 / 0.0160 | 1.19 % | 2.1 % | 0 / 0 |
| d129-transition | classic | reduced motion + no full-screen flashes | 0.0056 / 0.0077 | 0.59 % | 1.5 % | 0 / 0 |
| d129-transition | redux | as is | 0.0072 / 0.0213 | 1.58 % | 2.5 % | 0 / 0 |
| d129-transition | redux | reduced motion + no full-screen flashes | 0.0072 / 0.0103 | 0.66 % | 1.5 % | 0 / 0 |
| d129-transition | A | as is | 0.0054 / 0.0195 | 1.84 % | 2.6 % | 0 / 0 |
| d129-transition | A | gentle flashing | 0.0052 / 0.0106 | 0.63 % | 1.4 % | 0 / 0 |
| d129-transition | A | reduced motion + no full-screen flashes | 0.0050 / 0.0071 | 0.62 % | 1.3 % | 0 / 0 |
| d129-transition | B | as is | 0.0050 / 0.0117 | 0.88 % | 1.8 % | 0 / 0 |
| d129-transition | B | gentle flashing | 0.0049 / 0.0062 | 0.62 % | 1.3 % | 0 / 0 |
| d129-transition | B | reduced motion + no full-screen flashes | 0.0048 / 0.0063 | 0.62 % | 1.3 % | 0 / 0 |
| d129-transition | C | as is | 0.0045 / 0.0129 | 1.11 % | 2.0 % | 0 / 0 |
| d129-transition | C | gentle flashing | 0.0045 / 0.0067 | 0.62 % | 1.6 % | 0 / 0 |
| d129-transition | C | reduced motion + no full-screen flashes | 0.0045 / 0.0059 | 0.62 % | 1.3 % | 0 / 0 |
| d129-transition | CA | as is | 0.0051 / 0.0150 | 1.19 % | 2.9 % | 0 / 0 |
| d129-transition | CA | gentle flashing | 0.0050 / 0.0073 | 0.62 % | 1.6 % | 0 / 0 |
| d129-transition | CA | reduced motion + no full-screen flashes | 0.0048 / 0.0065 | 0.62 % | 1.3 % | 0 / 0 |
| d130-capture | classic | as is | 0.0057 / 0.0067 | 0.20 % | 1.1 % | 0 / 0 |
| d130-capture | classic | reduced motion + no full-screen flashes | 0.0057 / 0.0067 | 0.20 % | 1.1 % | 0 / 0 |
| d130-capture | redux | as is | 0.0082 / 0.0094 | 0.38 % | 1.5 % | 0 / 0 |
| d130-capture | redux | reduced motion + no full-screen flashes | 0.0082 / 0.0094 | 0.38 % | 1.5 % | 0 / 0 |
| d130-capture | A | as is | 0.0060 / 0.0073 | 0.31 % | 1.2 % | 0 / 0 |
| d130-capture | A | gentle flashing | 0.0060 / 0.0069 | 0.28 % | 1.2 % | 0 / 0 |
| d130-capture | A | reduced motion + no full-screen flashes | 0.0059 / 0.0068 | 0.28 % | 1.2 % | 0 / 0 |
| d130-capture | B | as is | 0.0054 / 0.0062 | 0.27 % | 1.2 % | 0 / 0 |
| d130-capture | B | gentle flashing | 0.0054 / 0.0062 | 0.27 % | 1.2 % | 0 / 0 |
| d130-capture | B | reduced motion + no full-screen flashes | 0.0053 / 0.0062 | 0.27 % | 1.2 % | 0 / 0 |
| d130-capture | C | as is | 0.0049 / 0.0059 | 0.27 % | 1.2 % | 0 / 0 |
| d130-capture | C | gentle flashing | 0.0050 / 0.0058 | 0.27 % | 1.2 % | 0 / 0 |
| d130-capture | C | reduced motion + no full-screen flashes | 0.0049 / 0.0058 | 0.27 % | 1.2 % | 0 / 0 |
| d130-capture | CA | as is | 0.0058 / 0.0069 | 0.28 % | 1.2 % | 0 / 0 |
| d130-capture | CA | gentle flashing | 0.0058 / 0.0067 | 0.27 % | 1.2 % | 0 / 0 |
| d130-capture | CA | reduced motion + no full-screen flashes | 0.0056 / 0.0065 | 0.27 % | 1.2 % | 0 / 0 |
| d131-zap-dense | classic | as is | 0.0052 / 0.0143 | 0.96 % | 1.9 % | 0 / 0 |
| d131-zap-dense | classic | reduced motion + no full-screen flashes | 0.0052 / 0.0069 | 0.26 % | 1.3 % | 0 / 0 |
| d131-zap-dense | redux | as is | 0.0075 / 0.0215 | 1.59 % | 3.0 % | 0 / 0 |
| d131-zap-dense | redux | reduced motion + no full-screen flashes | 0.0075 / 0.0108 | 0.48 % | 1.8 % | 0 / 0 |
| d131-zap-dense | A | as is | 0.0057 / 0.0192 | 1.49 % | 2.5 % | 0 / 0 |
| d131-zap-dense | A | gentle flashing | 0.0055 / 0.0115 | 0.68 % | 1.5 % | 0 / 0 |
| d131-zap-dense | A | reduced motion + no full-screen flashes | 0.0053 / 0.0078 | 0.34 % | 1.4 % | 0 / 0 |
| d131-zap-dense | B | as is | 0.0050 / 0.0123 | 0.85 % | 2.0 % | 0 / 0 |
| d131-zap-dense | B | gentle flashing | 0.0049 / 0.0075 | 0.37 % | 1.5 % | 0 / 0 |
| d131-zap-dense | B | reduced motion + no full-screen flashes | 0.0049 / 0.0068 | 0.31 % | 1.5 % | 0 / 0 |
| d131-zap-dense | C | as is | 0.0047 / 0.0123 | 0.88 % | 2.1 % | 0 / 0 |
| d131-zap-dense | C | gentle flashing | 0.0046 / 0.0075 | 0.34 % | 1.5 % | 0 / 0 |
| d131-zap-dense | C | reduced motion + no full-screen flashes | 0.0045 / 0.0066 | 0.31 % | 1.5 % | 0 / 0 |
| d131-zap-dense | CA | as is | 0.0055 / 0.0151 | 1.12 % | 2.5 % | 0 / 0 |
| d131-zap-dense | CA | gentle flashing | 0.0053 / 0.0083 | 0.34 % | 1.5 % | 0 / 0 |
| d131-zap-dense | CA | reduced motion + no full-screen flashes | 0.0051 / 0.0072 | 0.32 % | 1.4 % | 0 / 0 |

## Frame times and effect counts

The lab plays the sequence tick by tick and times each panel's render call plus a one-pixel read of the canvas, which forces the browser to finish rasterising the frame (without it only the recording of drawing commands is timed). The read itself adds a small fixed cost. Headless Chrome on this Mac (Intel i7-10700K, macOS 12); real browsers with GPU canvas will differ. 1920 × 1440 is the 960 × 720 view at device pixel ratio 2.

| Look | Canvas | Effects | Sequence | Median ms | 95th pct ms | Worst ms | Peak sparks |
|---|---|---|---|---|---|---|---|
| classic | 960 × 720 | full | l40-dense | 2.50 | 2.60 | 4.80 | – |
| classic | 960 × 720 | full | d131-zap-dense | 2.50 | 2.70 | 4.90 | – |
| redux | 960 × 720 | full | l40-dense | 5.80 | 6.20 | 7.10 | – |
| redux | 960 × 720 | full | d131-zap-dense | 5.70 | 6.80 | 7.40 | – |
| A | 960 × 720 | full | l40-dense | 1.60 | 2.10 | 4.70 | 41 |
| A | 960 × 720 | full | d131-zap-dense | 1.60 | 2.30 | 5.00 | 21 |
| A | 960 × 720 | low | l40-dense | 1.50 | 2.10 | 4.30 | 21 |
| A | 960 × 720 | low | d131-zap-dense | 1.60 | 2.30 | 4.90 | 10 |
| B | 960 × 720 | full | l40-dense | 1.70 | 2.10 | 4.10 | 88 |
| B | 960 × 720 | full | d131-zap-dense | 1.60 | 2.20 | 4.70 | 57 |
| B | 960 × 720 | low | l40-dense | 1.50 | 1.90 | 4.20 | 47 |
| B | 960 × 720 | low | d131-zap-dense | 1.50 | 2.00 | 4.90 | 29 |
| C | 960 × 720 | full | l40-dense | 1.30 | 1.60 | 3.70 | 84 |
| C | 960 × 720 | full | d131-zap-dense | 1.20 | 1.80 | 4.70 | 57 |
| C | 960 × 720 | low | l40-dense | 1.30 | 1.50 | 3.70 | 42 |
| C | 960 × 720 | low | d131-zap-dense | 1.20 | 1.80 | 4.80 | 34 |
| CA | 960 × 720 | full | l40-dense | 1.50 | 1.80 | 3.90 | 84 |
| CA | 960 × 720 | full | d131-zap-dense | 1.50 | 2.10 | 5.00 | 57 |
| CA | 960 × 720 | low | l40-dense | 1.50 | 1.80 | 4.10 | 42 |
| CA | 960 × 720 | low | d131-zap-dense | 1.50 | 2.00 | 4.90 | 34 |
| classic | 1920 × 1440 | full | l40-dense | 7.90 | 8.30 | 21.50 | – |
| classic | 1920 × 1440 | full | d131-zap-dense | 8.00 | 8.40 | 17.10 | – |
| redux | 1920 × 1440 | full | l40-dense | 13.70 | 14.50 | 16.10 | – |
| redux | 1920 × 1440 | full | d131-zap-dense | 13.50 | 15.20 | 19.40 | – |
| A | 1920 × 1440 | full | l40-dense | 2.70 | 3.90 | 16.00 | 41 |
| A | 1920 × 1440 | full | d131-zap-dense | 2.80 | 3.80 | 15.70 | 21 |
| A | 1920 × 1440 | low | l40-dense | 2.70 | 3.80 | 15.50 | 21 |
| A | 1920 × 1440 | low | d131-zap-dense | 2.80 | 3.80 | 16.00 | 10 |
| B | 1920 × 1440 | full | l40-dense | 2.80 | 3.40 | 15.90 | 88 |
| B | 1920 × 1440 | full | d131-zap-dense | 2.60 | 3.30 | 16.50 | 57 |
| B | 1920 × 1440 | low | l40-dense | 2.60 | 3.10 | 16.00 | 47 |
| B | 1920 × 1440 | low | d131-zap-dense | 2.40 | 3.10 | 16.40 | 29 |
| C | 1920 × 1440 | full | l40-dense | 2.20 | 2.70 | 15.80 | 84 |
| C | 1920 × 1440 | full | d131-zap-dense | 2.00 | 2.80 | 15.70 | 57 |
| C | 1920 × 1440 | low | l40-dense | 2.20 | 2.60 | 15.70 | 42 |
| C | 1920 × 1440 | low | d131-zap-dense | 2.00 | 2.80 | 15.70 | 34 |
| CA | 1920 × 1440 | full | l40-dense | 2.60 | 3.10 | 15.90 | 84 |
| CA | 1920 × 1440 | full | d131-zap-dense | 2.50 | 3.30 | 15.80 | 57 |
| CA | 1920 × 1440 | low | l40-dense | 2.60 | 3.00 | 16.10 | 42 |
| CA | 1920 × 1440 | low | d131-zap-dense | 2.50 | 3.30 | 16.80 | 34 |

Page problems: none.
