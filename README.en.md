[简体中文](README.md)　|　[English](README.en.md)

# Microchem

## A closer look at a world of matter.

**Science 01　·　6.1.0-ui2.preview.5　·　Windows x64**

A chemistry workbench for teachers. Ask a question in plain language. The teaching agent calls scientific tools to build a demonstration you can rotate, pause and measure.

[☉ Website](https://the-bluebu.github.io/microchem-desktop/en.html)　·　[Windows x64 installer](https://github.com/The-Bluebu/microchem-desktop/releases/download/v6.1.0-ui2.preview.5-science.1/Microchem-6.1-Science01-Setup-x64.exe) · [Portable ZIP](https://github.com/The-Bluebu/microchem-desktop/releases/download/v6.1.0-ui2.preview.5-science.1/Microchem-6.1.0-ui2.preview.5-science.1-win-x64.zip) · [Windows Guide](DOWNLOAD.md)　·　[GitHub Releases](https://github.com/The-Bluebu/microchem-desktop/releases/tag/v6.1.0-ui2.preview.5-science.1)

> Windows x64 · EXE / ZIP · Science 01 · Free for noncommercial use without application. Commercial use requires separate written permission. Classic tools work without an API. Bring your own API key for the agent, on-demand animations and assisted structure generation. Provider fees apply.

![Microchem UI.2](docs/home.png)

**Where to start** · Open the classic workspace to work directly with a model. Configure an API key if you want the assistant to coordinate several steps.

**Manual · No AI key**　[Lessons and structures](#classic) · [Calculations and experiments](#science) · [Save and share](#lessons)

**Assistant · API required**　[Multi-step tasks](#assistant) · [Redox in acidic solution](#redox) · [Paclitaxel in 3D](#taxol)

<a id="classic"></a>

## What Microchem Can Do

**Manual · No AI API required**　Choose lessons, structures or experiments in the classic workspace. Local resources work offline. External database searches require a connection.

| Classroom question | Try this | What students can inspect |
| --- | --- | --- |
| Where can a lesson start? | Browse textbook chapters, Jiangsu topics or concepts. Search for water and open a guided demonstration. | Step through geometry, lone pairs and bond angles, then try a building exercise. |
| Why do water and ammonia look different? | Load H₂O and NH₃ side by side. Switch between ball-and-stick and space filling. Select three atoms. | Compare shapes and read 104.5° in the teaching model of water. |
| How many particles belong to a unit cell? | Check the source of NaCl coordinates, repeat the cell and measure across a boundary. Explore cell sharing and packing. | Distinguish periodic neighbors, fractional contributions and gaps between layers. |
| How does structure inform properties? | Explore electron domains in NH₃ or compare coplanarity in ethene and ethyne. | Follow observations, reasoning and conclusions, or switch to student mode. |
| Can I prepare my own structure? | Inspect sources and review status in the library, or draw in 2D and generate a conformer. | Rotate, annotate and measure. Displayable structures can enter a lesson draft. Auto-grading has separate review requirements. |

| Browse teaching resources | From electron domains to ammonia geometry |
| --- | --- |
| ![Browse teaching resources](docs/resource.webp) | ![From electron domains to ammonia geometry](docs/course.webp) |

![Windows preview showing a periodic distance in sodium chloride beside diamond](docs/crystal.webp)

### Reactions, virtual experiments and classroom presentation

| Classroom question | Try this | What students can inspect |
| --- | --- | --- |
| Which bonds change? | Pause ethene hydrogenation, step forward and switch between particle and symbolic layers. | Trace the double bond becoming single and new C—H bonds. Balance and charge checks on custom equations cannot establish feasibility. |
| What transformations can one element undergo? | Explore the periodic table or filter a conversion network by conditions and open a branch. | Compare equations, conditions and sources. Filter and export review records. Only entries marked playable have scenes. |
| Where does a plotted value come from? | Adjust model parameters in the chart workspace and select a sample on the curve. | Inspect calculations and conservation residuals at that point and export the data. |
| Does a different path change the enthalpy difference? | Compare direct and stepwise paths in the Hess’s law model. Reverse or scale an equation. | Compare relative enthalpy and the change per equation as written. Discuss direction and stoichiometry. |
| How does the dose affect the curve? | Change CO₂ input in limewater, switch between calcium distribution and pH, and export CSV. | Compare simulated solid CaCO₃ and dissolved Ca²⁺. Explore stepwise phosphoric acid dissociation, salt hydrolysis and equilibrium as well. |
| How can I teach this again? | Arrange steps and exercises, preview as a student, save and reopen the project in presentation mode. | Keep editing the lesson. Supported canvases offer PNG export or WebM recording. |

| Particles and quantities in a precipitation reaction | Review reaction records by status |
| --- | --- |
| ![Particles and quantities in a precipitation reaction](docs/player.webp) | ![Review reaction records by status](docs/review.webp) |

## Science 01 · Follow a classroom question through

**When sodium hydroxide is added to acetic acid, which drop changes the pH most?** Ask students to predict the answer. Pause at the steep part of the curve and move the volume control. The apparatus, particle proportions, pH and species fractions all refer to the same point.

[Explore the lesson in a browser](https://the-bluebu.github.io/microchem-desktop/en.html#agent) · [Release notes](https://github.com/The-Bluebu/microchem-desktop/releases/tag/v6.1.0-ui2.preview.5-science.1)

![Titration apparatus, composition, pH and species fractions on one canvas](docs/0.webp)

### Reproduce the lesson

1. **Build the model.** Ask the assistant to titrate 32 mL of 0.010 mol/L acetic acid with 0.016 mol/L NaOH at 25 °C, up to 40 mL. Link four views and stop at 6 mL. The assistant requires an API key.
2. **Predict and check.** The initial 0.320 mmol of acid gives an equivalence volume of 20 mL. In this ideal dilute model, pH is about 4.387 at 6 mL and 8.268 at equivalence. Why is the latter above 7?
3. **Change the question.** Switch the fraction plot from pH to added volume. One axis describes composition across acidity levels. The other follows this titration. Compare readings at the same volume.
4. **Continue after editing.** Change the amount and ask for the conditions currently on the canvas. Save with Ctrl+S, reopen and check again. The website sequence includes acid amounts of 0.384 and 0.480 mmol. The original equivalence volume no longer applies.

<a id="science"></a>

## Science workspace · Check the evidence behind a reading

These investigations can be run manually without an AI key. Open any screenshot for a closer look.

### Plotting and solution equilibria · What does a point represent?

Plot a function or a data series, set the range and inspect a point. For a buffer, mix acetic acid and sodium acetate in the solution model. Check total volume, pH and species concentrations. After adding a reagent, inspect mass and charge balance residuals before interpreting the curve.

| Titration curve and selected point | Acetic acid and sodium acetate at equilibrium |
| --- | --- |
| ![Titration curve and selected point](docs/chart.webp) | ![Acetic acid and sodium acetate at equilibrium](docs/mix.webp) |

### Kinetics and thermodynamics · Does faster mean more product?

Keep starting concentrations fixed and compare concentration curves and barriers with and without a catalyst. Then vary temperature separately. A catalyst leaves the equilibrium constant unchanged at a given temperature. In the consecutive model A → B → C, find when intermediate B peaks.

| Catalysis and energy profiles | Intermediate peak in a consecutive reaction |
| --- | --- |
| ![Catalysis and energy profiles](docs/rates.webp) | ![Intermediate peak in a consecutive reaction](docs/reload3.webp) |

### Orbitals and electrostatic potential · Do the colours mean the same thing?

Rotate a hydrogen or hydrogen-like orbital, move the slice and compare radial probability. The two colours encode wavefunction phase. Probability density is nonnegative. On the right, read the potential on the water molecule’s surface against its scale and check geometry, method and convergence. Molecular calculations require the [optional runtime](DOWNLOAD.md). One-electron orbitals work out of the box.

| Orbital surface, section and radial probability | Electrostatic potential on water |
| --- | --- |
| ![Orbital surface, section and radial probability](docs/orb.webp) | ![Electrostatic potential on water](docs/potential.webp) |

### Organic structures · How many possibilities fit a formula?

Enter C₅H₁₂O, inspect the 14 constitutional isomers, require one alcoholic hydroxyl group and exclude tertiary alcohols. Seven candidates remain. Step back to see which structures each constraint removed. For a molecule with two functional groups, enter `NCCO`, select the amine and match the numbered atoms to the 3D conformer. Results depend on supported elements, valences and search limits.

| Candidate structures for C₅H₁₂O | Ethanolamine in 2D and 3D |
| --- | --- |
| ![Candidate structures for C₅H₁₂O](docs/candidates.webp) | ![Ethanolamine in 2D and 3D](docs/org.webp) |

### Spectra and experimental data · What can one observation establish?

Inspect an infrared peak and compare its wavenumber with the functional groups in each candidate. For a quantitative exercise, enter standard concentrations and absorbances, fit a calibration line and estimate an unknown concentration. Check that the reading falls within the calibrated range.

| Infrared peak inspection | Calibration and an unknown sample |
| --- | --- |
| ![Infrared peak inspection](docs/infrared.webp) | ![Calibration and an unknown sample](docs/sp.webp) |

**Installation and cost.** Choose a new install folder and an optional desktop shortcut. Both packages are unsigned. Alternatively, extract the Windows x64 ZIP into a fresh folder and run `Microchem 6.1 UI.2 Preview.exe`. Science 01 is the GitHub release name. The application retains its internal version `6.1.0-ui2.preview.5`. Back up lessons before upgrading. Classic tools and local calculations require no AI credentials. Molecular quantum calculations and electrostatic potential require the [optional runtime](DOWNLOAD.md). Hydrogen-like orbitals work out of the box. Bring your own API key for the assistant. Provider charges apply.

**Evidence.** The website reconstructs desktop acceptance cases without calling a model. Desktop responses depend on the provider and context. Teachers should check assumptions, units and conclusions.

<a id="lessons"></a>

## Library 01 · Conversation context & My Lessons

**Conversation context**　Correct a concentration from 0.10 to 0.05 mol/L, then ask about it after reopening the lesson. The assistant uses recent turns, key corrections from longer chats and the current canvas. A new chat keeps the canvas but starts a separate conversation.

**My Lessons**　Save with Ctrl+S and search by name, tag or formula. Restore earlier versions as copies, recover deleted lessons and share saved scenes without chats, notes or teaching steps.

Local tests used a simulated model. The assistant can retry a truncated response. Check critical values and conditions before class. [Updates](https://the-bluebu.github.io/microchem-desktop/en.html#updates)

| Adjusting dose and volume | Checking the reopened titration |
| --- | --- |
| ![Adjusting dose and volume](docs/manual3.webp) | ![Checking the reopened titration](docs/reload1.webp) |

<a id="assistant"></a>

## Continue with the teaching assistant

**Requires your own AI API**　These examples summarize Preview 5 acceptance runs. Screenshots show saved projects reopened in the Windows release, including the assistant state at reopening.

1. **From a measurement to a comparison.** “Label water and measure H—O—H.” Then ask to keep water on the left, add ammonia on the right and turn both space-filling models to a side view. The earlier angle remains visible.

![Water and ammonia with the water angle retained at bottom left](docs/pair.webp)

2. **From one variable to two runs.** “Compare two CO₂ doses with other conditions fixed.” The assistant finds the limewater experiment, checks its parameters and sets up a comparison. Open either run to inspect the curve or adjust the input. One run is shown below.

![Simulated calcium distribution and dose controls for one limewater run](docs/lab2.webp)

3. **From a template to an editable lesson.** “Pair the bent water molecule demonstration with the water building exercise.” The assistant searches both collections and assembles a presentation for the teacher to review.
4. **From a request to a specific frame.** “Play ethene hydrogenation and pause halfway.” The assistant locates the native animation, opens it and seeks. The acid reaction below takes another route, composing a stoichiometric demonstration from the stated conditions.

**Teacher review**　These examples were exercised in actual runs. Arbitrary combinations across tools, complex mechanisms and unrestricted experimental conditions remain insufficiently tested. Clarify the medium when needed and check sources, assumptions and results before saving.

<a id="redox"></a>

## As the purple fades, what gains electrons?

A prepared clip covers the planned lesson. When a student asks about peroxide and permanganate in acid, the class needs a way to pause and account for each coefficient. Move between the solution, the particles and the balanced net ionic equation.

[![As the purple fades, what gains electrons?](docs/rx.png)](docs/rx.mp4)

**2 MnO₄⁻ + 5 H₂O₂ + 6 H⁺ → 2 Mn²⁺ + 5 O₂ + 8 H₂O**

In acid, two Mn centres go from +7 to +2 and gain ten electrons in total. Oxygen in five peroxide molecules goes from −1 to 0, losing ten. Both sides carry +4. Colour and bubbles are illustrative. Playback does not measure kinetics or establish a mechanism.

<a id="taxol"></a>

## Paclitaxel from another angle

[![Paclitaxel from another angle](docs/tax.png)](docs/tax.mp4)

Identity checked against PubChem CID 36314. RDKit generated the coordinates locally. Rotate the rings and side chain. This computed conformer does not establish a unique solution structure. [PubChem ↗](https://pubchem.ncbi.nlm.nih.gov/compound/36314) · [SDF](docs/taxol.sdf)

> DeepSeek Flash in Windows development Electron. At 11 s the reaction cuts to a saved equivalent project on the packaged player. Rotation of paclitaxel is automated. Edited duration is not latency.

## In the classroom

Compare molecular geometry and unit cells before class. Pause reactions, switch layers or adjust virtual experiments during a lesson. Save and reopen projects afterwards.

## Start

Launch from Start after installation. For portable use, extract the entire ZIP and run Microchem 6.1 UI.2 Preview.exe. Try the structure library in Classic first. For assisted work, open AI settings at top right, enable AI, select DeepSeek, enter your model and API key, then save. Try “展示水分子并测量 H—O—H 键角” (show water and measure its bond angle). External lookup may require enabling public chemistry queries separately.

DeepSeek Flash tested. Custom compatible endpoints use /chat/completions over HTTPS, with HTTP allowed on loopback. Other providers have not been individually validated. The app UI is Chinese.

<details><summary>Show settings with no credentials</summary>

![AI](docs/settings.png)

</details>

## Who decides and who verifies?

![Agent → tools → review](docs/flow-en.svg)

- **Question** · Identify substances, medium and learning goal.
- **Agent plan** · The model requests tools and can ask for missing conditions.
- **Tools and data** · Local validation precedes catalog lookup, PubChem or RDKit.
- **Checks** · Reaction tools test atom and charge balance. Balance alone does not establish feasibility.
- **Teacher review** · Inspect evidence and the interactive draft before saving.

[Agent](src/ui2/orchestration/engine.ts) · [API](desktop/ai-provider.cjs) · [RDKit](backend/app/) · [Reaction engine](src/reactions/)

## 2026　/　v5 → 6.1

In 2026, public v5 organised structures as resources. Preview 6.1 brings questions, tools and editable projects together.

<details><summary>v5.0.0-public.1</summary>

![v5](docs/01-home.png)

</details>

## Limits and privacy

Requests and relevant context go to your provider. Public lookups may transmit compound names. Keep student data and secrets out of prompts. Review conditions, sources and conclusions. Engineering tests and prior model runs do not establish classroom outcomes. No live classroom trial for this candidate.

## Participate

[Build](BUILD.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Roadmap](ROADMAP.md) · [Conduct](CODE_OF_CONDUCT.md)

Original work is source available for noncommercial teaching, study, research, modification and free redistribution. Sales and commercial integration require separate written permission. This is not an OSI-approved open source license. Third-party and historical terms remain separate.
[Noncommercial source license](LICENSE) · [Notices](NOTICE.md) · [v5](https://github.com/The-Bluebu/microchem-desktop/blob/a5ff64b/LICENSE.md)

## Why Microchem

“Without animation, it feels abstract.” That teacher feedback led Bluebu, a creator with a computer science background, from collecting models to building tools teachers can direct in the moment.

> Third-party scientific data retain their own terms. We cannot guarantee that every contributor to an aggregated database has authorised every form of reuse. Check the original records and applicable permissions before redistribution or commercial use. [Data sources](https://github.com/The-Bluebu/microchem-desktop/blob/v6.1.0-ui2.preview.5-science.1/licenses/structure-sources.tsv)
