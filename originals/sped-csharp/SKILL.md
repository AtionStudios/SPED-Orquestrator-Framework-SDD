---
name: sped-csharp
description: Modern C# and .NET without UnityEngine. Use when writing or reviewing class libraries, services, CLIs, algorithms, async code, or allocation-sensitive .NET code.
license: MIT
metadata:
  author: AtionStudios
  version: "26.52.1"
---

# C# / .NET

Read `TargetFramework`, `LangVersion`, and `Nullable` in the project files first. Use only what they allow. Code shared with Unity must stay free of `UnityEngine` and within Unity's supported C# version.

## Design
- Use `record` for immutable data, `sealed` classes by default, and `readonly struct` for small values.
- Enable nullable reference types in new code. Never silence a warning with `!` without a reason in a comment.
- Inject dependencies through constructors. Do not resolve services from a container inside business code.
- Return `IReadOnlyList<T>` for finished results and `IEnumerable<T>` only for deliberate lazy evaluation; enumerate it once.

## Async & Resources
- Async all the way: no `.Result`, `.Wait()`, or `async void` (except event handlers).
- Accept a `CancellationToken` on I/O methods and pass it down.
- Use `ValueTask` only on measured hot paths that usually complete synchronously, and await it once.
- Dispose with `using` / `await using`. Reuse `HttpClient` or use `IHttpClientFactory`.

## Correctness
- Catch only exceptions you can handle. Rethrow with `throw;`, never `throw ex;`.
- Pass `CultureInfo.InvariantCulture` when parsing or formatting machine data, and `StringComparison.Ordinal` for identifiers.
- Store instants as `DateTimeOffset` in UTC. Use `decimal` for money.

## Performance
- Measure with BenchmarkDotNet or a profiler first. Then consider `Span<T>`, pooling, or removing LINQ on the hot path.

## Verify
Run `dotnet build` with no new warnings, `dotnet test`, and `dotnet format --verify-no-changes` if the project uses it.
