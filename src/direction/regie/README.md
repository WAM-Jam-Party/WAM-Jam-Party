# VirtualCam director, vendored

The domain and application layers of the VirtualCam director
(`micbuffa/DS4H_Stage_Hyppolite_VirtualCam`, branch `integration-regie-decors`, commit in `VERSION.txt`),
copied **unchanged**, in their original tree, so that their relative imports still resolve:

- `src/domain`, `src/application`: the director's rules, commands and panel models. No BabylonJS, no DOM.
- `packages/stage-kit/src`: the three files of the concert layout they depend on.

Only the files the director's commands need are here, found by following their imports. The decor workshop
is not part of it.

Do not edit these files: change them in the director's repository, then copy them again. WAM plugs into
them through their ports, in `src/direction` (shared state in the Yjs document, rendering in the world,
the director's panel).
