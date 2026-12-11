---
layout: article
project: scghost
image: /assets/img/posts/scg_img0.png
title: "Reversing a Dead Legend: Inside StarCraft Ghost's NOD Engine - PART 2"
description: "Tracing NOD from application startup through portal visibility, world drawing and Direct3D 8 presentation, including its platform dependencies."
tags: reverse-engineering starcraft ghost nod-engine nihilistic disassembly rendering directx8 architecture
categories: reverse-engineering
---

The investigation in [Part 1]({% post_url 2026-02-03-Reversing-Dead-Legend %}) left me with scattered findings from `Star_d.exe`, Ghost's PC debug executable. Starev was my attempt to turn them into an engine outline I could extend without starting over.

This article follows startup, world visibility and draw submission through to Direct3D 8 presentation. Along the way, it shows where Win32 and Direct3D dependencies enter the engine.

---

## The Rendering Architecture

The reconstructed source tree groups application, game and rendering code:

```text
Starev/
|-- code/
|   |-- game/
|   |   |-- main/                  WinMain, tSequence, application lifetime
|   |   |-- gamelib/               Local-player and render dispatch
|   |   |-- sim/                   Camera, control, physics, keyframes
|   |   |-- world/                 World drawing
|   |   |-- shell/                 Shell and menu handling
|   |   `-- ui/                    Game UI
|   |-- render/
|   |   |-- renderMain.cpp         Model/keyframe startup; frame presentation
|   |   `-- direct/
|   |       |-- rlMain.cpp         D3D8 device, surfaces, swap and shutdown
|   |       |-- cModel.h           Models with D3D8 vertex/index resources
|   |       |-- cRenderState.cpp   Render-state and vertex-shader binding
|   |       `-- cRenderStage.cpp   Texture binding and stage-state cache
|   |-- std/                      Memory, files, timing, input, debugging
|   `-- math/                     Shared math using D3DX types
`-- export/
    `-- decompile/                 Address-named decompiler output
```

I used function names, assertion paths and call relationships to place code. For example, `StartApplication` names `C:\star\Code\Game\Main\mainSequence.cpp` in an assertion. The renderer's device code similarly points back to `Render\Direct\directMain.cpp`.

---

## Application Lifetime

`WinMain` owns the PC window and message pump. `tSequence` owns engine startup and frame dispatch:

```text
function run_pc_application():
    window = register_and_create_win32_window(options)
    store_window_and_instance_handles(window)
    if sequence.StartApplication() fails:
        report_startup_failure()
        return failure

    while no quit request:
        if Windows messages are pending:
            translate_and_dispatch_messages()
        else if application is active:
            sequence.MainLoop(0)

    if sequence.Initialized():
        sequence.TerminateApplication()
```

The window procedure also handles activation and input reacquisition.

Startup has two stages. The first reaches the renderer before the later game-library and world-render startup:

```text
StartApplication
    |-- Memory, options, debug, files, profiler, strings
    |-- Platform startup -> renderMain_Startup()
    `-- On success
        |-- Log resources OR load menu keyframes/textures
        |-- Physics, control, camera, bitmap, input
        `-- Timing, audio, effects, shell

    StartApplication2
    |-- UI, foley, game library, saves, scripting
    |-- Water, cast list, world rendering
    |-- Model bundle unless logging; simulation keyframes; vui
    `-- Validate key -> mark initialized on success
```

On its first pass, `MainLoop` attempts `Blizzard_logo.bik` unless bypassed by the passed-level option. `UpdateCutscene()` can advance to `Nihilistic_Logo.bik`, then reach `StartApplication2()` and `SetState(2)`. If the first video does not start, the loop takes that second-stage startup path directly.

Shutdown follows this path:

```text
TerminateApplication
|-- Mark terminating; clear initialized; free shell resources
|-- Terminate active game; free bundles outside logging mode
|-- Shut down effects and game-facing services
|-- renderMain_Shutdown()
|   |-- Keyframe/model shutdown
|   `-- rlMain_Close()
|       |-- Blur/draw shutdown; EndScene
|       `-- Buffers/shaders/textures shutdown; release device and D3D interface
`-- Remaining platform/foundation shutdown; close memory support
```

---

## Creating the Direct3D 8 Device

`renderMain_Startup` starts model and keyframe support, obtains the window through `stdWin95_GetWindowHandle()`, then calls `rlMain_Startup(hwnd)` and `rlMain_Open(options)`.

`rlMain_Open` creates the device and starts the rendering services:

```text
function open_d3d8_renderer(window, options):
    d3d = Direct3DCreate8(SDK_VERSION)
    if interface creation or display-mode query fails:
        return failure
    presentation = decode_presentation_parameters(options, window)
    device = d3d.CreateDevice(HAL, window, hardware_vertex_processing,
                              presentation)
    if device creation fails:
        report_device_failure()
        return failure

    query_device_caps_and_acquire_backbuffer_and_depth_surface()
    startup_buffers()
    device.BeginScene()
    startup_modes_draw_models_textures_shaders_and_blur()
```

---

## Building a Frame

`MainLoop` gates subsystem work with sequence flags. `enabled()` below tests a flag bit.

```text
function main_loop(caller_flags):
    # INPUT=0x01, SIM=0x02, RENDER=0x04, SOUND=0x08, UI=0x10, CUTSCENE=0x20
    skip = (caller_flags & 1) != 0
    tick_time_and_handle_initial_video_state()
    if enabled(INPUT) and not skip: UpdateInput()
    if enabled(CUTSCENE): UpdateCutscene()
    if enabled(SOUND): UpdateSound()
    cVideoTexture.DoWork()
    if enabled(SIM): UpdateSim()

    if not skip:
        if enabled(RENDER): gameMultiplayer_UpdateRender()
        if enabled(UI):
            gameMultiplayer_UpdateUI()
            shell.Update()
        if enabled(RENDER): UpdateFSEffects()
        if enabled(UI): shell.Render()
        if not enabled(CUTSCENE): renderMain_EndFrame()

    if Initialized(): effectManager.Update()
    Update()  # pending game actions
```

**The skip-render bit also suppresses input**, but not flag-enabled cutscene, sound or simulation updates.

`UpdateCutscene()` draws its video quad and calls `renderMain_EndFrame()`. The cutscene flag suppresses the main loop's presentation call, avoiding a second presentation. A skip-render frame can still present through `UpdateCutscene()`.

After the frame work, `Update()` handles pending actions such as starting, saving or quitting a game. `StartGame()` calls `BeginGame()`, then `StartLevel(name, 0, 0x1008)`.

---

## Selecting a Player View

`gameMultiplayer_UpdateRender` selects each local player, adjusts POV visibility/alpha, calls `tSequence::UpdateRender`, then restores those changes.

`tSequence::UpdateRender` supplies the world and camera:

```text
function update_render():
    player = active_player()
    camera = active_camera()
    world = current_world()
    if player has a control and is in POV mode:
        player.model.UpdateSkeleton(player_transform)
        world.Draw(camera)
        weapons.DrawPOVBackground()
    else:
        world.Draw(camera)
```

---

## How the World Is Rendered

`tWorld::Draw` starts with the camera's containing sector. Its main draw path is:

```text
tWorld::Draw(camera)
|-- Advance world/render counters; reset sky list and stats
|-- Set current render camera; clear unless disabled by an option
|-- Build visible sectors unless visibility is frozen
|-- Mark visible sectors with the current presentation-frame number
|-- worldEffects_NewFrame() -> effectManager.PreRender()
|-- Restore current render camera
|-- For each visible sector, unless walls are disabled
|   |-- DrawSurfaces()         Surface groups and flagged terrain
|   |-- DrawWorldThings()      Things marked as world geometry
|   `-- RenderWorldDynamicLights()
|-- If object rendering is enabled
|   |-- For each visible sector: DrawThings()
|   |   `-- RenderModelDynamicLights()
|   |-- Draw force-render things
|   `-- Draw multi-sector things whose secondary sector is visible
|-- DrawSky() unless sky is disabled or outline debugging is active
|-- Reset camera clip rectangle
|-- sortList.Render()
|-- effectManager.Render()
`-- worldEffects_EndFrame()
```

### Visibility Through Portals

`tVisibleSectorList::Build` seeds the list with the camera sector and the full canvas rectangle. Unless camera-sector-only mode is selected, `BuildRecursive` follows its portals:

```text
function visit_sector(sector):
    for portal in sector.portals:
        if portal.IsClosed() or not portal.CheckVis(camera):
            continue
        rect = portal.Project(camera, visible_rect[sector])
        if projection fails:
            continue
        next = portal.linked_sector
        if next is already visible this visibility frame:
            rect, expanded = merge(rect, visible_rect[next])
            if not expanded:
                continue
        else:
            add_visible_sector(next)
        visible_rect[next] = rect
        visit_sector(next)
```

`tPortal::Project` transforms the portal polygon into clip space, projects it to screen coordinates and clips it against the incoming rectangle. A sector reached through another portal is revisited only when its accumulated rectangle grows. `CheckVis` caches its result per visibility frame.

### From Geometry to Draw Calls

`DrawSurfaces` applies sector clipping when enabled, then calls `tSector::Render`. That function binds the sector vertex/index buffers and routes each surface group:

```text
Surface group
|-- IsSky()                  -> Collect for the later sky draw
|-- Reflective / NoRender()   -> Skip according to reflection options
|-- SortRender()             -> Queue in tSortList
`-- Otherwise                -> Set lighting -> shader.RenderSurfaceGroup()
                                `-- Example: cDefaultShader
                                    |-- No lightmap: base texture -> indexed draw
                                    `-- Lightmaps: base + first lightmap -> draw
                                        `-- Additional lightmaps -> extra draws

Model-bearing tThing
|-- NoRender / sight-only / already drawn this world frame -> Skip
|-- Sorted model or thing flag -> Queue in tSortList
`-- Immediate draw -> Select lights -> cModelInst::Draw()
    |-- Update skeleton; test model frustum; select LOD when applicable
    `-- rlModel_Draw() -> Iterate mesh groups and shader/subshader chains
        `-- Example: cDefaultShader::RenderMeshGroup()
            `-- VertexSetup() -> cMeshGroup::Draw() -> indexed strips/lists
```

`cDefaultShader::RenderSurfaceGroup` binds the base texture on stage 0 and the lightmap on stage 1. Each additional lightmap sets the render/fog mode and adds a draw. It submits the geometry through `DrawIndexedPrimitive`.

The model route is `tThing::Draw` -> `cModelInst::Draw` -> `rlModel_Draw`. Attachments and effect shaders can cause further mesh draws. The default mesh shader reaches `cMeshGroup::Draw`, which submits the selected LOD's triangle strips and lists.

Light selection is bounded: `worldRender_AddBrightestLights` evaluates sector lights and, when allowed by the sector flag, the global light. It trims the candidates to the requested limit, asserted to be at most eight. In the immediate thing path, `HasShadow()` controls the call to `DrawShadow()`.

### The Deferred Queue

`tSortList` holds surface groups, things and effects. `tSortList::Render` sorts their depth keys, dispatches the corresponding shader/model/effect draw, then clears the count. The comparator's `secondDepth - firstDepth` gives higher keys priority.

Surface groups use transformed bounds in view space as their depth keys, while `tThing::Draw` supplies transformed position Z from `worldToClip`. Surface and model sort flags control deferred submission.

---

## Presentation

`renderMain_EndFrame` gathers and resets statistics, then calls `rlMain_Swap`:

```text
function end_frame():
    rlMain_GetStats(reset = true)
    frame_number = rlMain_Swap()

function swap():
    device.EndScene()
    device.Present()
    increment_frame_counter()
    device.BeginScene()  # open the next scene
```

The backend begins a scene during device opening and opens the next one after presentation. Swap checks the result of that final `BeginScene()`.

`tWorld::Draw` returns to the player-view and main-loop code. The main loop supplies UI and full-screen effects before normal presentation.

---

## Why a Platform Port Is More Than a New Renderer

The `render/direct/` directory suggests a backend boundary, but API-specific types extend beyond device creation:

| Observed dependency | What a port must address |
|---|---|
| `WinMain`, Windows messages and `HWND` passed into renderer startup | Native application/input lifetime and graphics initialization |
| `D3DXMATRIX` / `D3DXVECTOR3` in shared math and model interfaces | Engine-owned math types or a compatible layer, preserving conventions |
| D3D8 vertex/index buffers in `cModel`, texture pointers in stage binding | Native resource allocation, uploads, layouts and lifetime |
| D3D8 render states, texture-stage operations and vertex-shader binding | Equivalent material/shader behavior, not just renamed API calls |
| Sector rendering binds D3D8 buffers and changes device states from world code | Move submission behind the backend boundary while preserving visibility and draw order |

These platform differences shape the backend work:

| Target | Rendering implication |
|---|---|
| Win32 PC | The observed Win32/Direct3D 8 path supplies the reference behavior. |
| [Original Xbox](https://classic.copetti.org/writings/consoles/xbox/) | Its customized D3D8/NV2A environment is related to PC Direct3D, but needs Xbox-native platform, resource and shader handling. |
| [GameCube](https://classic.copetti.org/writings/consoles/gamecube/) | GX/TEV needs a native backend and translation of texture-combining/material behavior. |
| [PlayStation 2](https://classic.copetti.org/writings/consoles/playstation-2/) | GS rasterization and vector-unit geometry work require a different draw/transform path and resource scheduling. |

A useful boundary for a future port would look like this:

```text
Shared game state, camera/scene data and asset descriptions
    -> Platform-neutral render requests and resource handles
        |-- Win32 / Direct3D 8 backend
        |-- Xbox-native backend
        |-- GameCube GX/TEV backend
        `-- PS2 GS/vector-unit backend

Native platform shell: events, input, files, audio and middleware integration
```

`CreateDevice()` is only one boundary. Shared math, buffer ownership and device calls in world code also need platform-neutral interfaces.

---

[Part 3]({% post_url 2026-07-14-What-the-Data-Remembers-NOD-Engine-Part-3 %}) moves from the engine's call flow to OpenNOD SDK's asset parsers and viewer.

---

## Sources

- The development build's `Star_d.exe`, studied through disassembly and decompiled pseudo-code
- [Starev source code (scghost-rev)](https://github.com/aknavj/scghost-rev)
- Application sequence: [mainSequence.cpp](https://github.com/aknavj/scghost-rev/blob/4f1fd24381edf00e20dff9c0352ead3ef16d1473/code/game/main/mainSequence.cpp) and [mainSequence.h](https://github.com/aknavj/scghost-rev/blob/4f1fd24381edf00e20dff9c0352ead3ef16d1473/code/game/main/mainSequence.h)
- Startup/platform source: [mainsequence.cpp](https://github.com/aknavj/scghost-rev/blob/7ead18648f1a4e6e6e0521ff78268ae3fcc00ea3/code/game/main/mainsequence.cpp), [mainsequence.h](https://github.com/aknavj/scghost-rev/blob/7ead18648f1a4e6e6e0521ff78268ae3fcc00ea3/code/game/main/mainsequence.h), and [mainPlatform.cpp](https://github.com/aknavj/scghost-rev/blob/7ead18648f1a4e6e6e0521ff78268ae3fcc00ea3/code/game/main/mainPlatform.cpp)
- Engine startup: [StartApplication](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x44c060.c) and [StartApplication2](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x44c2d0.c); frame dispatch: [MainLoop](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x449530.c)
- Game actions and readiness: [Update](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x449b70.c), [Initialized](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x444330.c), and [StartGame](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x449e50.c)
- Renderer lifetime: [renderMain.cpp](https://github.com/aknavj/scghost-rev/blob/4f1fd24381edf00e20dff9c0352ead3ef16d1473/code/render/renderMain.cpp), [rlMain.cpp](https://github.com/aknavj/scghost-rev/blob/7ead18648f1a4e6e6e0521ff78268ae3fcc00ea3/code/render/direct/rlMain.cpp), [rlMain_Open](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x68f890.c), and [rlMain_Swap](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x6905f0.c)
- Player-view dispatch: [gameMultiplayer_UpdateRender](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x52c1b0.c) and [tSequence::UpdateRender](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x44b8c0.c)
- World draw and sector surfaces: [tWorld::Draw](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x43bc70.c), [DrawSurfaces](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x43c8f0.c), and [tSector::Render](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x43e810.c)
- Portal visibility: [tVisibleSectorList::Build](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x541960.c), [BuildRecursive](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x541a40.c), and [tPortal::Project](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x5425c0.c)
- Model submission and mesh draws: [tThing::Draw](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x43d080.c), [cModelInst::Draw](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x687172.c), [rlModel_Draw](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x6a95f0.c), and [cMeshGroup::Draw](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x435080.c)
- Default material draws: [cDefaultShader::RenderSurfaceGroup](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x6aad90.c) and [cDefaultShader::RenderMeshGroup](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x6ab0c0.c); D3D8 interface: [Wine's header](https://github.com/wine-mirror/wine/blob/master/include/d3d8.h)
- Deferred queue and lights: [tSortList::Render](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x43ee30.c), [SortGroupCompare](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x43dd00.c), [AddSortSurfaceGroup](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x43f880.c), and [worldRender_AddBrightestLights](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x43e480.c)
- Cutscene startup/presentation: [UpdateCutscene](https://github.com/aknavj/scghost-rev/blob/main/export/decompile/0x44ba00.c)
- API coupling: [cModel.h](https://github.com/aknavj/scghost-rev/blob/7ead18648f1a4e6e6e0521ff78268ae3fcc00ea3/code/render/direct/cModel.h), [cRenderStage.cpp](https://github.com/aknavj/scghost-rev/blob/7ead18648f1a4e6e6e0521ff78268ae3fcc00ea3/code/render/direct/cRenderStage.cpp), and [mathMatrix.h](https://github.com/aknavj/scghost-rev/blob/7ead18648f1a4e6e6e0521ff78268ae3fcc00ea3/code/math/mathMatrix.h)
- NOD Engine SDK v1.0 for *Vampire: The Masquerade - Redemption*, used as historical context
