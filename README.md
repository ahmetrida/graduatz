<p align="center"><img src="docs/images/readme-logo.png" width="128" height="128" alt="Graduatz logo"></p>

<h1 align="center">Graduatz</h1>

<p align="center"><strong>Smart Academic Planner for SPPU Students</strong></p>

<p align="center"><img src="docs/images/public-badges.png" width="419" height="30" alt="Beta Candidate · React · TypeScript · Vite · Node.js 24"></p>

<p align="center">Estimate your results, explore a GPA goal and find official question papers.</p>

<p align="center"><img src="docs/images/readme-rule.png" width="272" height="14" alt=""></p>

<p align="center"><a href="#features">Features</a> · <a href="#quick-start">Quick Start</a> · <a href="#beta-limits-and-privacy">Beta Limits</a> · <a href="#licensing">Licensing</a></p>

<p align="center"><img src="docs/images/public-home.png" width="900" alt="Graduatz homepage with Cassian, the provisional estimate warning and tabs for Result, CGPA, Target and PYQs"></p>

## Features

| Tool | What You Can Do |
| --- | --- |
| **Result** | Enter subject marks and estimate semester grades, credits and SGPA. |
| **CGPA** | Calculate a credit-weighted estimate from your semester SGPAs. |
| **Target** | Generate a marks plan for an SGPA or CGPA goal. Keep known marks locked. |
| **Previous Question Papers** | Browse official SPPU exam archives by session. |

<p align="center"><img src="docs/images/public-cgpa.png" width="750" alt="Estimated CGPA of 8.00 from three illustrative semesters, with a provisional result warning"></p>

<p align="center"><sub>CGPA example using illustrative inputs.</sub></p>

---

## Technology Stack

React and TypeScript render the interface. Vite builds the static app, and Zod validates academic data. Calculations run in the browser. A Web Worker handles marks-plan optimisation. IndexedDB stores academic progress if you opt in.

## Quick Start

Use Node.js 24.22.3 and npm 11.19.1 as pinned by the project. Run these commands from the repository root.

```sh
npm ci --ignore-scripts
npm run check
npm run build
npm run preview
```

Open the local address printed by Vite. The build checks the catalogue and semester hashes. Static output and third-party notices are in `dist/`.

## Beta Limits and Privacy

The beta covers 38 semester configurations across five programmes at SPPU non-autonomous colleges. The rules and estimates are provisional. Confirm your credit pattern, assessment scheme and results with the university. An estimate cannot establish an official pass or degree eligibility.

No account is required. Marks and GPA stay on your device. Saving starts off and can be cleared in Settings. Opening a semester requests its static configuration from the host. Official paper links open the university website. The beta leaves university PDFs, report downloads, remote sharing and form submissions unavailable.

For privacy questions, email [ahmetrida51@gmail.com](mailto:ahmetrida51@gmail.com).

---

## SPPU Attribution

Academic information and previous question paper references are sourced from Savitribai Phule Pune University (SPPU). Graduatz is an independent academic planning tool and is not affiliated with or endorsed by SPPU.

## Licensing

Created by Ahmet Rida. © 2026 Ahmet Rida. Source code is **UNLICENSED**. Original branding and artwork, including mascot images, animations and sounds, are **All Rights Reserved**.

Third-party assets retain their original licences. See the [Google Sans](Fonts/Google-Sans/OFL.txt) and [Google Sans Flex](Fonts/Google-Sans-Flex/OFL.txt) licence files and `dist/notices.txt` after building. Original university documents remain with their respective rightsholders.
