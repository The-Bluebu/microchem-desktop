[简体中文](README.md)　|　[English](README.en.md)

# Microchem

## A closer look at a world of matter.

**Public Preview　·　6.1.0-ui2.preview.5　·　Windows x64**

A chemistry workbench for teachers. Ask a question in plain language. The teaching agent calls scientific tools to build a demonstration you can rotate, pause and measure.

[☉ Website](https://the-bluebu.github.io/microchem-desktop/en.html)　·　[Download Windows x64 ZIP](https://github.com/The-Bluebu/microchem-desktop/releases/download/v6.1.0-ui2.preview.5/Microchem-6.1.0-ui2.preview.5-win-x64.zip) · [Windows Guide](DOWNLOAD.md)　·　[GitHub Releases](https://github.com/The-Bluebu/microchem-desktop/releases/tag/v6.1.0-ui2.preview.5)

> Windows x64 · ZIP · Public Preview · Free for noncommercial use without application. Commercial use requires separate written permission. Classic tools work without an API. Bring your own API key for the agent, on-demand animations and assisted structure generation. Provider fees apply.

![Microchem UI.2](docs/home.png)

## As the purple fades, what gains electrons?

A prepared clip covers the planned lesson. When a student asks about peroxide and permanganate in acid, the class needs a way to pause and account for each coefficient. Move between the solution, the particles and the balanced net ionic equation.

[![As the purple fades, what gains electrons?](docs/rx.png)](docs/rx.mp4)

**2 MnO₄⁻ + 5 H₂O₂ + 6 H⁺ → 2 Mn²⁺ + 5 O₂ + 8 H₂O**

In acid, two Mn centres go from +7 to +2 and gain ten electrons in total. Oxygen in five peroxide molecules goes from −1 to 0, losing ten. Both sides carry +4. Colour and bubbles are illustrative. Playback does not measure kinetics or establish a mechanism.

## Paclitaxel from another angle

[![Paclitaxel from another angle](docs/tax.png)](docs/tax.mp4)

Identity checked against PubChem CID 36314. RDKit generated the coordinates locally. Rotate the rings and side chain. This computed conformer does not establish a unique solution structure. [PubChem ↗](https://pubchem.ncbi.nlm.nih.gov/compound/36314) · [SDF](docs/taxol.sdf)

> DeepSeek Flash in Windows development Electron. At 11 s the reaction cuts to a saved equivalent project on the packaged player. Rotation of paclitaxel is automated. Edited duration is not latency.

## In the classroom

Compare molecular geometry and unit cells before class. Pause reactions, switch layers or adjust virtual experiments during a lesson. Save and reopen projects afterwards.

## Start

Extract the entire ZIP and run Microchem 6.1 UI.2 Preview.exe. Try the structure library in Classic first. For assisted work, open AI settings at top right, enable AI, select DeepSeek, enter your model and API key, then save. Try “展示水分子并测量 H—O—H 键角” (show water and measure its bond angle). External lookup may require enabling public chemistry queries separately.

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

> Third-party scientific data retain their own terms. We cannot guarantee that every contributor to an aggregated database has authorised every form of reuse. Check the original records and applicable permissions before redistribution or commercial use. [Data sources](https://github.com/The-Bluebu/microchem-desktop/blob/v6.1.0-ui2.preview.5/licenses/structure-sources.tsv)
