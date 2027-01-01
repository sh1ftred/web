---
"@kernlize/modules": minor
"@kernlize/core": minor
---

A controller can drive the shell itself, not only the focused applet (D-093). `@kernlize/modules/gamepad` exports `createShellPadReader`, which reads standard-mapping controller frames into the shell's own commands — Guide or Select and Start held together toggles shell navigation, the d-pad and left stick step focus with key-like repeat, A activates, B dismisses, Start opens the launcher and LB/RB step through the windows — and `maskShellControls`, which the gamepad service now wraps around the page's reader so the reserved trigger is delivered to applets as resting. Pads in another mapping pass through untouched; no new grant is involved.
