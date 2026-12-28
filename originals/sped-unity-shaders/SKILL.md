---
name: sped-unity-shaders
description: Unity shader and VFX work in URP or HDRP. Use when writing or optimizing HLSL, Shader Graph, VFX Graph, or custom render passes, or when an effect looks wrong or costs too much GPU time.
license: MIT
metadata:
  author: AtionStudios
  version: "26.52.1"
---

# Unity Shaders & VFX

Check the render pipeline, Unity version, and target hardware first. Built-in, URP, and HDRP shaders are not interchangeable.

## Approach
1. State the effect in visual terms, then the math behind it (noise, fresnel, UV distortion, time).
2. Pick the tool: **Shader Graph** when artists will tune it, **HLSL** for control or custom passes, **VFX Graph** for large GPU particle counts.
3. Agree on the exposed properties, with names and ranges, before writing the shader.

## Rules
- URP HLSL: include the URP `ShaderLibrary`, not `UnityCG.cginc`, and declare every material property in `CBUFFER_START(UnityPerMaterial)` to stay SRP Batcher compatible.
- `MaterialPropertyBlock` breaks SRP Batcher compatibility. Prefer material instances, or GPU instancing for many identical meshes.
- Reading `renderer.material` creates an instance that you must destroy. `sharedMaterial` edits the asset for everyone.
- Cache property IDs with `Shader.PropertyToID`.
- On mobile, use `half` for colors and directions, and `float` for positions, depth, and time-based UVs.
- Transparency costs overdraw. Prefer opaque, or alpha clipping where it is cheaper on the target GPU; measure, because clipping can disable early depth rejection.
- Trade math against textures by measuring: procedural noise saves memory but can cost more GPU time than one sample.
- Keep keywords few. Use `shader_feature` for options fixed at build time and `multi_compile` only for runtime switches; each keyword multiplies the variants.
- Unity 6 URP: write custom passes with the Render Graph API.

## Verify
- Check the result in both Game view and a build: stripped variants and precision problems appear only on the device.
- Confirm batching and pass count in the Frame Debugger, and GPU time in a capture from the target device.
- Test at the extreme values of each exposed property, and in both linear and target platform color settings.
