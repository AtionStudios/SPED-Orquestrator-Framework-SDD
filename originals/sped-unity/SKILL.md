---
name: sped-unity
description: Unity 6+ gameplay and systems engineering. Use when writing or reviewing Unity C#, prefabs, physics, Addressables, DOTS, PlayMaker FSMs, or Photon networking. Not for shaders.
license: MIT
metadata:
  author: AtionStudios
  version: "26.52.1"
---

# Unity Engineering

Check `ProjectSettings/ProjectVersion.txt` and `Packages/manifest.json` before choosing an API. Follow the render pipeline, input system, and UI framework the project already uses; propose a migration, never slip one in.

## Architecture
- Keep game rules in plain C# classes. MonoBehaviours read input, hold references, and present results.
- Build from prefabs. Put shared tuning data in ScriptableObjects, never mutable runtime state: edits made in Play Mode persist in the asset.
- Expose fields with `[SerializeField] private`. Renaming one loses its data unless you add `[FormerlySerializedAs]`.
- Move or rename an asset together with its `.meta` file. A lost GUID breaks every reference to it.
- Never hand-edit scene or prefab YAML when the Editor or an Editor script can do it.

## Runtime Rules
- Cache `GetComponent` results in `Awake`. No `Find*` calls, LINQ, string building, or `Instantiate`/`Destroy` in per-frame paths; pool instead (`UnityEngine.Pool`).
- Read input in `Update`; apply forces in `FixedUpdate`. Move a Rigidbody through its API, not its Transform.
- Pass a `LayerMask` to every physics query and prefer the non-allocating variants. Compare tags with `CompareTag`.
- Subscribe in `OnEnable`, unsubscribe in `OnDisable`.
- Destroyed objects compare equal to `null` only through Unity's `==`. Do not use `?.` or `??` on `UnityEngine.Object`.
- Unity APIs are main-thread only. Tie async work to `destroyCancellationToken`. Use `UniTask` only if already installed.
- Release every Addressables handle you load.
- Use Jobs, Burst, or ECS only when the Profiler shows that GameObjects are the bottleneck.

## PlayMaker
- One responsibility per FSM, with named states and events. Move complex logic to a custom C# action.
- Use global events sparingly: they hide dependencies between FSMs.

## Multiplayer (Photon)
- Confirm the product and version first: PUN 2 and Fusion have different authority models.
- Clients send intent; the authority decides the outcome. Never accept damage, currency, or score values from a client RPC.
- Fusion: simulate in `FixedUpdateNetwork`, keep state in `[Networked]` properties, and change it only with state authority.

## Verify
1. Compile with no new Console errors or warnings.
2. Run the Edit Mode and Play Mode tests that cover the change.
3. For performance work, compare Profiler captures from a **device build**, not the Editor.
4. In the UAT guide, name the scene, the object, the steps, and the expected result.
