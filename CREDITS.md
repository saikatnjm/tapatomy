# Credits and licences

Tapatomy is open source. The **code** is under the [MIT licence](LICENSE). The data and texts come from open sources with their own licences, listed here. If you reuse something, keep its credit and licence.

## 3D models

| What | Source | Licence | Used in |
|---|---|---|---|
| Whole-body 3D model (bones, muscles, organs, brain, vessels, nerves, skin) | [Z-Anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `public/data/mesh-*.bin`, `tube.bin`, `body.json` |
| Base meshes of Z-Anatomy | [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/) © The Database Center for Life Science (DBCLS) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | as above |
| Female organs (breast, uterus, cervix, uterine tubes, ovaries, female bladder) | [HuBMAP Human Reference Atlas](https://humanatlas.io) 3D reference organs (female), NIH Common Fund HuBMAP | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | `public/data/mesh-female.bin` |

Tapatomy's processed 3D data (decimated, quantised, compressed, with corrections from `content/data-fixes.json`) is shared under **CC BY-SA 4.0**, as Z-Anatomy's licence requires. The female organs were moved and scaled to fit the Z-Anatomy body (`tools/export_female.py`).

## Texts

| What | Source | Licence |
|---|---|---|
| Structure definitions (`defs.json.gz`) | Wikipedia, via Z-Anatomy; each page links to its article | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| Topics, everyday names, plain-language summaries, female-organ texts (`content/`) | Written for Tapatomy and fact-checked against StatPearls, Radiopaedia, Kenhub, TeachMeAnatomy and NHS pages | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) unless a file says otherwise |

## Datasets in the tools

| Tool | Data | Licence |
|---|---|---|
| ECG trainer (`/ecg/`) | [Lobachevsky University Electrocardiography Database (LUDB)](https://physionet.org/content/ludb/1.0.1/), Kalyakulina et al., IEEE Access 2020, via PhysioNet | [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/) |

## Libraries

| Library | Licence |
|---|---|
| [three.js](https://threejs.org) | MIT |
| [meshoptimizer](https://github.com/zeux/meshoptimizer) | MIT |
| [fflate](https://github.com/101arrowz/fflate) | MIT |
| [dicom-parser](https://github.com/cornerstonejs/dicomParser) | MIT |
| [Tesseract.js](https://github.com/naptha/tesseract.js) and tesseract.js-core | Apache-2.0 |
| English OCR model (`@tesseract.js-data/eng`) | MIT package of the Tesseract `eng` model (Apache-2.0) |
| [esbuild](https://esbuild.github.io) (build only) | MIT |

On the website, these credits are on the About page (`/about/`), linked from every footer.
