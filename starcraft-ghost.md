---
layout: project
title: StarCraft Ghost / OpenNOD
subtitle: Understanding a lost game's engine, then turning that understanding into working tools.
description: "A personal StarCraft Ghost reverse-engineering project spanning NOD engine research, asset tooling, PC recompilation, and level editing."
image: /assets/img/posts/scgmap/nodsdk-tools.jpg
permalink: /projects/starcraft-ghost/
nav_section: /projects/
project: scghost
image_caption: OpenNOD Radiant, the NOT Editor, and a custom map running in StarCraft Ghost.
facts:
  - label: Context
    value: Personal reverse-engineering and tooling project
  - label: My work
    value: Architecture research, asset parsers, and editor integration
  - label: Built on
    value: NOD engine formats / GtkRadiant / XboxRecomp
showcase:
  title: From understanding data to testing it in-game.
  description: "Two stages of the workflow, shown with different scenes: inspecting an imported level in the editor, and checking compiled lighting in a custom test room. These are not a before-and-after pair."
  images:
    - image: /assets/img/posts/scgmap/radiant-entity-templates.png
      title: Inspect and edit
      alt: An imported Miners Bunker level in OpenNOD Radiant with its entity inspector
      caption: Native level data brought into the editing workflow.
    - image: /assets/img/posts/scgmap/scghost-lightmap-calc-2.png
      title: Compile and test
      alt: A custom StarCraft Ghost test room with magenta and green lighting on gridded walls
      caption: Compiled lighting checked in the running game.
---
## The project

This started as a spare-time investigation into a surviving Xbox development build of StarCraft: Ghost. I wanted to understand the NOD engine behind it, not just collect screenshots from a game that never shipped.

The investigation grew into several connected projects: an architecture reconstruction, an independent asset SDK, a native PC recompilation effort, and a level-editing workflow.

The recompilation writeup distinguishes my work, AI assistance, and the community work that followed.

## What I built

- **Starev:** an architecture skeleton for testing my understanding of engine startup and subsystem boundaries.
- **OpenNOD SDK:** parsers, an asset viewer, and Blender import tooling for supported game formats.
- **Recompilation work:** game-specific and runtime changes toward native Windows execution using XboxRecomp.
- **OpenNOD Radiant and companion tools:** an editing and compilation workflow for supported level data, with small maps to test it in-game.

## What the tools can tell us

Reading a file or displaying a model is evidence for one part of the reconstruction, not proof that the entire engine is understood. The tools make it possible to test smaller questions: whether a scene placement survives a round trip, whether collision matches the visible floor, or whether an edited trigger behaves in-game.

Supported editing paths still have limits. Original game assets are not included; imported source-preservation data belongs in a separate workspace rather than a distributable tool package.

## Source and documentation

- [OpenNOD SDK](https://github.com/aknavj/nodsdk-scghost)
- [OpenNOD Radiant](https://github.com/aknavj/nodsdk-radiant)
- [Format documentation and mapping guides](https://github.com/aknavj/nodsdk-docs)
- [Starev architecture reconstruction](https://github.com/aknavj/scghost-rev)
- [Game-specific recompilation project](https://github.com/aknavj/scghost-recomp)
