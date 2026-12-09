// input.js — keyboard + mouse input for Lantern Harbour Pinball.
// Keys: Z = left flipper, / = right flipper, Space = plunger (hold to
// charge, release to launch), N = nudge, P = pause, Enter = start / play
// again. Mouse: click buttons, drag the plunger lane to charge, click the
// table left/right half to nudge that way.
// The flipper responds on the keydown event itself (setFlipper is called
// here), not on the next simulation frame, so the flip starts in 60-80 ms.

export function createInput(game, hooks) {
  const input = { left: false, right: false };
  const held = new Set();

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

  function onKeyDown(e) {
    if (e.repeat) {
      if (e.code === 'Space') e.preventDefault();
      return;
    }
    hooks.onFirstGesture();
    switch (e.code) {
      case 'KeyZ':
        press('left');
        e.preventDefault();
        break;
      case 'Slash':
        press('right');
        e.preventDefault();
        break;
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
    held.add(e.code);
  }

  function onKeyUp(e) {
    switch (e.code) {
      case 'KeyZ':
        release('left');
        break;
      case 'Slash':
        release('right');
        break;
      case 'Space':
        hooks.onPlungerUp();
        break;
      default:
        break;
    }
    held.delete(e.code);
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  // Mouse / touch on the canvas: the caller translates client coords into
  // game coords and passes them here.
  function onPointerDown(x, y, inLane) {
    hooks.onFirstGesture();
    if (inLane) {
      hooks.onPlungerDragStart(y);
      return 'plunger';
    }
    return null;
  }
  function onPointerUp(x, y, mode) {
    if (mode === 'plunger') {
      hooks.onPlungerUp();
      return;
    }
    hooks.onTableClick(x, y);
  }
  function onPointerMove(y, mode) {
    if (mode === 'plunger') hooks.onPlungerDrag(y);
  }

  return { input, onPointerDown, onPointerUp, onPointerMove };
}
