// input.js — keyboard + mouse input for Lantern Harbour Pinball.
// Flippers (each side takes several keys, so a different keyboard layout or
// IME cannot silence a flipper — the right flipper once failed on a
// Vietnamese-layout machine where the '/' key never reported as Slash, and
// again on an external keyboard where '/' came through as NumpadDivide):
//   left:  Z (KeyZ / key z/Z) or left Shift (ShiftLeft)
//   right: / (Slash / key '/'), numpad / (NumpadDivide), . (Period / key '.'),
//          numpad . (NumpadDecimal), right Shift (ShiftRight)
// Mouse: left button = left flipper, right button = right flipper,
// middle button = plunger (hold to charge, release to launch), wherever
// on the table (the canvas suppresses the context menu and middle-click
// autoscroll). Touch / pen: hold the left or right half of the table to
// flip that side.
// Space = plunger (hold to charge, release to launch), N = nudge, P = pause,
// M = mute/unmute the music, Enter = start / play again,
// ArrowLeft/ArrowRight = nudge.
// Any key, mouse or touch press also resets the attract-mode idle timer,
// and while attract mode is running the press ends the demo instead of
// playing (see main.js).
// The flipper responds on the keydown event itself (setFlipper is called
// here), not on the next simulation frame, so the flip starts in 60-80 ms.

export function createInput(game, hooks) {
  const input = { left: false, right: false };
  // Per-side sets of the key identifiers currently holding that flipper
  // down: releasing one key must not drop the flipper while another key
  // for the same side is still held.
  const heldKeys = { left: new Set(), right: new Set() };

  function press(side) {
    if (side === 'left') input.left = true;
    else input.right = true;
    hooks.onFlipper(side, true);
  }
  function release(side) {
    if (side === 'left') input.left = false;
    else input.right = false;
    hooks.onFlipper(side, false);
  }

  // Which flipper (if any) an event is for. Match on BOTH code and key:
  // code names the physical key, key names the character it produced, and
  // a layout/IME can change either one without changing the other.
  function sideForEvent(e) {
    const code = e.code || '';
    const key = e.key || '';
    if (
      code === 'KeyZ' || code === 'ShiftLeft' ||
      key === 'z' || key === 'Z'
    ) return 'left';
    if (
      code === 'Slash' || code === 'Period' || code === 'ShiftRight' ||
      code === 'NumpadDivide' || code === 'NumpadDecimal' ||
      key === '/' || key === '.'
    ) return 'right';
    return null;
  }
  // A stable identifier for one physical key, so keyup releases exactly
  // the key that went down (a layout may report code and key differently).
  function keyId(e) {
    return (e.code || '') + '|' + (e.key || '');
  }

  function onKeyDown(e) {
    // Every key press is player activity: it resets the attract-mode idle
    // timer, and if attract mode is running it ends the demo instead of
    // playing — the press that wakes the game never also flips or starts.
    if (hooks.onInput && hooks.onInput()) return;
    if (e.repeat) {
      if (e.code === 'Space') e.preventDefault();
      return;
    }
    hooks.onFirstGesture();
    const side = sideForEvent(e);
    if (side) {
      const id = keyId(e);
      const wasHeld = heldKeys[side].size > 0;
      heldKeys[side].add(id);
      if (!wasHeld) press(side);
      e.preventDefault();
      return;
    }
    switch (e.code) {
      case 'Space':
        hooks.onPlungerDown();
        e.preventDefault();
        break;
      case 'KeyN':
        hooks.onNudge(0);
        break;
      case 'KeyP':
        hooks.onPause();
        break;
      case 'KeyM':
        if (hooks.onMute) hooks.onMute();
        break;
      case 'KeyH':
        if (hooks.onShakeToggle) hooks.onShakeToggle();
        break;
      case 'KeyF':
        if (hooks.onFpsToggle) hooks.onFpsToggle();
        break;
      case 'Digit2':
        if (hooks.onForce2DToggle) hooks.onForce2DToggle();
        break;
      case 'Enter':
        hooks.onConfirm();
        break;
      case 'ArrowLeft':
        hooks.onNudge(-1);
        e.preventDefault();
        break;
      case 'ArrowRight':
        hooks.onNudge(1);
        e.preventDefault();
        break;
      default:
        break;
    }
  }

  function onKeyUp(e) {
    // A key release is activity too, and it can also be the press that
    // wakes the game from attract mode (e.g. the key went down before
    // the demo started — the release must not leak into the game).
    if (hooks.onInput && hooks.onInput()) return;
    const side = sideForEvent(e);
    if (side) {
      heldKeys[side].delete(keyId(e));
      if (heldKeys[side].size === 0) release(side);
      return;
    }
    if (e.code === 'Space') hooks.onPlungerUp();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  // Mouse / touch on the canvas: the caller translates client coords into
  // game coords and passes them here, plus the pointer button and type.
  //   - Mouse: the BUTTON decides the control (left button = left
  //     flipper, right button = right flipper, middle button = plunger),
  //     wherever on the table. A press never also nudges; mouseup
  //     releases the flipper or launches the plunger.
  //   - Touch / pen: the HALF of the table decides (left half = left
  //     flipper, right half = right flipper), while held.
  //   - A press that starts in the plunger lane is a plunger drag (charge /
  //     release), never a flipper — the lane keeps priority.
  function onPointerDown(x, y, inLane, button, pointerType) {
    // A pointer press wakes the game from attract mode instead of
    // flipping or plunging — the press that ends the demo never also
    // plays. (The matching pointerup is suppressed the same way, and
    // main.js also ignores a table click just after the demo ends, so
    // one click can never both wake the game and press START.)
    if (hooks.onInput && hooks.onInput()) return null;
    hooks.onFirstGesture();
    if (pointerType === 'mouse' && button === 1) {
      // Middle mouse mirrors Space: the hook gates title/gameOver
      // (start) and serving (charge); release launches only from serving.
      hooks.onPlungerDown();
      return 'middle-plunger';
    }
    if (inLane) {
      hooks.onPlungerDragStart(y);
      return 'plunger';
    }
    if (game.state === 'playing') {
      let side;
      if (pointerType === 'mouse') {
        if (button === 2) side = 'right';
        else if (button === 0) side = 'left';
        else return null; // other buttons: no flipper
      } else {
        // Touch / pen: the half of the table decides.
        side = x < 640 ? 'left' : 'right';
      }
      press(side);
      return 'flipper-' + side;
    }
    return null;
  }
  function onPointerUp(x, y, mode) {
    if (hooks.onInput && hooks.onInput()) return;
    if (mode === 'plunger' || mode === 'middle-plunger') {
      hooks.onPlungerUp();
      return;
    }
    if (mode === 'flipper-left') {
      release('left');
      return;
    }
    if (mode === 'flipper-right') {
      release('right');
      return;
    }
    hooks.onTableClick(x, y);
  }
  function onPointerMove(y, mode) {
    if (hooks.onInput && hooks.onInput()) return;
    if (mode === 'plunger') hooks.onPlungerDrag(y);
  }
  // A pointer that is cancelled (or whose capture is lost) must never
  // leave a flipper held up: release whatever that pointer was holding,
  // exactly as a pointerup would.
  function onPointerCancel(mode) {
    if (hooks.onInput && hooks.onInput()) return;
    if (mode === 'plunger' || mode === 'middle-plunger') {
      hooks.onPlungerUp();
      return;
    }
    if (mode === 'flipper-left') release('left');
    if (mode === 'flipper-right') release('right');
  }
  // Losing the window (Alt-Tab, clicking outside) releases every held
  // control, so no flipper stays up and no plunger stays charged.
  function onBlur() {
    release('left');
    release('right');
    hooks.onPlungerUp();
  }

  return { input, onPointerDown, onPointerUp, onPointerMove, onPointerCancel, onBlur };
}
